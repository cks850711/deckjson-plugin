/* Builds the core (and optionally the editor) as standalone browser scripts for the comparison harness:
 *
 *   node scripts/build-browser.mjs [--outfile <path>] [--editor-outfile <path>]
 *        (default: dist/browser/deckjson-core.js; the editor is built only when asked for)
 *
 * The editor bundle is an IIFE defining the global `DeckJsonEditor` (src/editor/index.ts, with its
 * own copy of the core). Its stylesheet, src/editor/editor.css, is copied next to it with the same
 * base name and a .css extension.
 *
 * The bundle is an IIFE that defines one global, `DeckJsonCore`, holding the exports of
 * src/core/index.ts. The global is created by the bundle wrapper (which also hands exportPptx the
 * page's document), so core code itself still never touches page-wide globals. KaTeX's stylesheet and fonts are generated during the build
 * (scripts/katex-assets.mjs). Not minified: stack traces from a failing comparison should point at
 * readable code. This build is never loaded by Obsidian and never written into a vault. */
import esbuild from "esbuild";
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { katexAssetsPlugin } from "./katex-assets.mjs";
import { vendorPatchesPlugin } from "./vendor-patches.mjs";

const here = dirname(dirname(fileURLToPath(import.meta.url)));
function arg(name) {
	const at = process.argv.indexOf(name);
	return at > 0 && process.argv[at + 1] ? resolve(process.argv[at + 1]) : null;
}
const outfile = arg("--outfile") ?? join(here, "dist/browser/deckjson-core.js");
const editorOutfile = arg("--editor-outfile");
const common = {
	bundle: true,
	format: "iife",
	platform: "browser",
	target: "es2020",
	charset: "utf8",
	legalComments: "inline",
	minify: false,
	sourcemap: false,
	logLevel: "warning",
	/* The same library patches as the shipped bundle (scripts/vendor-patches.mjs), so the comparison
	   harness exercises the code Obsidian runs: jszip from lib/, ECharts with the GeoJSON patch. */
	plugins: [katexAssetsPlugin, vendorPatchesPlugin],
};

await esbuild.build({
	...common,
	entryPoints: [join(here, "src/core/index.ts")],
	globalName: "DeckJsonCore",
	outfile,
	/* exportPptx() takes the document to draw tables and charts in as an option; the harness page
	   calls it with the deck only, so the wrapper supplies the page's own document. The module object
	   only has getters, hence the copy. */
	footer: { js: "DeckJsonCore=Object.assign({},DeckJsonCore,{exportPptx:(function(f){return function(deck,o){return f(deck,Object.assign({doc:document},o));};})(DeckJsonCore.exportPptx)});" },
});
console.log(`[deckjson] browser bundle: ${outfile}`);

if (editorOutfile) {
	await esbuild.build({ ...common, entryPoints: [join(here, "src/editor/index.ts")], globalName: "DeckJsonEditor", outfile: editorOutfile });
	const css = editorOutfile.replace(/\.js$/, "") + ".css";
	mkdirSync(dirname(css), { recursive: true });
	copyFileSync(join(here, "src/editor/editor.css"), css);
	console.log(`[deckjson] editor bundle: ${editorOutfile} (+ ${css})`);
}
