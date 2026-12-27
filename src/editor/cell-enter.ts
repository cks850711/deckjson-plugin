/* Which table cell is edited in place (cell-edit.ts): a double-click starts one (K21), and Tab and Shift+Tab
 * move on from it (K52), as in PowerPoint. The move goes to the next or the previous cell in reading order,
 * with all its text selected, passing over the cells a merged one covers. Tab in the last cell adds a row, as
 * the panel's button does, as one undo step (cell-undo.ts); Shift+Tab in the first cell stays there. */
import type { CharSel } from "../core/model/cell-text";
import { isTableEl, tableAddRow } from "../core/model/table-structure";
import type { TableElement } from "../core/model/types";
import { commitCellEdit, openCellEdit } from "./cell-edit";
import { noteCell, type CellPlace } from "./cell-run";
import type { EditorInstance } from "./instance";
import { cellAt } from "./table-cells";

/** Makes the cell at `at` the one being edited, all its text to be selected; openCellEdit() makes its block. */
function editCell(ed: EditorInstance, at: CellPlace, sel: CharSel | null = null): void {
	const { id, r, c, run } = at;
	ed.cellSel = null;
	ed.editing = id;
	ed.cellEdit = { id, r, c, sel, root: null, src: [], pushed: false, snap: noteCell(ed, ed.snapshot(), at), composing: false, compEnd: 0, run };
}

/** Goes on editing the cell at `at` after an undo or a redo, the caret after its text: with the text selected, as
 *  after a Tab, the next key would wipe what the undo has just brought back. */
export function editCellAgain(ed: EditorInstance, at: CellPlace): void {
	const el = ed.elements().find((e) => e.id === at.id);
	const end = el && isTableEl(el) ? (el.cells[at.r]?.[at.c]?.text.length ?? 0) : 0;
	editCell(ed, at, { o0: end, o1: end });
	/* A row that a redo brings back is not on the slide yet; its block comes with the draw. */
	if (ed.boxOf(at.id)?.querySelector(`td[data-r="${String(at.r)}"][data-c="${String(at.c)}"]`)) openCellEdit(ed);
}

/** Starts editing the cell under the pointer of table `el`; a press that is on no cell edits nothing. */
export function startCellEditAt(ed: EditorInstance, e: { clientX: number; clientY: number; target: EventTarget | null }, el: TableElement): void {
	const at = cellAt(ed, el.id, e);
	if (!at) return;
	editCell(ed, { id: el.id, ...at, run: { stepped: false } });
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
	const run = ce.run ?? { stepped: false };
	const next = cells[i + (back ? -1 : 1)];
	if (next) {
		editCell(ed, { id: el.id, ...next, run });
		/* The cell is on the slide already. Its block is opened now, so that a key that comes before the
		   draw, which may have to wait for a chart, goes into it. */
		openCellEdit(ed);
	} else {
		run.stepped = true;
		ed.commitUndo(noteCell(ed, ed.snapshot(), { ...ce, run }));
		tableAddRow(el);
		editCell(ed, { id: el.id, r: el.cells.length - 1, c: 0, run });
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
