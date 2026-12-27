/* Cells of a table (K20), free of the DOM: the highlighted range and how it grows to whole merged
 * cells, merging and unmerging it, which cells a style reaches, and setting a cell's own style.
 * Borders are in table.ts, those of a merged cell in table-merge.ts. */
import { cellRuns, normCell, type CellRange, type TableShape } from "./table";
import { mergeRange, splitCell, type MergeTable } from "./table-merge";
import type { MarkdownOptions, TableCell } from "./types";

/** The highlighted cells of one table: both corners included. */
export interface CellSel extends CellRange {
	id: string;
}

type Rec = Record<string, unknown>;

/** The rectangle between two cells, grown until it cuts no merged cell in two. A drag that ends on a
 *  cell a merged cell covers counts as that merged cell (the caller gives its anchor). */
export function normalizeCellSel(el: TableShape & { id: string }, ra: number, ca: number, rb: number, cb: number): CellSel {
	const R = el.rowH.length;
	const C = el.colW.length;
	let r0 = Math.max(0, Math.min(ra, rb));
	let r1 = Math.min(R - 1, Math.max(ra, rb));
	let c0 = Math.max(0, Math.min(ca, cb));
	let c1 = Math.min(C - 1, Math.max(ca, cb));
	/* Each pass takes in every merged cell that touches the range; a block taken in can reach the next
	   one, so it repeats until nothing changes (the limit only guards against a malformed table). */
	for (let guard = 0; guard < 64; guard++) {
		let changed = false;
		for (let r = 0; r < R; r++) {
			for (let c = 0; c < C; c++) {
				const cc = el.cells[r]?.[c];
				if (!cc || cc.covered || (cc.colspan || 1) * (cc.rowspan || 1) === 1) continue;
				const er = r + (cc.rowspan || 1) - 1;
				const ec = c + (cc.colspan || 1) - 1;
				if (!(r <= r1 && er >= r0 && c <= c1 && ec >= c0)) continue;
				if (r < r0 || er > r1 || c < c0 || ec > c1) changed = true;
				r0 = Math.min(r0, r);
				r1 = Math.max(r1, er);
				c0 = Math.min(c0, c);
				c1 = Math.max(c1, ec);
			}
		}
		if (!changed) break;
	}
	return { id: el.id, r0, c0, r1, c1 };
}

/** What the button next to the highlight does: merge two cells or more, unmerge exactly one merged
 *  cell, nothing for a single cell that is not merged. */
export function mergeKind(el: TableShape, sel: CellRange): "merge" | "unmerge" | null {
	const cs = sel.c1 - sel.c0 + 1;
	const rs = sel.r1 - sel.r0 + 1;
	const a = el.cells[sel.r0]?.[sel.c0];
	const merged = !!a && ((a.colspan || 1) > 1 || (a.rowspan || 1) > 1) && (a.colspan || 1) === cs && (a.rowspan || 1) === rs;
	if (merged) return "unmerge";
	return cs < 2 && rs < 2 ? null : "merge";
}

/** Merges the highlighted range into its top left cell; the text of the cells it covers stays where
 *  it is (unmerging brings the cells back with it). A single cell is left as it is. */
export function mergeSel(el: MergeTable, sel: CellRange): void {
	if (sel.c1 > sel.c0 || sel.r1 > sel.r0) mergeRange(el, sel);
}

/** How many cells with text a merge of the range hides: all but its first one. They keep their text, so
 *  splitting the cell again brings it back. */
export function hiddenByMerge(el: TableShape, sel: CellRange): number {
	let n = 0;
	for (let r = sel.r0; r <= sel.r1; r++) {
		for (let c = sel.c0; c <= sel.c1; c++) {
			const cc = el.cells[r]?.[c];
			if (cc && !cc.covered && !(r === sel.r0 && c === sel.c0) && cellRuns(cc).some((x) => x.text.trim() !== "")) n++;
		}
	}
	return n;
}

/** Splits the merged cell the range is; the range shrinks to its anchor cell. */
export function unmergeSel(el: MergeTable, sel: CellSel): CellSel {
	splitCell(el, sel.r0, sel.c0);
	return { id: sel.id, r0: sel.r0, c0: sel.c0, r1: sel.r0, c1: sel.c0 };
}

/** The cells a style reaches: the highlighted ones, or the whole table when nothing is highlighted
 *  (and when the highlight holds nothing); never a cell a merged cell covers. */
export function scopedCells(el: TableShape, sel: CellRange | null): TableCell[] {
	if (sel) {
		const out: TableCell[] = [];
		for (let r = sel.r0; r <= sel.r1; r++) {
			for (let c = sel.c0; c <= sel.c1; c++) {
				const cc = el.cells[r]?.[c];
				if (cc && !cc.covered) out.push(cc);
			}
		}
		if (out.length) return out;
	}
	return el.cells.flat().filter((c) => !c.covered);
}

/** The cell the panel shows the style of: the first of the highlight, else the table's first cell. */
export function anchorCell(el: TableShape, sel: CellRange | null): TableCell | undefined {
	if (sel) return el.cells[sel.r0]?.[sel.c0];
	return el.cells.flat().find((c) => !c.covered) ?? el.cells[0]?.[0];
}

/** Sets a style of the whole cell; the runs that carried their own value of it give it up, so the
 *  cell's text looks the same all through. */
export function setCellStyle(cell: TableCell, key: "bold" | "italic" | "color" | "sizePt", value: boolean | string | number, md: MarkdownOptions): void {
	(cell as unknown as Rec)[key] = value;
	if (!Array.isArray(cell.runs)) return;
	for (const r of cell.runs) delete (r as unknown as Rec)[key];
	normCell(cell as unknown as Rec, md);
}
