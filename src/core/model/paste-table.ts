/* A table pasted from a spreadsheet, a document or a web page (K23): the rules that need no DOM.
 * The browser lays the pasted html out and a reader (render/paste-measure.ts) reports what it measured;
 * this file decides where each source cell lands and turns the measurements into the table element
 * and the picture elements that were inside its cells.
 *
 * Numbers that come from the reference implementation and are pinned by its comparison cases: the
 * 40 columns and 200 rows kept, the 30% and 92% limits of a table with no width of its own, the 24 px
 * and 21 px minimums, the thin default border, the centring. */
import { pt2px } from "./constants";
import type { PageElement, TableCell } from "./types";
import { defCell } from "./table";

/** One fixed size for every pasted cell, whatever the source used: sources shrink their text to fit
 *  their own page, and that compromise is not worth carrying over. 10.5 pt is 14 px. */
export const PASTE_TABLE_PT = 10.5;
export const PASTE_TABLE_MAX_COLS = 40;
export const PASTE_TABLE_MAX_ROWS = 200;
/* Bounds on what is read at all, chosen here (the reference has none). A table of the largest kept
   size is 8,000 cells; a spreadsheet's html for that is a few megabytes, pictures included, and
   about 30,000 elements. 16 million characters and 200,000 elements leave several times that room,
   and keep parsing and the browser's layout of the measured copy to a second or two. */
export const PASTE_TABLE_MAX_CHARS = 16_000_000;
export const PASTE_TABLE_MAX_ELEMENTS = 200_000;
/** Nesting deeper than this is cut: real tables sit a dozen levels down. */
export const PASTE_TABLE_MAX_DEPTH = 256;

const MIN_SHARE = 0.3;
const MAX_SHARE = 0.92;
const MIN_COL = 24;
/** A row is at least 1.5 times as high as its text. */
const MIN_ROW = Math.round(pt2px(PASTE_TABLE_PT) * 1.5);
const BORDER = { pt: 0.75, color: "999999" } as const;

export interface Span {
	cs: number;
	rs: number;
}

export interface Grid {
	rows: number;
	cols: number;
	/** Where each cell of each source row lands, in the order the row lists them; only the first 200 rows. */
	at: { r: number; c: number }[][];
}

/** Places the cells of a table's rows on the grid. A cell that spans rows takes room in the rows
 *  below it, so the nth cell of a row is not always in the nth column. The grid is cut at 40
 *  columns and 200 rows; nothing past them is placed, so spans cannot make the work grow. */
export function gridOf(spans: readonly (readonly Span[])[]): Grid {
	const rowsKept = Math.min(spans.length, PASTE_TABLE_MAX_ROWS);
	const taken: boolean[][] = Array.from({ length: rowsKept }, () => []);
	const at: Grid["at"] = [];
	let widest = 0;
	for (let r = 0; r < rowsKept; r++) {
		const placed: { r: number; c: number }[] = [];
		let c = 0;
		for (const s of spans[r] ?? []) {
			while (taken[r]?.[c]) c++;
			placed.push({ r, c });
			widest = Math.max(widest, c + Math.max(1, s.cs));
			if (c < PASTE_TABLE_MAX_COLS) {
				const toRow = Math.min(rowsKept, r + Math.max(1, s.rs));
				const toCol = Math.min(PASTE_TABLE_MAX_COLS, c + Math.max(1, s.cs));
				for (let i = r; i < toRow; i++) for (let j = c; j < toCol; j++) (taken[i] ??= [])[j] = true;
			}
			c += Math.max(1, s.cs);
		}
		at.push(placed);
	}
	return { rows: rowsKept, cols: Math.min(widest, PASTE_TABLE_MAX_COLS), at };
}

export interface PastedCell {
	r: number;
	c: number;
	cs: number;
	rs: number;
	cell: TableCell;
}

export interface PastedPicture {
	r: number;
	c: number;
	cs: number;
	rs: number;
	/** The picture's own data: address. */
	src: string;
	/** Size on the measured page, and how far below the top of its cell it sat. */
	w: number;
	h: number;
	dy: number;
	natW: number;
	natH: number;
}

export interface MeasuredTable {
	rows: number;
	cols: number;
	/** Widest measured cell per column and tallest per row, 0 where nothing was measured. */
	colW: number[];
	rowH: number[];
	cells: PastedCell[];
	pictures: PastedPicture[];
	/** The source wrote an absolute width (pixels): the table keeps it, narrow or wide. */
	absoluteWidth: boolean;
}

export interface PasteIds {
	newId: () => string;
	newGroupId: () => string;
}

const sum = (a: readonly number[], from: number, n: number): number => a.slice(from, from + n).reduce((x, y) => x + y, 0);

function average(a: readonly number[]): number {
	const v = a.filter((n) => n > 0);
	return v.length ? v.reduce((x, y) => x + y, 0) / v.length : 0;
}

/** Column widths and row heights from the measurements: a column or row nothing was measured in
 *  (every cell there is merged into another) takes the average, there are minimums, and a table
 *  with no width of its own is widened or narrowed into 30% to 92% of the stage's width. */
function finalSizes(m: MeasuredTable, stageW: number): { colW: number[]; rowH: number[] } {
	const dw = average(m.colW) || 96;
	const dh = average(m.rowH) || 28;
	let colW = Array.from({ length: m.cols }, (_, i) => Math.max(MIN_COL, Math.round(m.colW[i] || dw)));
	const rowH = Array.from({ length: m.rows }, (_, i) => Math.max(MIN_ROW, Math.round(m.rowH[i] || dh)));
	const total = sum(colW, 0, colW.length);
	const lo = stageW * MIN_SHARE;
	const hi = stageW * MAX_SHARE;
	const k = m.absoluteWidth ? 1 : total > hi ? hi / total : total < lo ? lo / total : 1;
	if (k !== 1) colW = colW.map((w) => Math.max(MIN_COL, Math.round(w * k)));
	return { colW, rowH };
}

function cellGrid(m: MeasuredTable): TableCell[][] {
	const cells: TableCell[][] = Array.from({ length: m.rows }, () => Array.from({ length: m.cols }, () => defCell()));
	for (const it of m.cells) {
		if (it.r >= m.rows || it.c >= m.cols) continue;
		const cs = Math.min(Math.max(1, it.cs), m.cols - it.c);
		const rs = Math.min(Math.max(1, it.rs), m.rows - it.r);
		cells[it.r]![it.c] = { ...it.cell, colspan: cs, rowspan: rs, covered: false };
		for (let i = it.r; i < it.r + rs; i++)
			for (let j = it.c; j < it.c + cs; j++) if (i !== it.r || j !== it.c) cells[i]![j]!.covered = true;
	}
	return cells;
}

/** The elements a paste adds: the table, centred on the stage, then a picture element for each picture
 *  that was in a cell. All of them share one new group id when there are pictures, so they move
 *  together. Null when there is nothing to paste. A picture is placed from the final column widths
 *  and row heights (centred in its cell or merged cells, keeping how far down it sat), and shrunk
 *  with its ratio when it is wider than its cell. */
export function buildPasted(m: MeasuredTable, stage: { w: number; h: number }, ids: PasteIds): PageElement[] | null {
	if (m.rows < 1 || m.cols < 1) return null;
	const { colW, rowH } = finalSizes(m, stage.w);
	const tw = sum(colW, 0, colW.length);
	const th = sum(rowH, 0, rowH.length);
	const x = Math.max(0, Math.round((stage.w - tw) / 2));
	const y = Math.max(0, Math.round((stage.h - th) / 2));
	const table = { id: ids.newId(), type: "table", x, y, colW, rowH, cells: cellGrid(m), border: { ...BORDER } } as unknown as PageElement;
	if (!m.pictures.length) return [table];
	const groupId = ids.newGroupId();
	table.groupId = groupId;
	const out: PageElement[] = [table];
	for (const p of m.pictures) {
		const cw = sum(colW, p.c, p.cs);
		const ch = sum(rowH, p.r, p.rs);
		const k = Math.min(1, cw / p.w);
		const w = Math.max(1, Math.round(p.w * k));
		const h = Math.max(1, Math.round(p.h * k));
		const image: Record<string, unknown> = {
			id: ids.newId(),
			type: "image",
			groupId,
			x: Math.round(x + sum(colW, 0, p.c) + (cw - w) / 2),
			y: Math.round(y + sum(rowH, 0, p.r) + Math.min(Math.max(0, p.dy * k), Math.max(0, ch - h))),
			w,
			h,
			natW: p.natW,
			natH: p.natH,
			dataUrl: p.src,
		};
		out.push(image as unknown as PageElement);
	}
	return out;
}
