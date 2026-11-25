/* Builds the core as a standalone browser script for the comparison harness:
 *
 *   node scripts/build-browser.mjs [--outfile <path>]     (default: dist/browser/deckjson-core.js)
 *
 * The bundle is an IIFE that defines one global, `DeckJsonCore`, holding the exports of
 * src/core/index.ts. The global is created by the bundle wrapper (which also hands exportPptx the
 * page's document), so core code itself still never touches page-wide globals. KaTeX's stylesheet and fonts are generated during the build
 * (scripts/katex-assets.mjs). Not minified: stack traces from a failing comparison should point at
 * readable code. This build is never loaded by Obsidian and never written into a vault. */
import esbuild from "esbuild";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { katexAssetsPlugin } from "./katex-assets.mjs";

const here = dirname(dirname(fileURLToPath(import.meta.url)));
const at = process.argv.indexOf("--outfile");
const outfile = at > 0 && process.argv[at + 1] ? resolve(process.argv[at + 1]) : join(here, "dist/browser/deckjson-core.js");

await esbuild.build({
	entryPoints: [join(here, "src/core/index.ts")],
	bundle: true,
	format: "iife",
	globalName: "DeckJsonCore",
	platform: "browser",
	target: "es2020",
	charset: "utf8",
	legalComments: "inline",
	minify: false,
	sourcemap: false,
	logLevel: "warning",
	outfile,
	plugins: [katexAssetsPlugin],
	/* exportPptx() takes the document to draw tables and charts in as an option; the harness page
	   calls it with the deck only, so the wrapper supplies the page's own document. The module object
	   only has getters, hence the copy. */
	footer: { js: "DeckJsonCore=Object.assign({},DeckJsonCore,{exportPptx:(function(f){return function(deck,o){return f(deck,Object.assign({doc:document},o));};})(DeckJsonCore.exportPptx)});" },
});
console.log(`[deckjson] browser bundle: ${outfile}`);
