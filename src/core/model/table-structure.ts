/* The structure of a table (K19), free of the DOM: adding and deleting columns and rows, how wide
 * or tall a column or row is after its handle was dragged, where the handles go, and the heights
 * "fit rows to content" gives. Cell styles, merging and borders are in table.ts. */
import { snapEdgeX, snapEdgeY, type SnapGuides } from "./snap";
import { defCell } from "./table";
import type { PageElement, TableCell, TableElement } from "./types";

/** The parts of a table element these rules read and write. */
export interface TableParts {
	colW: number[];
	rowH: number[];
	cells: TableCell[][];
}

/** A dragged column is never narrower than this, a row never shorter, in slide pixels. */
export const MIN_COL_W = 16;
export const MIN_ROW_H = 12;
/** Fallbacks for a table that has no column or row to copy from. */
const DEFAULT_COL_W = 100;
const DEFAULT_ROW_H = 26;
/** What "fit rows" leaves above the content: cells have no vertical padding, so text would touch the
 *  border; 10 px is about the 0.05 in PowerPoint puts above and below. */
export const FIT_PAD = 10;

/** Whether `el` is a table the rules here can work on (a normalized table always is). */
export const isTableEl = (el: PageElement): el is TableElement => el.type === "table" && Array.isArray((el as Partial<TableElement>).colW) && Array.isArray((el as Partial<TableElement>).rowH);

const sum = (a: readonly number[]): number => a.reduce((x, y) => x + y, 0);

/** Appends a column as wide as the last one; every row gets a default cell. Merges do not extend. */
export function tableAddCol(el: TableParts): void {
	el.colW.push(el.colW[el.colW.length - 1] || DEFAULT_COL_W);
	for (const row of el.cells) row.push(defCell());
}

/** Appends a row as tall as the last one, with a default cell in every column. */
export function tableAddRow(el: TableParts): void {
	el.rowH.push(el.rowH[el.rowH.length - 1] || DEFAULT_ROW_H);
	el.cells.push(el.colW.map(() => defCell()));
}

/** Deletes column `i`. A merged cell it cuts through gets one column less; a merged cell that
 *  starts in it moves to the next column (with its content) and gets one less. The last column
 *  stays. */
export function tableDeleteCol(el: TableParts, i: number): void {
	if (el.colW.length <= 1 || i < 0 || i >= el.colW.length) return;
	for (const row of el.cells) {
		for (let c = 0; c < row.length; c++) {
			const cc = row[c];
			if (!cc || cc.covered || cc.colspan <= 1 || !(c <= i && i < c + cc.colspan)) continue;
			if (c === i) row[i + 1] = { ...cc, colspan: cc.colspan - 1 };
			else row[c] = { ...cc, colspan: cc.colspan - 1 };
		}
	}
	for (const row of el.cells) row.splice(i, 1);
	el.colW.splice(i, 1);
}

/** Deletes row `j`, the same way as tableDeleteCol does for a column. */
export function tableDeleteRow(el: TableParts, j: number): void {
	if (el.rowH.length <= 1 || j < 0 || j >= el.rowH.length) return;
	for (let r = 0; r < el.cells.length; r++) {
		const row = el.cells[r];
		if (!row) continue;
		for (let c = 0; c < row.length; c++) {
			const cc = row[c];
			if (!cc || cc.covered || cc.rowspan <= 1 || !(r <= j && j < r + cc.rowspan)) continue;
			const target = r === j ? el.cells[j + 1] : row;
			if (target) target[c] = { ...cc, rowspan: cc.rowspan - 1 };
		}
	}
	el.cells.splice(j, 1);
	el.rowH.splice(j, 1);
}

/** The width of column `i` after its handle moved by `dx`, `startW` being its width at the press.
 *  What snaps is the column's right edge on the slide (the line between two columns), not the
 *  width itself. */
export function colDragWidth(el: TableParts & { x: number }, i: number, startW: number, dx: number, guides: SnapGuides, zoom: number): number {
	const left = el.x + sum(el.colW.slice(0, i));
	return Math.max(MIN_COL_W, Math.round(snapEdgeX(left + startW + dx, guides, zoom) - left));
}

/** The height of row `i` after its handle moved by `dy`; as colDragWidth, for the bottom edge. */
export function rowDragHeight(el: TableParts & { y: number }, i: number, startH: number, dy: number, guides: SnapGuides, zoom: number): number {
	const top = el.y + sum(el.rowH.slice(0, i));
	return Math.max(MIN_ROW_H, Math.round(snapEdgeY(top + startH + dy, guides, zoom) - top));
}

/** A row as drawn: its top in the table and its height. */
export interface DrawnRow {
	top: number;
	h: number;
}

/** Where the columns and rows of a table are, in the table's own coordinates. Columns are always
 *  cut by their widths. Rows follow what is drawn (a row grows when its text wraps) when every row
 *  is there and measured; otherwise they follow `rowH`. */
export function tableEdges(el: TableParts, drawn: readonly DrawnRow[] | null): { colLeft: number[]; colW: number[]; rowTop: number[]; rowH: number[] } {
	let x = 0;
	const colLeft = el.colW.map((w) => (x += w) - w);
	const measured = drawn && drawn.length === el.rowH.length && drawn.every((r) => r.h > 0);
	if (measured) return { colLeft, colW: [...el.colW], rowTop: drawn.map((r) => r.top), rowH: drawn.map((r) => r.h) };
	let y = 0;
	const rowTop = el.rowH.map((h) => (y += h) - h);
	return { colLeft, colW: [...el.colW], rowTop, rowH: [...el.rowH] };
}

/** The row heights "fit rows" sets, from each row's height with nothing but its content (measured
 *  with every row set to 1 px): content plus FIT_PAD, never under MIN_ROW_H. A row of empty cells
 *  would measure 11 px, below what a handle can drag to. */
export const fittedRowHeights = (measured: readonly number[]): number[] => measured.map((h) => Math.max(MIN_ROW_H, h + FIT_PAD));
