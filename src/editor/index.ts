/* Entry point of the editor. The shell creates one editor per open tab; the comparison harness
 * loads the browser bundle (scripts/build-browser.mjs --editor-outfile), which exposes this module
 * as the global `DeckJsonEditor`:
 *
 *   const ed = await DeckJsonEditor.mount(root, { deck, lang, idPrefix, zoom, settings, services });
 *   ed.handleKey(keyboardEvent);   // the shell forwards keys; the editor never listens on the document
 *   ed.handleSelectionChange();    // the shell forwards the document's selectionchange
 *   ed.debugState();               // read-only snapshot: deck, page, selection, editing, textSel, masterEdit
 *   ed.focusEditor();              // put the keyboard focus on the editor (paste events go to the focused node)
 *   ed.destroy();
 *
 * The editor's stylesheet (editor.css) is shipped next to the bundle and in the plugin's styles.css;
 * every rule is scoped under the root element's classes. */
import { EditorInstance } from "./instance";
import type { MountOptions } from "./types";

export { followWindow } from "./follow-window";
export { setUnsaved } from "./history-buttons";
export { enterTyped, typedUnfinished, typedWaiting } from "./typed-field";
export type { EditorDebugState } from "./instance";
export type { EditorInstance } from "./instance";
export { endPresent, present } from "./present";
export type { DraggedImage, EditorServices, EditorSettings, MountOptions } from "./types";
export { chosenView, openView, type ChosenView } from "./view";

/** Builds an editor inside `root` (replacing its children) and draws the first page. */
export async function mount(root: HTMLElement, options: MountOptions): Promise<EditorInstance> {
	const ed = new EditorInstance(root, options);
	await ed.render();
	if (options.focus !== false) ed.focusEditor();
	return ed;
}
