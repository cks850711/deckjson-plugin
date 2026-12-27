/* Adding a row or a column beside the selected cells (K58). The same cells stay selected, or the same cell
 * goes on being edited, so their place moves along when the new one goes in before them; undo and redo
 * bring the place back with the table. */
import type { Snapshot } from "../core/model/history";
import type { CellSel } from "../core/model/table-cells";
import { tableInsertCol, tableInsertRow } from "../core/model/table-insert";
import { isTableEl } from "../core/model/table-structure";
import type { TableElement } from "../core/model/types";
import { noteCell } from "./cell-run";
import type { EditorInstance } from "./instance";

export type Beside = "above" | "below" | "left" | "right";

/** Adds one row or column of `el` at that edge of `sel`, however many cells it holds. */
export function insertBeside(ed: EditorInstance, el: TableElement, sel: CellSel, side: Beside): void {
	if (side === "above" || side === "below") tableInsertRow(el, side === "above" ? sel.r0 : sel.r1 + 1);
	else tableInsertCol(el, side === "left" ? sel.c0 : sel.c1 + 1);
	const dr = side === "above" ? 1 : 0;
	const dc = side === "left" ? 1 : 0;
	const { cellSel: s, cellEdit: ce } = ed;
	if (s?.id === el.id) ed.cellSel = { id: s.id, r0: s.r0 + dr, c0: s.c0 + dc, r1: s.r1 + dr, c1: s.c1 + dc };
	if (ce?.id === el.id) {
		ce.r += dr;
		ce.c += dc;
	}
}

interface Place {
	sel: CellSel;
	size: string;
	/** The selection is one of keepCellSel's. */
	keep: boolean;
}

const kept = new WeakSet<CellSel>();

/** Makes undo and redo bring this selection back with the table even when its size stays the same: a paste
 *  (K72) moves the highlight, and can split and merge cells under it. */
export function keepCellSel(sel: CellSel): CellSel {
	kept.add(sel);
	return sel;
}

/** The selected cells when a snapshot was taken, and how many rows and columns their table had. */
const places = new WeakMap<Snapshot, Place>();

function sizeOf(ed: EditorInstance, id: string): string {
	const el = ed.elements().find((e) => e.id === id);
	return el && isTableEl(el) ? `${String(el.rowH.length)} ${String(el.colW.length)}` : "";
}

/** Remembers for a new snapshot which cells are selected, or which one is being edited. */
export function noteCellSel(ed: EditorInstance, s: Snapshot): Snapshot {
	if (ed.cellSel) places.set(s, { sel: { ...ed.cellSel }, size: sizeOf(ed, ed.cellSel.id), keep: kept.has(ed.cellSel) });
	return noteCell(ed, s);
}

/** Undo or redo is about to go back to `s`. When that changes how many rows or columns the table has, the
 *  highlight of now would be on other cells, so the one of then comes back; otherwise it stays. */
export function restoreCellSel(ed: EditorInstance, s: Snapshot): void {
	const then = places.get(s);
	if (!then || ed.cellSel?.id !== then.sel.id) return;
	if (then.keep) ed.cellSel = keepCellSel({ ...then.sel });
	else if (sizeOf(ed, then.sel.id) !== then.size) ed.cellSel = { ...then.sel };
}
