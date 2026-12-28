/* Cells copied from a table and put into another one (K72), free of the DOM.
 *
 * What a pasted cell brings is its text with its style, its alignment and its background: the background
 * because the text colour was chosen for it (white text without its dark background cannot be read). What it
 * leaves as it is are the lines and the vertical place. Lines are shared with the cells around, and a
 * table's frame has to go on around what is pasted.
 *
 * What reaches past the table's right or bottom edge gets new columns and rows, as in PowerPoint, so nothing
 * that was copied is left out. */
import { CELL_STYLE_KEYS, type CellRange, type TableShape } from "./table";
import { mergeRange, splitCell, type MergeTable } from "./table-merge";
import { tableAddCol, tableAddRow } from "./table-structure";
import type { TableCell, TableElement } from "./types";
import { cloneJson } from "./util";
import { PASTE_TABLE_MAX_COLS, PASTE_TABLE_MAX_ROWS } from "./paste-table";

/** The cells of `g`, which cuts no merged cell in two, as a table of its own with the same look. */
export function cutOut(el: TableElement, g: CellRange): TableElement {
	const { cells, colW, rowH, ...rest } = el;
	const part = {
		...rest,
		colW: colW.slice(g.c0, g.c1 + 1),
		rowH: rowH.slice(g.r0, g.r1 + 1),
		cells: cells.slice(g.r0, g.r1 + 1).map((row) => row.slice(g.c0, g.c1 + 1)),
	};
	delete part.groupId; // it was the whole table's
	return cloneJson(part);
}

/** Takes the text out of the cells of `g`, that which merged cells hide included; the cells keep their look. */
export function clearCells(el: TableShape, g: CellRange): void {
	for (const row of el.cells.slice(g.r0, g.r1 + 1)) {
		for (const cell of row.slice(g.c0, g.c1 + 1)) {
			cell.text = "";
			delete cell.runs;
		}
	}
}

/** The table as text, the way a spreadsheet writes one: a tab between cells, a line per row. */
export const tableText = (el: TableShape): string => el.cells.map((row) => row.map((c) => (c.covered ? "" : c.text)).join("\t")).join("\n");

const rangeAt = (r: number, c: number, cell: TableCell | undefined): CellRange => ({ r0: r, c0: c, r1: r + (cell?.rowspan || 1) - 1, c1: c + (cell?.colspan || 1) - 1 });

/** The merged cells of a table that comes from outside. A span that leaves the table or runs into another one
 *  is not kept: the cells it would have covered are cells like the others then. */
function mergesOf(cells: readonly (readonly TableCell[])[], cols: number): CellRange[] {
	const taken = new Set<string>();
	const key = (r: number, c: number): string => `${String(r)} ${String(c)}`;
	const out: CellRange[] = [];
	cells.forEach((row, r) =>
		row.forEach((cell, c) => {
			if (cell.covered || taken.has(key(r, c)) || (cell.colspan || 1) * (cell.rowspan || 1) === 1) return;
			const g = rangeAt(r, c, cell);
			if (g.r1 >= cells.length || g.c1 >= cols) return;
			const own: string[] = [];
			for (let i = g.r0; i <= g.r1; i++) for (let j = g.c0; j <= g.c1; j++) own.push(key(i, j));
			if (own.some((k) => taken.has(k))) return;
			for (const k of own) taken.add(k);
			out.push(g);
		}),
	);
	return out;
}

function fillFrom(cell: TableCell, from: TableCell): void {
	cell.text = from.text;
	if (from.runs) cell.runs = cloneJson(from.runs);
	else delete cell.runs;
	for (const k of CELL_STYLE_KEYS) Object.assign(cell, { [k]: from[k] });
	cell.fill = from.fill;
	cell.align = from.align;
	if (from.lineSpacing === undefined) delete cell.lineSpacing;
	else cell.lineSpacing = from.lineSpacing;
}

const touches = (a: CellRange, b: CellRange): boolean => a.r0 <= b.r1 && a.r1 >= b.r0 && a.c0 <= b.c1 && a.c1 >= b.c0;

/** Puts the cells of `src` (normalized) into `el` from cell (r, c) on and returns the range they are in. Merged
 *  cells of `el` that they land on are split first, those of `src` are merged there. A single cell put on a merged
 *  one goes into it as it is. Null, and nothing changed, when `el` would get more than 40 new columns or 200 rows. */
export function pasteCells(el: TableShape & MergeTable, r: number, c: number, src: TableShape): CellRange | null {
	const rows = src.cells.length;
	const cols = Math.max(0, ...src.cells.map((row) => row.length));
	const first = src.cells[0]?.[0];
	if (!first || r + rows > el.rowH.length + PASTE_TABLE_MAX_ROWS || c + cols > el.colW.length + PASTE_TABLE_MAX_COLS) return null;
	const merges = mergesOf(src.cells, cols);
	const anchor = el.cells[r]?.[c];
	const target = rangeAt(r, c, anchor);
	// One merged cell that is all of `src`: one that only ends in its last corner has other cells before it
	const single = rows * cols === 1 || merges.some((m) => m.r0 === 0 && m.c0 === 0 && m.r1 === rows - 1 && m.c1 === cols - 1);
	if (anchor && single && (target.r1 > r || target.c1 > c)) {
		fillFrom(anchor, first);
		return target;
	}
	while (el.rowH.length < r + rows) tableAddRow(el);
	while (el.colW.length < c + cols) tableAddCol(el);
	const g: CellRange = { r0: r, c0: c, r1: r + rows - 1, c1: c + cols - 1 };
	el.cells.forEach((row, i) =>
		row.forEach((cell, j) => {
			if (!cell.covered && touches(rangeAt(i, j, cell), g)) splitCell(el, i, j);
		}),
	);
	src.cells.forEach((row, i) =>
		row.forEach((from, j) => {
			const cell = el.cells[r + i]?.[c + j];
			if (cell) fillFrom(cell, from);
		}),
	);
	for (const m of merges) mergeRange(el, { r0: r + m.r0, c0: c + m.c0, r1: r + m.r1, c1: c + m.c1 });
	return g;
}
