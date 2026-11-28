import "./scripts/env.mjs";
import esbuild from "esbuild";
import { execFileSync } from "node:child_process";
import { builtinModules } from "node:module";
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { bundleStyles } from "./scripts/bundle-styles.mjs";
import { checkVersion } from "./scripts/check-version.mjs";
import { katexAssetsPlugin } from "./scripts/katex-assets.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const PLUGIN_ID = "deckjson";

/* Where to write the build. Obsidian only loads what sits in <vault>/.obsidian/plugins/<id>/,
   so building straight into that folder is the only thing that helps during development;
   copying afterwards just creates a second copy you will forget to sync. The vault path differs
   per person, so it is not hardcoded:
     OBSIDIAN_VAULT=/path/to/test-vault npm run build
   or put the same line in .env.local (gitignored). With neither, fall back to dist/ so the
   build still succeeds; Obsidian will not load it from there. */
const root = process.env.OBSIDIAN_VAULT ? resolve(process.env.OBSIDIAN_VAULT) : null;
const OUT_DIR = root ? join(root, ".obsidian/plugins", PLUGIN_ID) : join(here, "dist");
if (!root) console.warn(`[${PLUGIN_ID}] OBSIDIAN_VAULT not set; writing to dist/ (Obsidian will not load it from there)`);

const watch = process.argv.includes("--watch");

const { version } = checkVersion();

/* Two builds can carry the same version number (every dev build before a bump does). So the
   bundle opens with a legal comment naming the commit. Minify keeps comments that open with /*!,
   so `head -c 200 main.js` on any installed copy answers "what exactly is this". "-dirty" means
   uncommitted changes went in. */
function commitOf(dir) {
	const run = (...a) => execFileSync("git", ["-C", dir, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
	try {
		return run("rev-parse", "--short", "HEAD") + (run("status", "--porcelain") ? "-dirty" : "");
	} catch {
		return "unknown";
	}
}
const banner = `/*! DeckJSON plugin ${version} (${commitOf(here)}), built ${new Date().toISOString().slice(0, 16)}Z */`;

if (!existsSync(OUT_DIR)) mkdirSync(OUT_DIR, { recursive: true });

/* manifest.json and styles.css are authored here; the copies in the output directory are build
   artifacts. Edit these, never those. The output's styles.css is the authored one followed by the
   editor's stylesheet (src/editor/editor.css), which is a file of its own because the comparison
   harness loads it by itself. */
const copyStatic = {
	name: "copy-static",
	setup(build) {
		build.onEnd(() => {
			if (existsSync(join(here, "manifest.json"))) copyFileSync(join(here, "manifest.json"), join(OUT_DIR, "manifest.json"));
			writeFileSync(join(OUT_DIR, "styles.css"), bundleStyles(here));
		});
	},
};

const options = {
	entryPoints: [join(here, "src/shell/main.ts")],
	bundle: true,
	// Provided by the host at runtime; bundling them breaks the plugin.
	external: ["obsidian", "electron", "@codemirror/*", "@lezer/*", ...builtinModules],
	format: "cjs",
	target: "es2018",
	// Without this, non-ASCII is escaped to \uXXXX and you cannot grep the output for a string.
	charset: "utf8",
	// Dependency license headers have to survive into the output.
	legalComments: "inline",
	banner: { js: banner },
	/* Release builds are minified. Beyond size, esbuild keeps ordinary comments verbatim when it
	   does not minify; minifying drops every comment except legal ones. Watch builds stay readable. */
	minify: !watch,
	logLevel: "info",
	sourcemap: watch ? "inline" : false,
	treeShaking: true,
	outfile: join(OUT_DIR, "main.js"),
	plugins: [copyStatic, katexAssetsPlugin],
};

if (watch) await (await esbuild.context(options)).watch();
else await esbuild.build(options);
