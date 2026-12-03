/* Laying out a table copied from a spreadsheet, a document or a web page, to find its column widths and
 * row heights (K23). The browser does the layout: a safe copy of the html (paste-html.ts) is put in a
 * box that is on the page but out of sight, and the widths, heights and styles are read back. Nothing
 * has to be guessed from character counts, and the private markup of each source program is settled
 * by the layout engine instead of by a reader written for each one.
 *
 * The box is a shadow root. The copied page's own style sheets (a spreadsheet writes its colours and
 * bold into class rules) apply inside it and nowhere else, so pasted CSS cannot restyle the editor, and
 * the editor's CSS cannot reach the pasted table. The box is removed when the measuring is done,
 * whatever happens. */
import { PASTE_TABLE_MAX_CHARS, gridOf, type MeasuredTable, type PastedCell, type PastedPicture } from "../model/paste-table";
import { cellFromTd } from "./paste-cell";
import { sanitizeHtml, type SanitizeLimits } from "./paste-html";

export type PasteMeasure = { kind: "none" } | { kind: "refused" } | { kind: "table"; table: MeasuredTable; skipped: number };

export interface MeasureLimits extends SanitizeLimits {
	chars?: number;
}

type Win = Window & typeof globalThis;

/* How the reference measures, so that the numbers come out the same: the text is 10.5 pt (14 px) with
   a line 1.2 times as high, a cell has 3 px of padding at its sides and none above and below, every
   element takes the box's text size and has no margin (a document's paragraphs carry a margin of a full
   line, which the table does not have), and a picture is a centred block with 2 px above and below. */
const MEASURE_CSS = [
	"*{box-sizing:border-box}",
	"#pasteMeasure table{border-collapse:collapse}",
	"#pasteMeasure td,#pasteMeasure th{padding:0 3px;line-height:1.2}",
	"#pasteMeasure img{display:block!important;margin:2px auto!important}",
	"#pasteMeasure *{font-size:inherit!important;line-height:1.2!important;margin:0!important}",
].join("");
const BOX_STYLE = 'color:#000;font:14px/1.2 "Roboto","Noto Sans TC",sans-serif;font-weight:400;font-style:normal;text-align:left;text-decoration:none;background:transparent';
const holderStyle = (width: number): string => `all:initial;display:block;position:fixed;left:-99999px;top:0;width:${String(width)}px;visibility:hidden;pointer-events:none`;
/** How long to wait for pictures to load. An unfinished picture measures as nothing, which would shrink a column. */
const PICTURE_WAIT_MS = 3000;

const ABSOLUTE = /^\s*[\d.]+(px)?\s*$/i;
const widthsOf = (e: HTMLElement): string[] => [e.style.width, e.getAttribute("width") ?? ""];
const hasAbsoluteWidth = (e: HTMLElement): boolean => widthsOf(e).some((v) => ABSOLUTE.test(v));

function waitPictures(win: Win, box: Element): Promise<void> {
	const pending = Array.from(box.querySelectorAll("img")).filter((im) => !im.complete);
	if (!pending.length) return Promise.resolve();
	return Promise.all(
		pending.map(
			(im) =>
				new Promise<void>((resolve) => {
					const done = (): void => resolve();
					im.addEventListener("load", done, { once: true });
					im.addEventListener("error", done, { once: true });
					win.setTimeout(done, PICTURE_WAIT_MS);
				}),
		),
	).then(() => undefined);
}

function makeBox(doc: Document, stageW: number, styles: readonly string[]): { holder: HTMLElement; box: HTMLElement } {
	const holder = doc.createElement("div");
	holder.dataset.role = "paste-measure";
	holder.setAttribute("style", holderStyle(stageW));
	const shadow = holder.attachShadow({ mode: "open" });
	for (const css of [MEASURE_CSS, ...styles]) {
		const s = doc.createElement("style");
		s.textContent = css;
		shadow.appendChild(s);
	}
	const box = doc.createElement("div");
	box.id = "pasteMeasure";
	box.setAttribute("style", BOX_STYLE);
	shadow.appendChild(box);
	return { holder, box };
}

interface Item {
	r: number;
	c: number;
	cs: number;
	rs: number;
	td: HTMLTableCellElement;
}

/** The first table's cells with the row and column each one lands in. */
function itemsOf(table: Element): { items: Item[]; rows: number; cols: number } {
	const trs = Array.from(table.querySelectorAll("tr")).filter((tr) => tr.querySelector("td,th"));
	const cellsOfRow = trs.map((tr) => Array.from(tr.children).filter((n): n is HTMLTableCellElement => /^(TD|TH)$/.test(n.tagName)));
	const spans = cellsOfRow.map((row) => row.map((td) => ({ cs: Math.max(1, td.colSpan || 1), rs: Math.max(1, td.rowSpan || 1) })));
	const grid = gridOf(spans);
	const items: Item[] = [];
	grid.at.forEach((row, r) =>
		row.forEach((pos, i) => {
			const td = cellsOfRow[r]?.[i];
			const s = spans[r]?.[i];
			if (td && s && pos.c < grid.cols) items.push({ r: pos.r, c: pos.c, cs: s.cs, rs: s.rs, td });
		}),
	);
	return { items, rows: grid.rows, cols: grid.cols };
}

/** A width in percent means a share of the box, which grows when the box is widened for a source that gave
 *  pixel widths; with pixel widths to go by, the percent ones are only in the way. */
function dropPercentWidths(table: Element, items: readonly Item[]): void {
	const cols = Array.from(table.querySelectorAll("col"));
	for (const e of [table, ...cols, ...items.map((i) => i.td)] as HTMLElement[]) {
		if (widthsOf(e).some((v) => v.includes("%"))) {
			e.style.removeProperty("width");
			e.removeAttribute("width");
		}
	}
}

function readPictures(it: Item, cols: number, rows: number): { pictures: PastedPicture[]; lost: number } {
	const pictures: PastedPicture[] = [];
	let lost = 0;
	const tdW = it.td.offsetWidth;
	for (const im of Array.from(it.td.querySelectorAll("img"))) {
		const w = im.offsetWidth;
		const h = im.offsetHeight;
		if (w < 1 || h < 1) {
			lost++;
			continue;
		}
		/* Positions are differences of boxes on the page; a transformed ancestor scales them, so they are put back to layout pixels. */
		const scale = tdW > 0 ? it.td.getBoundingClientRect().width / tdW : 1;
		const dy = Math.round((im.getBoundingClientRect().top - it.td.getBoundingClientRect().top) / (scale || 1));
		pictures.push({
			r: it.r, c: it.c, cs: Math.min(it.cs, cols - it.c), rs: Math.min(it.rs, rows - it.r),
			src: im.getAttribute("src") ?? "", w, h, dy, natW: im.naturalWidth || w, natH: im.naturalHeight || h,
		});
	}
	return { pictures, lost };
}

/** The widest cell per column and the tallest per row. Only cells that span nothing say how wide a column or
 *  how high a row is: a merged cell is as wide as everything it spans. */
function measure(items: readonly Item[], rows: number, cols: number): { colW: number[]; rowH: number[] } {
	const colW = new Array<number>(cols).fill(0);
	const rowH = new Array<number>(rows).fill(0);
	for (const it of items) {
		if (it.cs === 1) colW[it.c] = Math.max(colW[it.c] ?? 0, it.td.offsetWidth);
		if (it.rs === 1) rowH[it.r] = Math.max(rowH[it.r] ?? 0, it.td.offsetHeight);
	}
	return { colW, rowH };
}

/** Lays out the first table in `html` and reports what was measured. `host` is any element of the
 *  editor: the box is put there, so it has the editor's document and window. Refused when the html is
 *  longer than `limits.chars` (default 16 million) or has more elements than `limits.elements`. Nothing
 *  is fetched and nothing in the html runs. */
export async function measurePastedTable(host: HTMLElement, html: string, stage: { w: number; h: number }, limits: MeasureLimits = {}): Promise<PasteMeasure> {
	if (html.length > (limits.chars ?? PASTE_TABLE_MAX_CHARS)) return { kind: "refused" };
	const doc = host.ownerDocument;
	const win = doc.defaultView;
	if (!win) return { kind: "none" };
	const safe = sanitizeHtml(win, html, limits);
	if (!safe) return { kind: "refused" };
	const { holder, box } = makeBox(doc, stage.w, safe.styles);
	host.appendChild(holder);
	try {
		box.append(safe.fragment);
		const table = box.querySelector("table");
		if (!table) return { kind: "none" };
		const { items, rows, cols } = itemsOf(table);
		if (!rows || !cols) return { kind: "none" };
		const absolute = items.some((i) => hasAbsoluteWidth(i.td)) || Array.from(table.querySelectorAll("col")).some((c) => hasAbsoluteWidth(c));
		if (absolute) {
			dropPercentWidths(table, items);
			holder.setAttribute("style", holderStyle(99999));
		}
		await waitPictures(win, box);
		const { colW, rowH } = measure(items, rows, cols);
		const cells: PastedCell[] = [];
		const pictures: PastedPicture[] = [];
		let skipped = safe.skipped;
		for (const it of items) {
			cells.push({ r: it.r, c: it.c, cs: it.cs, rs: it.rs, cell: cellFromTd(win, it.td) });
			const p = readPictures(it, cols, rows);
			pictures.push(...p.pictures);
			skipped += p.lost;
		}
		return { kind: "table", table: { rows, cols, colW, rowH, cells, pictures, absoluteWidth: absolute }, skipped };
	} finally {
		holder.remove();
	}
}
