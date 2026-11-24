/* Table data: cell defaults, mixed-style cell runs, merging and per-side borders. */
import { mdToRuns } from "./markdown";
import { normRunOpts } from "./normalize-run";
import { RUN_OPT_KEYS } from "./text";
import type { BorderLine, MarkdownOptions, Run, TableCell } from "./types";
import { isObj, str, type Rec } from "./util";

export function defCell(): TableCell {
	return {
		text: "", bold: false, italic: false, color: "1A1A1A", sizePt: 12, fill: null,
		align: "left", valign: "middle", colspan: 1, rowspan: 1, covered: false,
	};
}

/* ---- cell runs ----
   `cell.text` is always the cell's full plain text. `cell.runs` is optional; when present it is
   what drawing and export use, and `text` is kept equal to the runs joined, so older readers,
   search and AI that only want the content can read `text`.

   A key on a run overrides the cell; a missing key falls back to the cell. normCell() deletes run
   keys equal to the cell's, otherwise big tables would carry a full style per cell, and the whole
   JSON is meant to be pasted into AI prompts where size is a direct cost.

   Line breaks stay as "\n" inside run text, as in the flat form; export splits paragraphs there and
   the canvas uses white-space: pre-wrap. */
export const CELL_STYLE_KEYS = ["bold", "italic", "color", "sizePt"] as const;
const isStyleKey = (k: string): boolean => (CELL_STYLE_KEYS as readonly string[]).includes(k) || (RUN_OPT_KEYS as readonly string[]).includes(k);

const cellRunKey = (r: Rec): string => JSON.stringify([...CELL_STYLE_KEYS, ...RUN_OPT_KEYS].map((k) => r[k] ?? null));

function cellBase(cell: Rec): Rec {
	return { bold: !!cell.bold, italic: !!cell.italic, color: cell.color || "1A1A1A", sizePt: cell.sizePt || 12 };
}

/** The cell's runs with inheritance resolved. Drawing and export read this one function. */
export function cellRuns(cell: object): Run[] {
	const c = cell as Rec;
	const base = cellBase(c);
	if (!Array.isArray(c.runs) || !c.runs.length) return [{ ...base, text: str(c.text || "") }];
	return (c.runs as unknown[]).map((raw) => {
		const r = isObj(raw) ? raw : {};
		const o: Rec = { ...base, text: str(r.text || "") };
		// != null on purpose: bold:false is a valid override.
		for (const k of CELL_STYLE_KEYS) if (r[k] !== null && r[k] !== undefined) o[k] = r[k];
		for (const k of RUN_OPT_KEYS) if (r[k] !== null && r[k] !== undefined) o[k] = r[k];
		return o as unknown as Run;
	});
}

function slimRun(r0: Rec, base: Rec, t: string): Rec {
	const r: Rec = { ...r0, text: t };
	normRunOpts(r);
	for (const k of CELL_STYLE_KEYS) if (r[k] === null || r[k] === undefined || r[k] === base[k]) delete r[k];
	for (const k of Object.keys(r)) if (k !== "text" && !isStyleKey(k)) delete r[k];
	return r;
}

/** Normalizes one cell in place: expands `md`, drops empty runs, slims and merges runs, syncs
 *  `text`, and falls back to the flat form when the runs add nothing. */
export function normCell(cell: Rec, md: MarkdownOptions): void {
	cell.text = str(cell.text || "");
	if (typeof cell.md === "string") {
		cell.runs = mdToRuns(cell.md, cellRuns({ ...cell, runs: null })[0], md);
		delete cell.md;
	}
	if (!Array.isArray(cell.runs) || !cell.runs.length) {
		delete cell.runs;
		return;
	}
	const base = cellBase(cell);
	const out: Rec[] = [];
	for (const raw of cell.runs as unknown[]) {
		const r0 = isObj(raw) ? raw : {};
		const t = str(r0.text || "");
		if (!t) continue; // an all-empty cell falls back to the flat form below
		const r = slimRun(r0, base, t);
		const last = out[out.length - 1];
		if (last && cellRunKey(last) === cellRunKey(r)) last.text = str(last.text) + t;
		else out.push(r);
	}
	if (!out.length) {
		delete cell.runs;
		cell.text = "";
		return;
	}
	cell.text = out.map((r) => str(r.text)).join("");
	const only = out[0];
	if (out.length === 1 && only && cellRunKey(only) === cellRunKey({})) delete cell.runs;
	else cell.runs = out;
}

export interface TableShape {
	colW: number[];
	rowH: number[];
	cells: TableCell[][];
}

function cellAt(el: TableShape, r: number, c: number): TableCell | undefined {
	const row = el.cells[r];
	return row ? row[c] : undefined;
}

/* Merge with (r, c) as the top-left anchor spanning cs columns and rs rows. Cells in the range are
   marked covered. The anchor's old span and any merge inside the range are cleared first (an
   overlapped old merge goes back to 1x1). */
export function tableMerge(el: TableShape, r: number, c: number, cs: number, rs: number): void {
	const clearSpan = (i: number, j: number): void => {
		const cc = cellAt(el, i, j);
		if (!cc) return;
		for (let y = i; y < Math.min(el.rowH.length, i + (cc.rowspan || 1)); y++)
			for (let x = j; x < Math.min(el.colW.length, j + (cc.colspan || 1)); x++) {
				const t = cellAt(el, y, x);
				if (t) t.covered = false;
			}
		cc.colspan = 1;
		cc.rowspan = 1;
	};
	cs = Math.max(1, Math.min(cs, el.colW.length - c));
	rs = Math.max(1, Math.min(rs, el.rowH.length - r));
	clearSpan(r, c);
	for (let i = r; i < r + rs; i++)
		for (let j = c; j < c + cs; j++) {
			const cc = cellAt(el, i, j);
			if (!cc) continue;
			if (!cc.covered && (cc.colspan > 1 || cc.rowspan > 1)) clearSpan(i, j);
			cc.covered = !(i === r && j === c);
		}
	const anchor = cellAt(el, r, c);
	if (anchor) {
		anchor.colspan = cs;
		anchor.rowspan = rs;
		anchor.covered = false;
	}
}

/* ---- per-side borders ----
   cell.border = {t, r, b, l}; each side is a line, null (explicitly none), or missing (use the
   table's el.border). Neighbouring cells share an edge, so setting one half always writes the
   other half too, keeping the collapsed-border preview equal to PowerPoint's per-cell lines. */
export type Side = "t" | "r" | "b" | "l";

/** Keeps `dash` only when true, so the JSON stays small. */
export const bSide = (v: BorderLine | null | undefined): BorderLine | null => (v ? { pt: v.pt, color: v.color, ...(v.dash ? { dash: true as const } : {}) } : null);

export function cellSide(el: { border: BorderLine | null }, cell: TableCell, side: Side): BorderLine | null {
	if (cell.border && side in cell.border) return bSide(cell.border[side]);
	return bSide(el.border);
}
