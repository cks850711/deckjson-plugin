// The two texts a build adds around the bundle: the first line, which says what the file is, and the
// third-party notices at the end. The community directory builds the repository itself and compares
// the result with the released main.js, so a release build may not contain anything that differs from
// one machine or minute to the next. And people receive main.js, not node_modules, so the licenses that
// ask to travel with the code have to be inside it.
import esbuild from "esbuild";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { katexAssetsPlugin } from "../../scripts/katex-assets.mjs";
import { buildBanner, NOTICE_PACKAGES, noticesComment, noticesText } from "../../scripts/release-text.mjs";
import { scanBundle } from "../../scripts/scan-bundle.mjs";
import { vendorPatchesPlugin } from "../../scripts/vendor-patches.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (f: string) => readFileSync(join(root, f), "utf8");

describe("W16 release text: the first line of main.js", () => {
	it("W16 names only the version in a release build, whatever the commit and the time", () => {
		expect(buildBanner({ version: "1.2.3" })).toBe("/*! DeckJSON plugin 1.2.3 */");
	});
	it("W16 adds the commit and the time in a build that goes into a vault", () => {
		const at = { commit: "abc1234-dirty", time: new Date("2026-01-02T03:04:05Z") };
		expect(buildBanner({ version: "1.2.3", installed: at })).toBe("/*! DeckJSON plugin 1.2.3 (abc1234-dirty), built 2026-01-02T03:04Z */");
	});
	it("W16 is what esbuild.config.mjs uses, with the commit and time only when a vault is set", () => {
		const config = read("esbuild.config.mjs");
		expect(config).toMatch(/installed: root \? \{ commit: commitOf\(here\), time: new Date\(\) \} : undefined/);
		expect(config.match(/new Date\(/g)).toHaveLength(1);
		expect(config).toMatch(/footer: \{ js: noticesComment\(here\) \}/);
	});
});

describe("W16 release text: third-party notices", () => {
	it("W16 the committed file is what the installed packages say", () => {
		expect(read("THIRD_PARTY_NOTICES.txt")).toBe(noticesText(root));
	});
	it("W16 carries the copyright line and the full license of each package", () => {
		const text = noticesText(root);
		for (const line of ["Stuart Knightley", "Vitaly Puzrin", "Brent Ely", "Khan Academy", "Baidu Inc.", "Mike Bostock", "Design Science", "heeyeun", "Ecma International"]) expect(text).toContain(line);
		expect(text.match(/Permission is hereby granted, free of charge/g)?.length).toBe(6);
		expect(text).toContain("TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION");
		expect(text).toContain("Apache POI");
	});
	it("W16 names every embedded font, each under the license written inside the font file", () => {
		const dir = join(root, "node_modules/katex/dist/fonts");
		const notice = noticesText(root).split("KaTeX fonts\n")[1]?.split("SIL OPEN FONT LICENSE Version 1.1")[0] ?? "";
		const fonts = readdirSync(dir).filter((f) => f.endsWith(".ttf"));
		expect(fonts.length).toBeGreaterThan(0);
		for (const f of fonts) {
			const inside = readFileSync(join(dir, f)).toString("latin1").split("\0").join(""); // names are UTF-16
			expect(inside).toContain("SIL Open Font License, Version 1.1");
			expect(notice).toMatch(new RegExp(`\\b${f.split("-")[0]}\\b`));
		}
	});
	it("W16 covers every package that ends up in main.js", async () => {
		const result = await esbuild.build({
			entryPoints: [join(root, "src/shell/main.ts")],
			bundle: true,
			write: false,
			metafile: true,
			format: "cjs",
			logLevel: "silent",
			external: ["obsidian", "electron", "@codemirror/*", "@lezer/*"],
			plugins: [katexAssetsPlugin, vendorPatchesPlugin],
		});
		const shipped = new Set(Object.values(result.metafile.outputs).flatMap((o) => Object.keys(o.inputs))
			.map((f) => /node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(f)?.[1]).filter((n) => n !== undefined));
		expect(shipped.size).toBeGreaterThan(3);
		for (const name of shipped) expect(NOTICE_PACKAGES).toContain(name);
	}, 30000);
	it("W16 fits in one comment and does not trip the bundle scan", () => {
		const comment = noticesComment(root);
		expect(comment.startsWith("/*!")).toBe(true);
		expect(comment.indexOf("*/")).toBe(comment.length - 2);
		expect(scanBundle(comment)).toEqual({ errors: [], residual: { "document.write": 0, XMLHttpRequest: 0, innerHTML: 0 } });
	});
});
