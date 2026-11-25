/* Tables as HTML tables with fixed layout. Row heights are minimums: a row whose text does not fit
 * grows, which is also what PowerPoint does. */
import { pt2px } from "../model/constants";
import { cellRuns, cellSide, type Side } from "../model/table";
import type { TableCell, TableElement } from "../model/types";
import { own, str } from "../model/util";
import { el, type RenderContext } from "./context";
import { fillCss } from "./shape";
import { runSpan } from "./text";

const VALIGN: Readonly<Record<string, string>> = { top: "top", middle: "middle", bottom: "bottom" };
const SIDES: readonly (readonly [string, Side])[] = [["top", "t"], ["right", "r"], ["bottom", "b"], ["left", "l"]];
const NO_BORDER = "none";

function cellTd(ctx: RenderContext, t: TableElement, cell: TableCell, r: number, c: number): HTMLTableCellElement {
	const td = el(ctx, "td");
	if (cell.colspan > 1) td.colSpan = cell.colspan;
	if (cell.rowspan > 1) td.rowSpan = cell.rowspan;
	td.dataset.r = String(r);
	td.dataset.c = String(c);
	td.style.background = fillCss(cell.fill);
	td.style.textAlign = cell.align || "left";
	const va = own(VALIGN, cell.valign || "middle");
	if (va) td.style.verticalAlign = va;
	td.style.fontSize = `${pt2px(cell.sizePt || 12)}px`;
	td.style.lineHeight = String(cell.lineSpacing || 1.2);
	td.style.color = `#${cell.color || "1A1A1A"}`;
	if (cell.bold) td.classList.add("isB");
	if (cell.italic) td.classList.add("isI");
	for (const [side, key] of SIDES) {
		const s = cellSide(t, cell, key);
		td.style.setProperty(`border-${side}`, s ? `${Math.max(1, pt2px(s.pt))}px ${s.dash ? "dashed" : "solid"} #${s.color}` : NO_BORDER);
	}
	/* Mixed styles: one span per run only when the cell has runs; otherwise a single text node. Not
	   just for speed: in-place editing treats the DOM as the truth, and a flat cell must stay a text
	   node to keep using the plain-text path. */
	if (Array.isArray(cell.runs) && cell.runs.length) {
		cellRuns(cell).forEach((run, ri) => {
			const sp = runSpan(ctx, run, 12);
			sp.dataset.r = String(ri);
			td.appendChild(sp);
		});
	} else td.textContent = str(cell.text || "");
	return td;
}

export function renderTableInto(ctx: RenderContext, box: HTMLElement, t: TableElement): void {
	box.replaceChildren();
	const tbl = el(ctx, "table");
	const cg = el(ctx, "colgroup");
	for (const w of t.colW) {
		const col = el(ctx, "col");
		col.style.width = `${w}px`;
		cg.appendChild(col);
	}
	tbl.appendChild(cg);
	tbl.style.width = `${t.colW.reduce((a, b) => a + b, 0)}px`; // table-layout: fixed needs an explicit width
	const tb = el(ctx, "tbody");
	t.cells.forEach((row, r) => {
		const tr = el(ctx, "tr");
		const rh = t.rowH[r];
		if (rh !== undefined) tr.style.height = `${rh}px`;
		row.forEach((cell, c) => {
			if (!cell.covered) tr.appendChild(cellTd(ctx, t, cell, r, c));
		});
		tb.appendChild(tr);
	});
	tbl.appendChild(tb);
	box.appendChild(tbl);
}
