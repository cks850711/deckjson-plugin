/* Build-time KaTeX assets for the slide renderer, used as an esbuild plugin by esbuild.config.mjs and
 * scripts/build-browser.mjs. When either build loads src/core/render/katex-assets.ts, the plugin
 * replaces that file (an empty stub in the repository, which type checking and unit tests read)
 * with the real stylesheet and fonts from the installed katex package.
 *
 * The slide renderer cannot ship KaTeX's stylesheet as is: its selectors are global and its fonts
 * are separate files. So this script
 *   - prefixes every selector with the slide scope (".deckjson-slide "), so the rules only reach
 *     equations inside a rendered slide;
 *   - moves the @font-face rules into a second string and inlines the woff2 files as data: URLs
 *     (the woff and ttf fallbacks are dropped; every browser the plugin runs in reads woff2), so
 *     equations render offline and the plugin needs no extra files next to main.js.
 * Generated at build time rather than committed: the inlined fonts are 350 KB of base64 that no
 * one should review or diff. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(dirname(fileURLToPath(import.meta.url)));
const pkgDir = join(here, "node_modules/katex");
const { version } = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8"));
const css = readFileSync(join(pkgDir, "dist/katex.min.css"), "utf8");
const SCOPE = ".deckjson-slide";

/** Splits a stylesheet into top-level blocks: [prelude, body]. KaTeX's CSS has no nested at-rules
 *  other than @font-face, which this script checks. */
function blocks(text) {
	const out = [];
	let i = 0;
	while (i < text.length) {
		const open = text.indexOf("{", i);
		if (open < 0) break;
		const close = text.indexOf("}", open);
		if (close < 0) throw new Error("unbalanced braces in katex.min.css");
		const prelude = text.slice(i, open).trim();
		const body = text.slice(open + 1, close);
		if (body.includes("{")) throw new Error(`nested block in katex.min.css after "${prelude}"`);
		out.push([prelude, body]);
		i = close + 1;
	}
	return out;
}

/** Splits a selector list at top-level commas (commas inside :is(...) or [..] stay). */
function selectors(list) {
	const out = [];
	let depth = 0;
	let cur = "";
	for (const ch of list) {
		if (ch === "(" || ch === "[") depth++;
		if (ch === ")" || ch === "]") depth--;
		if (ch === "," && depth === 0) {
			out.push(cur.trim());
			cur = "";
		} else cur += ch;
	}
	if (cur.trim()) out.push(cur.trim());
	return out;
}

/* KaTeX resets its equation-number counters on <body>; scoped, each slide starts its own count,
   which is the same thing for a page that shows one slide. Any other global selector is an error,
   so a new KaTeX version cannot silently style the host page. */
function scoped(sel) {
	if (sel === "body") return SCOPE;
	if (/^(html|body|:root|\*)(?![\w-])/.test(sel)) throw new Error(`global selector in katex.min.css: ${sel}`);
	return `${SCOPE} ${sel}`;
}

function inlineFonts(body) {
	return body
		.replace(/,\s*url\([^)]+\.(?:woff|ttf)\)\s*format\("(?:woff|truetype)"\)/g, "")
		.replace(/url\(([^)]+\.woff2)\)/g, (_, file) => `url(data:font/woff2;base64,${readFileSync(join(pkgDir, "dist", file)).toString("base64")})`);
}

function generate() {
	const rules = [];
	const fonts = [];
	for (const [prelude, body] of blocks(css)) {
		if (prelude === "@font-face") {
			fonts.push(`@font-face{${inlineFonts(body)}}`);
			continue;
		}
		if (prelude.startsWith("@")) throw new Error(`unexpected at-rule in katex.min.css: ${prelude}`);
		rules.push(`${selectors(prelude).map(scoped).join(",")}{${body}}`);
	}
	if (/url\((?!data:)/.test(fonts.join(""))) throw new Error("a font url() was not inlined");
	return `/*! KaTeX ${version} stylesheet and fonts | MIT License | Copyright (c) 2013-2020 Khan Academy and other contributors */
export const KATEX_VERSION = ${JSON.stringify(version)};
export const KATEX_RULES = ${JSON.stringify(rules.join(""))};
export const KATEX_FONT_FACES = ${JSON.stringify(fonts.join(""))};
`;
}

/** esbuild plugin: serves the generated module in place of the stub. */
export const katexAssetsPlugin = {
	name: "katex-assets",
	setup(build) {
		let cached = null;
		build.onLoad({ filter: /[\\/]src[\\/]core[\\/]render[\\/]katex-assets\.ts$/ }, () => {
			cached ??= generate();
			return { contents: cached, loader: "ts" };
		});
	},
};
