/* Changes the editor makes to the deck on the user's behalf: inserting, deleting, duplicating and
 * undoing. Each one takes the undo snapshot before it changes anything. */
import { duplicateElements, newChart, newShape, newTable, newTextBox, removeElements } from "../core/model/insert";
import { atEnd, moveToEnd } from "../core/model/layers";
import { addPage, copyPage, removePage } from "../core/model/pages";
import type { PageElement } from "../core/model/types";
import { randomId } from "../core/model/util";
import { openGeomEditor } from "./geom-session";
import type { EditorInstance } from "./instance";
import { closeSorter } from "./sorter";
import { commitTextEdit } from "./text-edit";

const newId = (): string => randomId("e");

/** Adds `el` to the page (or the master being edited) and selects it, as one undo step. A picture or a video may
 *  have taken a while to be read: when the slide sorter was opened meanwhile it closes, so that it is seen where it went. */
export function add(ed: EditorInstance, el: PageElement): void {
	closeSorter(ed);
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
	if (!el) return;
	add(ed, el);
	/* A new custom geometry goes straight to the shape editor, on an empty canvas (K32). */
	if (el.type === "shape" && el.shape === "custGeom") void openGeomEditor(ed, el, true);
}

export function deleteSelected(ed: EditorInstance): void {
	if (!ed.selIds.length) return;
	ed.commitUndo();
	removeElements(ed.elements(), ed.selIds);
	ed.setSelection([]);
	void ed.render();
}

/** Moves what is selected over (`front`) or under everything else. No undo step when it is there already. */
export function selectedToEnd(ed: EditorInstance, front: boolean): void {
	if (atEnd(ed.elements(), ed.selIds, front)) return;
	ed.commitUndo();
	moveToEnd(ed.elements(), ed.selIds, front);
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

/* The page list's changes (K24). Each ends in-place text editing first (the text is part of the state
   to remember), then takes the undo snapshot, then changes the deck. */

/** Adds an empty page right after the current page and opens it. */
export function addNewPage(ed: EditorInstance): void {
	commitTextEdit(ed, false);
	ed.commitUndo();
	const at = ed.deck.pages.findIndex((p) => p.id === ed.pageId);
	ed.openPage(addPage(ed.deck.pages, randomId("p"), at < 0 ? ed.deck.pages.length - 1 : at).id);
}

/** Copies the page at `index` right after itself and opens the copy. */
export function copyPageAt(ed: EditorInstance, index: number): void {
	commitTextEdit(ed, false);
	const before = ed.snapshot();
	const copy = copyPage(ed.deck.pages, index, randomId("p"));
	if (!copy) return;
	ed.commitUndo(before);
	ed.openPage(copy.id);
}

/** Deletes the page at `index` (never the last one). The selection is cleared whichever page goes. */
export function deletePageAt(ed: EditorInstance, index: number): void {
	commitTextEdit(ed, false);
	const before = ed.snapshot();
	const show = removePage(ed.deck.pages, index, ed.pageId);
	if (show === null) return;
	ed.commitUndo(before);
	ed.editing = null;
	if (show !== ed.pageId) ed.openPage(show);
	else {
		ed.selIds = [];
		void ed.render();
	}
}
