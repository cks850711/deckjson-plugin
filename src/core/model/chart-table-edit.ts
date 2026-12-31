/* What a person does to the chart data table (C03): text goes into a cell, rows and columns come and go,
 * a copied range is put in. A cell is named as it is seen: row 0 holds the names of the columns, column 0
 * the categories, and the corner where they meet belongs to nothing. */
import { readNumber, showScalar } from "./chart-number";
import type { ChartTable } from "./chart-table-kinds";
import { PASTE_TABLE_MAX_COLS } from "./paste-table";

const inside = (t: ChartTable, r: number, c: number): boolean => r >= 0 && c >= 0 && r <= t.rows && c <= t.cols && r + c > 0;

export function cellText(t: ChartTable, r: number, c: number): string {
	if (!inside(t, r, c)) return "";
	if (r === 0) return t.name(c - 1);
	return showScalar(c === 0 ? t.first(r - 1) : t.value(r - 1, c - 1));
}

/** Whether a column has a name: those of X values and of sizes have none. */
const isNamed = (t: ChartTable, c: number): boolean => !t.isX?.(c) && !t.isSize?.(c);

/** Whether nothing can be written into the cell: the corner, and above a column without a name. */
export const isFixed = (t: ChartTable, r: number, c: number): boolean => r === 0 && (c === 0 || !isNamed(t, c - 1));

/** Whether the cell is one for a number. */
export const isNumberCell = (t: ChartTable, r: number, c: number): boolean => r > 0 && (c > 0 || t.numericFirst);

/** Writes the text into the cell. "same" when that changes nothing, "bad" when the cell is for a number and the
 *  text is none; the option is as it was in both cases. */
export function setCell(t: ChartTable, r: number, c: number, text: string): "ok" | "same" | "bad" {
	const done = writeCell(t, r, c, text);
	if (done === "ok") t.settle?.();
	return done;
}

function writeCell(t: ChartTable, r: number, c: number, text: string): "ok" | "same" | "bad" {
	if (!inside(t, r, c) || isFixed(t, r, c)) return "same";
	const old = cellText(t, r, c);
	if (!isNumberCell(t, r, c)) {
		const now = text.trim();
		if (now === old) return "same";
		if (r === 0) t.setName(c - 1, now);
		else t.setFirst(r - 1, now);
		return "ok";
	}
	const n = readNumber(text);
	if (n === undefined) return "bad";
	if (n === null ? old === "" : old !== "" && Number(old) === n) return "same";
	if (c === 0) t.setFirst(r - 1, n);
	else t.setValue(r - 1, c - 1, n);
	return "ok";
}

/** Adds an empty row below row `r` (0: above the first one). */
export function addRow(t: ChartTable, r: number): void {
	t.addRow(Math.max(0, Math.min(t.rows, r)));
	t.settle?.();
}

/** Adds a column to the right of column `c`; false when the chart can only have the one it has. `name` makes the
 *  name of the nth series. */
export function addCol(t: ChartTable, c: number, name: (n: number) => string): boolean {
	if (t.fixedCols) return false;
	const names = Array.from({ length: t.cols }, (_, i) => i).filter((i) => isNamed(t, i)).map((i) => t.name(i));
	const taken = new Set(names);
	let n = names.length + 1;
	while (taken.has(name(n)) && n < names.length * 2 + 1) n++;
	t.addCol(Math.max(0, Math.min(t.cols, c)), name(n));
	t.settle?.();
	return true;
}

/** Deletes row `r`; false for the last one left. */
export function dropRow(t: ChartTable, r: number): boolean {
	if (t.rows <= 1 || r < 1 || r > t.rows) return false;
	t.dropRow(r - 1);
	t.settle?.();
	return true;
}

/** Whether the table is down to one column with values, or one series with all its columns. */
export const isLastCol = (t: ChartTable): boolean => t.cols <= (t.stride === 3 ? 2 : 1);

/** Deletes column `c`; false for the last one left. */
export function dropCol(t: ChartTable, c: number): boolean {
	if (t.fixedCols || isLastCol(t) || c < 1 || c > t.cols) return false;
	t.dropCol(c - 1);
	t.settle?.();
	return true;
}

export interface Pasted {
	changed: boolean;
	/** Cells for a number that got something else: they are empty now. */
	bad: number;
	/** Columns that had no place, because the chart has only one. */
	cut: number;
}

/** How many rows one paste may add: a year of days and more. A table on a slide takes 200 (K72), but the rows of this
 *  one are not on the slide, and only those in view are drawn. */
export const CHART_PASTE_MAX_ROWS = 2000;

/** Puts `grid` in from cell (r, c) on. What reaches past the right or bottom edge gets new columns and rows. Null, and
 *  nothing changed, when it needs more of them than one paste may add. What is no number is left out and its cell
 *  emptied: the old number there would look like one of the pasted ones. */
export function pasteGrid(t: ChartTable, r: number, c: number, grid: readonly (readonly string[])[], name: (n: number) => string): Pasted | null {
	const width = grid.reduce((n, row) => Math.max(n, row.length), 0);
	const right = c + width - 1;
	const bottom = r + grid.length - 1;
	const cut = t.fixedCols ? Math.max(0, right - t.cols) : 0;
	if (bottom > t.rows + CHART_PASTE_MAX_ROWS || right - cut > t.cols + PASTE_TABLE_MAX_COLS) return null;
	const out: Pasted = { changed: bottom > t.rows || right - cut > t.cols, bad: 0, cut };
	while (t.rows < bottom) t.addRow(t.rows);
	while (t.cols < right - cut) addCol(t, t.cols, name);
	grid.forEach((row, i) => {
		for (let j = 0; j < width - cut; j++) {
			let done = writeCell(t, r + i, c + j, row[j] ?? "");
			if (done === "bad") {
				out.bad++;
				done = writeCell(t, r + i, c + j, "");
			}
			if (done === "ok") out.changed = true;
		}
	});
	if (out.changed) t.settle?.();
	return out;
}
