/* A new column or row of a table, at the end (K19) or between the others (K58). A merged cell it goes
 * through grows by it, and the new cells inside that one are covered. New cells are empty and look like
 * the ones beside them (K59), lines included (K63). */
import { CELL_STYLE_KEYS, cellRuns, defCell } from "./table";
import { newLines } from "./table-insert-lines";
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

/** An empty cell with the look of `from`: a text style that all the text of a cell has counts as the
 *  cell's own, as it looks the same. Lines are not copied here: they belong to the edges (newLines). */
function cellLike(from: TableCell | undefined, covered: boolean): TableCell {
	const cell: TableCell = { ...defCell(), covered };
	if (!from) return cell;
	const [first, ...others] = cellRuns(from);
	for (const k of CELL_STYLE_KEYS) {
		const same = first && others.every((run) => run[k] === first[k]);
		Object.assign(cell, { [k]: (same ? first[k] : from[k]) ?? cell[k] });
	}
	cell.fill = from.fill;
	cell.align = from.align;
	cell.valign = from.valign;
	if (from.lineSpacing !== undefined) cell.lineSpacing = from.lineSpacing;
	return cell;
}

const rowCells = (el: TableParts, r: number): (Drawn | null)[] => el.colW.map((_w, c) => drawnAt(el, r, c));

/** Whether row `r` looks like a header: all its cells are bold, or all have a background (white is none:
 *  a pasted table has it everywhere). Empty cells do not count unless all are, for a table's corner. */
function looksLikeHeader(el: TableParts, r: number): boolean {
	const cells = rowCells(el, r).flatMap((d) => (d ? [d.cell] : []));
	const said = cells.filter((c) => c.text !== "");
	const looks = (said.length ? said : cells).map((c) => cellLike(c, false));
	return looks.length > 0 && (looks.every((c) => c.bold) || looks.every((c) => !!c.fill && c.fill.toUpperCase() !== "FFFFFF"));
}

/** The boundaries under the header: the one under all of it first, and the one under the first row. */
function headLines(el: TableParts): number[] {
	if (!looksLikeHeader(el, 0)) return [];
	return [Math.max(...rowCells(el, 0).map((d) => d?.bottom ?? 0)), 1];
}

/** Whether a row put in as row `at` comes right under the header: the first row, or the rows its merged
 *  cells reach down to. The deck does not say which row is a header, so it goes by the look. */
function underHeader(el: TableParts, at: number): boolean {
	if (at < 1 || !looksLikeHeader(el, 0)) return false;
	return at === 1 || (at === Math.max(...rowCells(el, 0).map((d) => d?.bottom ?? 0)) && looksLikeHeader(el, at - 1));
}

/** Puts a column in as column `at` (the number of columns: at the end), as wide as the one to its left and
 *  with its look (K59), or that of the one to its right at the start. */
export function tableInsertCol(el: TableParts, at: number): void {
	const from = Math.max(0, at - 1);
	const near = el.cells.map((_row, r) => drawnAt(el, r, from));
	const goesThrough = (d: Drawn | null): d is Drawn => at > 0 && !!d && d.right > at;
	const through = new Set(near.filter(goesThrough).map((d) => d.cell));
	const drawLines = newLines(el, "col", at, { from, header: false, head: [] });
	const fresh = near.map((d) => cellLike(d?.cell, goesThrough(d)));
	el.cells.forEach((row, r) => row.splice(at, 0, ...fresh.slice(r, r + 1)));
	for (const cell of through) cell.colspan += 1;
	el.colW.splice(at, 0, el.colW[from] || DEFAULT_COL_W);
	drawLines(fresh);
}

/** Puts a row in as row `at`, the same way: like the one above it, or below it at the top. Right under the
 *  header it is like the row below, and plain when there is none. */
export function tableInsertRow(el: TableParts, at: number): void {
	const above = rowCells(el, Math.max(0, at - 1));
	const header = underHeader(el, at);
	const last = at >= el.rowH.length;
	const from = header && !last ? at : Math.max(0, at - 1);
	const like = header ? (last ? [] : rowCells(el, at)) : above;
	const goesThrough = (d: Drawn | null): d is Drawn => at > 0 && !!d && d.bottom > at;
	const through = new Set(above.filter(goesThrough).map((d) => d.cell));
	const drawLines = newLines(el, "row", at, { from, header, head: headLines(el) });
	const fresh = above.map((d, c) => cellLike(like[c]?.cell, goesThrough(d)));
	el.cells.splice(at, 0, fresh);
	for (const cell of through) cell.rowspan += 1;
	el.rowH.splice(at, 0, el.rowH[from] || DEFAULT_ROW_H);
	drawLines(fresh);
}
