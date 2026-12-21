/* Build-time changes to third-party code, as an esbuild plugin for esbuild.config.mjs.
 *
 * Why: Obsidian's community scanner reads the shipped main.js, not only the source. It reports
 * "dynamic <script> element creations" as an error, and the libraries bundled here carried
 * patterns it matches although none of them runs in the plugin:
 *
 *   - jszip's browser build (dist/jszip.min.js, picked by the package's "browser" field) contains
 *     two old setImmediate polyfills that create a <script> element only to test whether
 *     `onreadystatechange` exists, plus `new Function(string)` for a string callback.
 *   - ECharts parses a GeoJSON string with `new Function` when JSON.parse is missing.
 *
 * What: use jszip's own sources (lib/, the ones unit tests already run) instead of the prebuilt
 * dist file; replace the one setImmediate call and the Promise fallback that pulled the polyfills
 * in; make the ECharts GeoJSON parse JSON.parse only. Every replacement must match exactly the
 * expected number of times, so a library upgrade that moves the text fails the build instead of
 * silently shipping unpatched code. tests/review/bundle-scan.test.ts checks the result.
 *
 * Node built-ins are not listed as external any more (esbuild.config.mjs): pptxgenjs maps `fs` and
 * `https` to nothing in its own "browser" field, which only takes effect when they are bundled, so
 * main.js no longer contains require("fs") / require("https") in dead Node-only branches.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));

/* Replaces what jszip's utils.delay got from the `setimmediate` package: a function of its own, no
   global installed. Desktop has setImmediate; otherwise a MessageChannel (macrotask, like the
   polyfill's preferred route) and finally setTimeout. */
const DELAY = `var djpSetImmediate = (function (g) {
    if (typeof g.setImmediate === "function") return function (fn) { g.setImmediate(fn); };
    var queue = [], channel = null;
    return function (fn) {
        if (typeof g.MessageChannel !== "function") { g.setTimeout(fn, 0); return; }
        if (!channel) {
            channel = new g.MessageChannel();
            channel.port1.onmessage = function () { var next = queue.shift(); if (next) next(); };
        }
        queue.push(fn);
        channel.port2.postMessage(0);
    };
})(globalThis);`;

/** Replaces `from` with `to` in `text`, which must contain it exactly `times` times. */
export function replaceExactly(text, from, to, times, label) {
	const parts = text.split(from);
	if (parts.length - 1 !== times)
		throw new Error(`vendor patch "${label}": expected ${times} match(es) of the text to replace, found ${parts.length - 1}. The library changed; review the patch.`);
	return parts.join(to);
}

/** Same for a pattern with one capture group reused in the replacement. */
export function replacePatternOnce(text, pattern, to, label) {
	const found = text.match(new RegExp(pattern.source, "g")) ?? [];
	if (found.length !== 1)
		throw new Error(`vendor patch "${label}": expected 1 match of the pattern, found ${found.length}. The library changed; review the patch.`);
	return text.replace(pattern, to);
}

export function patchJszipUtils(text) {
	let out = replaceExactly(text, 'require("setimmediate");', DELAY, 1, "jszip utils: setimmediate");
	out = replaceExactly(out, "    setImmediate(function () {", "    djpSetImmediate(function () {", 1, "jszip utils: delay");
	return out;
}

export function patchEchartsGeoJson(text) {
	return replacePatternOnce(
		text,
		/"undefined"!=typeof JSON&&JSON\.parse\?JSON\.parse\((\w+)\):new Function\("return \("\+\1\+"\);"\)\(\)/,
		"JSON.parse($1)",
		"echarts: GeoJSON string",
	);
}

export const vendorPatchesPlugin = {
	name: "vendor-patches",
	setup(build) {
		/* jszip: its own sources, not dist/jszip.min.js. */
		build.onResolve({ filter: /^jszip$/ }, () => ({ path: join(root, "node_modules/jszip/lib/index.js") }));
		/* Only reached when there is no native Promise; there always is. */
		build.onResolve({ filter: /^lie$/ }, () => ({ path: "lie", namespace: "djp-stub" }));
		/* jszip's Node stream support: lib/ asks `require("readable-stream")`, which jszip's browser
		   field points at the Node `stream` module. Nothing here uses Node streams; the check in
		   support.js then finds no Readable and reports no stream support. */
		build.onResolve({ filter: /^readable-stream$/ }, () => ({ path: "readable-stream", namespace: "djp-stub" }));
		build.onLoad({ filter: /^lie$/, namespace: "djp-stub" }, () => ({ contents: "module.exports = Promise;", loader: "js" }));
		build.onLoad({ filter: /^readable-stream$/, namespace: "djp-stub" }, () => ({ contents: "module.exports = {};", loader: "js" }));
		build.onLoad({ filter: /node_modules[\\/]jszip[\\/]lib[\\/]utils\.js$/ }, (args) => ({
			contents: patchJszipUtils(readFileSync(args.path, "utf8")),
			loader: "js",
		}));
		build.onLoad({ filter: /node_modules[\\/]echarts[\\/]dist[\\/]echarts\.esm\.min\.mjs$/ }, (args) => ({
			contents: patchEchartsGeoJson(readFileSync(args.path, "utf8")),
			loader: "js",
		}));
	},
};
