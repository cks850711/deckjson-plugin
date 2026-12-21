// W16: what Obsidian's community scanner sees is the shipped main.js, libraries included. The build
// stops on patterns it rejects (scripts/scan-bundle.mjs); the libraries that carried such patterns are
// patched while bundling (scripts/vendor-patches.mjs). These tests build the real entry in memory with
// the same plugins and scan the result, so dropping a patch or a library upgrade that brings the
// pattern back fails here, before a release build does.
import esbuild from "esbuild";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { katexAssetsPlugin } from "../../scripts/katex-assets.mjs";
import { scanBundle } from "../../scripts/scan-bundle.mjs";
import { patchEchartsGeoJson, patchJszipUtils, replaceExactly, replacePatternOnce, vendorPatchesPlugin } from "../../scripts/vendor-patches.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (f: string) => readFileSync(join(root, f), "utf8");

async function bundle(entry: { entryPoints: string[] } | { stdin: esbuild.StdinOptions }, extra: esbuild.BuildOptions = {}): Promise<string> {
	const result = await esbuild.build({
		...entry,
		bundle: true,
		write: false,
		minify: true,
		target: "es2018",
		charset: "utf8",
		logLevel: "silent",
		external: ["obsidian", "electron", "@codemirror/*", "@lezer/*"],
		plugins: [katexAssetsPlugin, vendorPatchesPlugin],
		...extra,
	});
	return result.outputFiles?.[0]?.text ?? "";
}

describe("W16 bundle scan: the rules", () => {
	it("W16 reports a script element created from code, in either quote style", () => {
		expect(scanBundle(`a.createElement("script")`).errors).toEqual(["1 x dynamic <script> element"]);
		expect(scanBundle(`a.createElement('script');b.createElement( "script" )`).errors).toEqual(["2 x dynamic <script> element"]);
	});
	it("W16 reports the Function constructor, eval and string timers", () => {
		expect(scanBundle(`x=new Function("return 1")`).errors).toEqual(["1 x Function constructor"]);
		expect(scanBundle(`x=Function("return 1")`).errors).toEqual(["1 x Function constructor"]);
		expect(scanBundle(`;eval("1")`).errors).toEqual(["1 x eval"]);
		expect(scanBundle(`setTimeout("go()",5);setInterval('x',1)`).errors).toEqual(["2 x timer given a string"]);
	});
	it("W16 reports TypeScript's ES5 helpers", () => {
		expect(scanBundle(`var a=__awaiter(this,void 0,void 0,function(){return __generator(this,function(){})})`).errors).toEqual(["2 x TypeScript ES5 helper"]);
		expect(scanBundle(`var __awaiterX=1;var my__assign2=2`).errors).toEqual([]);
	});
	it("W16 reports a require of anything but the host, not of the host", () => {
		expect(scanBundle(`var a=require("obsidian");var b=require("electron")`).errors).toEqual([]);
		const bad = scanBundle(`var a=require("fs");var b=require('https')`).errors;
		expect(bad).toHaveLength(2);
		expect(bad[0]).toContain('require("fs")');
	});
	it("W16 does not mistake ordinary names for the patterns", () => {
		const fine = `t.setTimeout(f,0);window.setTimeout(()=>1,5);x.eval(1);instanceof Function;getFunction(1);myFunction(2);requireAll("x");a.Function(1)`;
		expect(scanBundle(fine).errors).toEqual([]);
	});
	it("W16 counts what is left on purpose without failing on it", () => {
		const out = scanBundle(`w.document.write(b);new XMLHttpRequest;el.innerHTML=x;e.innerHTML=y`);
		expect(out.errors).toEqual([]);
		expect(out.residual).toEqual({ "document.write": 1, XMLHttpRequest: 1, innerHTML: 2 });
	});
});

describe("W16 vendor patches: they refuse a library that moved", () => {
	it("W16 replaceExactly throws unless the text occurs the expected number of times", () => {
		expect(replaceExactly("a-a", "a", "b", 2, "t")).toBe("b-b");
		expect(() => replaceExactly("a-a", "a", "b", 1, "t")).toThrow(/expected 1 match/);
		expect(() => replaceExactly("c", "a", "b", 1, "t")).toThrow(/found 0/);
	});
	it("W16 replacePatternOnce throws on no match and on more than one", () => {
		expect(replacePatternOnce("f(x)", /f\((\w)\)/, "g($1)", "t")).toBe("g(x)");
		expect(() => replacePatternOnce("f(x)f(y)", /f\((\w)\)/, "g($1)", "t")).toThrow(/found 2/);
		expect(() => replacePatternOnce("h", /f\((\w)\)/, "g", "t")).toThrow(/found 0/);
	});
	it("W16 the jszip patch removes the polyfill require and the global call, adds no global", () => {
		const patched = patchJszipUtils(read("node_modules/jszip/lib/utils.js"));
		expect(patched).not.toContain("setimmediate");
		expect(patched).not.toMatch(/^\s*setImmediate\(/m);
		expect(patched).toContain("djpSetImmediate(function () {");
		expect(() => patchJszipUtils("exports.x = 1;")).toThrow(/jszip utils/);
	});
	it("W16 the ECharts patch leaves JSON.parse as the only way to read a GeoJSON string", () => {
		const patched = patchEchartsGeoJson(read("node_modules/echarts/dist/echarts.esm.min.mjs"));
		expect(patched).not.toContain('new Function("return ("');
		expect(patched).toMatch(/this\._geoJSON=\w+\(\w=\w\)\?JSON\.parse\(\w\):\w/);
		expect(() => patchEchartsGeoJson("x")).toThrow(/echarts/);
	});
});

describe("W16 bundle scan: the real bundle", () => {
	it("W16 main.js built from src/shell/main.ts passes the scan, with the libraries' patterns gone", async () => {
		const text = await bundle({ entryPoints: [join(root, "src/shell/main.ts")] }, { format: "cjs" });
		expect(text.length).toBeGreaterThan(1_000_000);
		expect(scanBundle(text).errors).toEqual([]);
	}, 30000);
	it("W16 pptxgenjs's Node-only image-size (a high npm audit advisory in production dependencies) is not in main.js", async () => {
		const text = await bundle({ entryPoints: [join(root, "src/shell/main.ts")] }, { format: "cjs" });
		// Its parsers name their formats; none of these strings is in the bundle. If one shows up, the advisory
		// stopped being "listed but not shipped" and the release checklist item about npm audit has to change.
		expect(text).not.toMatch(/ICNS|image-size|ftypheic/i);
	}, 30000);
	it("W16 the unpatched libraries do carry the patterns (the scan is not looking at nothing)", async () => {
		const text = await bundle({ entryPoints: [join(root, "src/shell/main.ts")] }, { format: "cjs", plugins: [katexAssetsPlugin], external: ["obsidian", "electron", "@codemirror/*", "@lezer/*", "fs", "https", "path", "os", "stream", "image-size"] });
		const found = scanBundle(text).errors.join("|");
		expect(found).toContain("dynamic <script> element");
		expect(found).toContain("Function constructor");
	}, 30000);
	it("W16 esbuild.config.mjs uses the plugin, scans its output and lists no Node built-ins as external", () => {
		const config = read("esbuild.config.mjs");
		expect(config).toMatch(/plugins:\s*\[[^\]]*vendorPatchesPlugin/);
		expect(config).toContain("scanBundle(");
		expect(config).not.toContain("builtinModules");
	});
});

/* jszip reaches the event loop through one function. Run the bundled library in a context that has
   only what a given host offers, and make a zip round trip, which needs several turns of it. */
describe("W16 jszip without the polyfills: a zip round trip on each kind of host", () => {
	const source = `
		import JSZip from "jszip";
		globalThis.__result = (async () => {
			const zip = new JSZip();
			zip.file("a.txt", "hello");
			zip.file("dir/b.bin", new Uint8Array([1, 2, 3, 250]));
			const bytes = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
			const back = await JSZip.loadAsync(bytes);
			return [await back.file("a.txt").async("string"), Array.from(await back.file("dir/b.bin").async("uint8array")).join(",")].join("|");
		})();`;
	const run = async (host: Record<string, unknown>): Promise<string> => {
		const code = await bundle({ stdin: { contents: source, resolveDir: root, loader: "js" } }, { format: "iife", platform: "browser" });
		const sandbox = createContext({ ...host });
		runInContext(code, sandbox);
		return (await (sandbox as { __result: Promise<string> }).__result);
	};
	const loop = { setTimeout, clearTimeout, console };
	it("W16 with setImmediate (desktop)", async () => {
		expect(await run({ ...loop, setImmediate })).toBe("hello|1,2,3,250");
	});
	it("W16 with only MessageChannel", async () => {
		expect(await run({ ...loop, MessageChannel })).toBe("hello|1,2,3,250");
	});
	it("W16 with only setTimeout", async () => {
		expect(await run({ ...loop })).toBe("hello|1,2,3,250");
	});
	it("W16 installs no setImmediate global on a host that lacks one", async () => {
		const code = await bundle({ stdin: { contents: source + "globalThis.__has = typeof setImmediate;", resolveDir: root, loader: "js" } }, { format: "iife", platform: "browser" });
		const sandbox = createContext({ ...loop, MessageChannel });
		runInContext(code, sandbox);
		await (sandbox as { __result: Promise<string> }).__result;
		expect((sandbox as { __has: string }).__has).toBe("undefined");
	});
});
