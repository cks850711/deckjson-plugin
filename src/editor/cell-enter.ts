/* Which table cell is edited in place (cell-edit.ts): a double-click starts one (K21), and Tab and Shift+Tab
 * move on from it (K52), as in PowerPoint. The move goes to the next or the previous cell in reading order,
 * with all its text selected, passing over the cells a merged one covers. Tab in the last cell adds a row, as
 * the panel's button does, as one undo step; Shift+Tab in the first cell stays there. */
import { isTableEl, tableAddRow } from "../core/model/table-structure";
import type { TableElement } from "../core/model/types";
import { commitCellEdit, openCellEdit } from "./cell-edit";
import type { EditorInstance } from "./instance";
import { cellAt } from "./table-cells";

/** Makes cell (r, c) of table `id` the one being edited, all its text to be selected; openCellEdit() makes its block. */
function editCell(ed: EditorInstance, id: string, r: number, c: number): void {
	ed.cellSel = null;
	ed.editing = id;
	ed.cellEdit = { id, r, c, sel: null, root: null, src: [], pushed: false, snap: ed.snapshot(), composing: false, compEnd: 0 };
}

/** Starts editing the cell under the pointer of table `el`; a press that is on no cell edits nothing. */
export function startCellEditAt(ed: EditorInstance, e: { clientX: number; clientY: number; target: EventTarget | null }, el: TableElement): void {
	const at = cellAt(ed, el.id, e);
	if (!at) return;
	editCell(ed, el.id, at.r, at.c);
	openCellEdit(ed); // before the draw, as in move()
	void ed.render();
}

/** The cells that no merged cell covers, row by row. */
const openCells = (el: TableElement): { r: number; c: number }[] => el.cells.flatMap((row, r) => row.flatMap((cell, c) => (cell.covered ? [] : [{ r, c }])));

function move(ed: EditorInstance, back: boolean): void {
	const ce = ed.cellEdit;
	const el = ed.elements().find((e) => e.id === ce?.id);
	if (!ce || !el || !isTableEl(el)) return;
	const cells = openCells(el);
	const i = cells.findIndex((x) => x.r === ce.r && x.c === ce.c);
	if (i < 0 || (back && i === 0)) return;
	commitCellEdit(ed, false);
	const next = cells[i + (back ? -1 : 1)];
	if (next) {
		editCell(ed, el.id, next.r, next.c);
		/* The cell is on the slide already. Its block is opened now, so that a key that comes before the
		   draw, which may have to wait for a chart, goes into it. */
		openCellEdit(ed);
	} else {
		ed.commitUndo();
		tableAddRow(el);
		editCell(ed, el.id, el.cells.length - 1, 0);
	}
	void ed.render();
}

/** A Tab in the block being edited. It never takes the focus away, whatever is held with it. */
export function tabKey(ed: EditorInstance, e: KeyboardEvent): void {
	e.preventDefault();
	if (!e.ctrlKey && !e.metaKey && !e.altKey) move(ed, e.shiftKey);
}

/** Between a Tab that added a row and the draw of that row there is no block, and the editor itself has the
 *  focus: a Tab then must not take it out of the editor. */
export function attachCellTab(ed: EditorInstance): void {
	ed.listen(ed.root, "keydown", (e) => {
		if (e.key === "Tab" && ed.cellEdit && e.target === ed.root) e.preventDefault();
	});
}
