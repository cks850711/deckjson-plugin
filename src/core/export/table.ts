/* Tables. Row heights are the drawn heights (rows grow with wrapped text), measured from the
 * renderer's output by the caller; without a measurement the stored minimum heights are used. */
import { px2in } from "../model/constants";
import { cellRuns, cellSide, type Side } from "../model/table";
import type { TableCell, TableElement } from "../model/types";
import { own } from "../model/util";
import type { ExportContext, SlideSink } from "./context";
import { cellRunsPptx, type Opts, type PText } from "./runs";

const VALIGN: Readonly<Record<string, string>> = { top: "top", middle: "middle", bottom: "bottom" };
const SIDES: readonly Side[] = ["t", "r", "b", "l"];

/* A row whose every cell is covered by a merge from above (two rows of a one-column table merged) is
   not written; its height goes to the row above. PowerPoint never keeps such rows: merging them in
   PowerPoint saves one row with the heights added and no rowSpan. Written literally (rowSpan plus a
   row of vMerge), PowerPoint draws the row as an empty default cell in one-column tables, and
   LibreOffice moves the whole table to the top-left corner and loses a row. Every column of such a
   row is spanned by a cell that also spans the row above, so adding the height there keeps every
   cell's outline; the spanning cells lose one from their rowspan. Only the export changes.
   The first rows are the exception: nothing is above them, so no cell spans them and there is no
   row to take the height. It goes to the next written row instead; otherwise every row below
   would take the height of the row before it and the table would end one row short. */
export function mergeDeadRows(cells: readonly (readonly TableCell[])[], heights: readonly number[]): { dead: boolean[]; rowH: number[] } {
	const dead = cells.map((row) => row.length > 0 && row.every((c) => c.covered));
	const rowH: number[] = [];
	let carry = 0; // height of dead rows at the top, waiting for the first written row
	heights.forEach((h, i) => {
		if (!dead[i]) rowH.push(h + carry);
		else if (rowH.length) rowH[rowH.length - 1] = (rowH[rowH.length - 1] ?? 0) + h;
		else {
			carry += h;
			return;
		}
		carry = 0;
	});
	return { dead, rowH };
}

function liveSpan(dead: readonly boolean[], r: number, n: number): number {
	let k = 0;
	for (let i = r; i < r + n && i < dead.length; i++) if (!dead[i]) k++;
	return k;
}

function cellOpts(el: TableElement, cell: TableCell, tr: number): Opts {
	return {
		align: cell.align || "left",
		valign: own(VALIGN, cell.valign || "middle"),
		bold: !!cell.bold,
		italic: !!cell.italic,
		color: cell.color || "1A1A1A",
		fontSize: cell.sizePt || 12,
		margin: [0, 0.03, 0, 0.03], // ⚠ inches: 0.03 in is about 2.2 pt, the 3 px of the canvas
		// One <a:lnSpc> per paragraph: the largest size of the cell, so mixed sizes are not clipped
		lineSpacing: Math.round(Math.max(...cellRuns(cell).map((r) => r.sizePt || 12)) * (cell.lineSpacing || 1.2) * 10) / 10,
		// Four sides in the library's order [top, right, bottom, left]; it knows dash and solid only
		border: SIDES.map((k) => {
			const s = cellSide(el, cell, k);
			return s ? { type: s.dash ? "dash" : "solid", pt: s.pt, color: s.color } : { type: "none" };
		}),
		...(cell.fill ? { fill: { color: cell.fill, ...(tr ? { transparency: tr } : {}) } } : {}),
	};
}

/** Whether a cell is given to the library as runs, not as one string.
 *  A flat cell whose text ends with a line break goes the same way: the library does not split such a string
 *  and writes the raw line break into <a:t>. Other flat cells keep the string path. */
export const cellHasRuns = (cell: TableCell): boolean => (Array.isArray(cell.runs) && cell.runs.length > 0) || /\n$/.test(String(cell.text || ""));

/* Mixed runs: the cell text becomes a run list (line breaks split by cellRunsPptx).
   ⚠ The four text style keys must be removed from the cell then: the library writes b="1" only for a
   true value and never b="0", so a run that is not bold inside a bold cell would be overridden by
   the cell's b="1" (the whole cell turned bold). Without them each run decides for itself. A flat
   cell keeps the single-string path, so older decks export byte for byte as before. */
function cellEntry(el: TableElement, cell: TableCell, ri: number, dead: readonly boolean[], tr: number): { text: string | PText[]; options: Opts } {
	const o = cellOpts(el, cell, tr);
	if (cell.colspan > 1) o.colspan = cell.colspan;
	const rs = cell.rowspan > 1 ? liveSpan(dead, ri, cell.rowspan) : 1;
	if (rs > 1) o.rowspan = rs;
	if (cellHasRuns(cell)) {
		for (const k of ["bold", "italic", "color", "fontSize"]) delete o[k];
		return { text: cellRunsPptx(cell), options: o };
	}
	return { text: String(cell.text || ""), options: o };
}

export function addTableToSlide(ctx: ExportContext, slide: SlideSink, el: TableElement): void {
	const tr = el.opacity !== null && el.opacity !== undefined && el.opacity < 100 ? 100 - el.opacity : 0;
	const { dead, rowH } = mergeDeadRows(el.cells, ctx.rows.get(el.id) ?? el.rowH);
	const rows = el.cells
		.map((row, ri) => row.filter((c) => !c.covered).map((cell) => cellEntry(el, cell, ri, dead, tr)))
		.filter((_r, ri) => !dead[ri]);
	if (!rows.length) return; // every cell is covered: nothing to draw, and the library rejects an empty table
	slide.addTable(rows, { x: px2in(el.x), y: px2in(el.y), colW: el.colW.map(px2in), rowH: rowH.map(px2in), autoPage: false, objectName: el.id });
}
