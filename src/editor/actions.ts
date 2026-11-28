/* Changes the editor makes to the deck on the user's behalf: inserting, deleting, duplicating and
 * undoing. Each one takes the undo snapshot before it changes anything. */
import { duplicateElements, newChart, newShape, newTable, newTextBox, removeElements } from "../core/model/insert";
import type { PageElement } from "../core/model/types";
import { randomId } from "../core/model/util";
import type { EditorInstance } from "./instance";

const newId = (): string => randomId("e");

/** Adds `el` to the page (or the master being edited) and selects it, as one undo step. */
function add(ed: EditorInstance, el: PageElement): void {
	ed.commitUndo();
	ed.elements().push(el);
	ed.setSelection([el.id]);
	void ed.render();
}

export function insertText(ed: EditorInstance): void {
	add(ed, newTextBox(newId(), ed.t));
}

export function insertTable(ed: EditorInstance): void {
	add(ed, newTable(newId(), ed.t));
}

export function insertChart(ed: EditorInstance): void {
	add(ed, newChart(newId(), ed.t));
}

export function insertShape(ed: EditorInstance, key: string): void {
	const el = newShape(newId(), key);
	if (el) add(ed, el);
}

export function deleteSelected(ed: EditorInstance): void {
	if (!ed.selIds.length) return;
	ed.commitUndo();
	removeElements(ed.elements(), ed.selIds);
	ed.setSelection([]);
	void ed.render();
}

export function duplicateSelected(ed: EditorInstance): void {
	const sel = ed.selected();
	if (!sel.length) return;
	ed.commitUndo();
	const copies = duplicateElements(sel, newId);
	ed.elements().push(...copies);
	ed.setSelection(copies.map((c) => c.id));
	void ed.render();
}
