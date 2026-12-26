import "./scripts/env.mjs";
import esbuild from "esbuild";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { bundleStyles } from "./scripts/bundle-styles.mjs";
import { checkVersion } from "./scripts/check-version.mjs";
import { katexAssetsPlugin } from "./scripts/katex-assets.mjs";
import { buildBanner, noticesComment } from "./scripts/release-text.mjs";
import { scanBundle } from "./scripts/scan-bundle.mjs";
import { vendorPatchesPlugin } from "./scripts/vendor-patches.mjs";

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

/* `head -c 200 main.js` answers "what exactly is this": minify keeps comments that open with /*!.
   A build into a vault names its commit ("-dirty" means uncommitted changes went in) and the time; the
   release build names only the version, so that building the same commit again gives the same bytes
   (scripts/release-text.mjs). */
function commitOf(dir) {
	const run = (...a) => execFileSync("git", ["-C", dir, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
	try {
		return run("rev-parse", "--short", "HEAD") + (run("status", "--porcelain") ? "-dirty" : "");
	} catch {
		return "unknown";
	}
}
const banner = buildBanner({ version, installed: root ? { commit: commitOf(here), time: new Date() } : undefined });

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
	/* Provided by the host at runtime; bundling them breaks the plugin. Node built-ins are not listed:
	   a library that asks for one must be handled by its "browser" field or by scripts/vendor-patches.mjs,
	   otherwise the build stops instead of shipping a require() that fails on mobile. */
	external: ["obsidian", "electron", "@codemirror/*", "@lezer/*"],
	format: "cjs",
	target: "es2018",
	// Without this, non-ASCII is escaped to \uXXXX and you cannot grep the output for a string.
	charset: "utf8",
	// Dependency license headers have to survive into the output.
	legalComments: "inline",
	banner: { js: banner },
	footer: { js: noticesComment(here) },
	/* Release builds are minified. Beyond size, esbuild keeps ordinary comments verbatim when it
	   does not minify; minifying drops every comment except legal ones. Watch builds stay readable. */
	minify: !watch,
	logLevel: "info",
	sourcemap: watch ? "inline" : false,
	treeShaking: true,
	outfile: join(OUT_DIR, "main.js"),
	plugins: [copyStatic, katexAssetsPlugin, vendorPatchesPlugin],
};

/* The scanner reads main.js, so so does the build: a pattern it rejects stops the release build here,
   not at submission. Skipped in watch mode, where the output is not minified or meant for release. */
function scanOutput() {
	const { errors, residual } = scanBundle(readFileSync(join(OUT_DIR, "main.js"), "utf8"));
	if (errors.length) {
		console.error(`[${PLUGIN_ID}] main.js would be rejected by the community scanner:\n  ${errors.join("\n  ")}`);
		process.exit(1);
	}
	console.log(`[${PLUGIN_ID}] bundle scan: 0 errors; left on purpose: ${Object.entries(residual).map(([k, v]) => `${k} ${v}`).join(", ")}`);
}

if (watch) await (await esbuild.context(options)).watch();
else {
	await esbuild.build(options);
	scanOutput();
}
