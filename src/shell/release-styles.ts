/* Takes the slide's stylesheets out again when the plugin unloads. They are constructed sheets
 * adopted by the document (core/render/styles.ts): Obsidian only removes styles.css, so without this
 * every disable and enable leaves one more pair in each window. An Obsidian window cannot exist without
 * a leaf, so the main window and the leaves' windows are all of them. */
import { releaseSlideStyles } from "../core/render/styles";

interface Leaves {
	readonly containerEl: HTMLElement;
	iterateAllLeaves(run: (leaf: { view: { containerEl: HTMLElement } }) => void): void;
}

export function releaseStyles(workspace: Leaves): void {
	const docs = new Set([workspace.containerEl.ownerDocument]);
	workspace.iterateAllLeaves((leaf) => docs.add(leaf.view.containerEl.ownerDocument));
	for (const doc of docs) if (doc.defaultView) releaseSlideStyles(doc.defaultView);
}
