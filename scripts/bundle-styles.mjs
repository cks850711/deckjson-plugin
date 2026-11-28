/* The plugin's styles.css as it ships: the authored styles.css (embeds, the editor's tab) followed
 * by the editor's stylesheet. The editor keeps its own file, src/editor/editor.css, because the
 * comparison harness loads it by itself; Obsidian only reads the one styles.css next to main.js.
 * Exported for esbuild.config.mjs and for the test that checks the two are in the output. */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const STYLE_SOURCES = ["styles.css", "src/editor/editor.css"];

/** The text of the shipped styles.css, built from the files under `root`. */
export function bundleStyles(root) {
	return STYLE_SOURCES.filter((f) => existsSync(join(root, f)))
		.map((f) => readFileSync(join(root, f), "utf8"))
		.join("\n");
}
