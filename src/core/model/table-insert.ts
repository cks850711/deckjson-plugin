/* A new column or row of a table, at the end (K19) or between the others (K58). A merged cell it goes
 * through grows by it, and the new cells inside that one are covered. */
import { defCell } from "./table";
import type { TableParts } from "./table-structure";
import type { TableCell } from "./types";

/** Fallbacks for a table that has no column or row to copy from. */
const DEFAULT_COL_W = 100;
const DEFAULT_ROW_H = 26;

/** The cell drawn at (r, c), the merged one when that covers it, and the column and row after its last. */
interface Drawn {
	cell: TableCell;
	right: number;
	bottom: number;
}

function drawnAt(el: TableParts, r: number, c: number): Drawn | null {
	for (let i = r; i >= 0; i--) {
		for (let j = c; j >= 0; j--) {
			const cell = el.cells[i]?.[j];
			if (!cell || cell.covered) continue;
			/* Never past the table's edge, where only a malformed span reaches. */
			const right = Math.min(el.colW.length, j + (cell.colspan || 1));
			const bottom = Math.min(el.rowH.length, i + (cell.rowspan || 1));
			if (right > c && bottom > r) return { cell, right, bottom };
		}
	}
	return null;
}

/** Puts a column in as column `at` (the number of columns: at the end), as wide as the one to its left,
 *  or to its right at the start. */
export function tableInsertCol(el: TableParts, at: number): void {
	const near = el.cells.map((_row, r) => (at > 0 ? drawnAt(el, r, at - 1) : null));
	const through = new Set(near.flatMap((d) => (d && d.right > at ? [d.cell] : [])));
	el.cells.forEach((row, r) => row.splice(at, 0, { ...defCell(), covered: (near[r]?.right ?? 0) > at }));
	for (const cell of through) cell.colspan += 1;
	el.colW.splice(at, 0, el.colW[Math.max(0, at - 1)] || DEFAULT_COL_W);
}

/** Puts a row in as row `at`, the same way: as tall as the one above it, or below it at the top. */
export function tableInsertRow(el: TableParts, at: number): void {
	const near = el.colW.map((_w, c) => (at > 0 ? drawnAt(el, at - 1, c) : null));
	const through = new Set(near.flatMap((d) => (d && d.bottom > at ? [d.cell] : [])));
	el.cells.splice(at, 0, near.map((d) => ({ ...defCell(), covered: (d?.bottom ?? 0) > at })));
	for (const cell of through) cell.rowspan += 1;
	el.rowH.splice(at, 0, el.rowH[Math.max(0, at - 1)] || DEFAULT_ROW_H);
}
