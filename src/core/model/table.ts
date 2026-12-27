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

/** Whether two lines look the same. Both come from bSide(), so their keys are in one order. */
export const sameLine = (a: BorderLine | null, b: BorderLine | null): boolean => JSON.stringify(bSide(a)) === JSON.stringify(bSide(b));

export function cellSide(el: { border: BorderLine | null }, cell: TableCell, side: Side): BorderLine | null {
	if (cell.border && side in cell.border) return bSide(cell.border[side]);
	return bSide(el.border);
}

/** Where the other half of a shared edge is: the side it is called there and the neighbour's offset. */
const TWIN: Readonly<Record<Side, readonly [Side, number, number]>> = { t: ["b", -1, 0], b: ["t", 1, 0], l: ["r", 0, -1], r: ["l", 0, 1] };

/** A cell as it is drawn: a merged one is all the rows and columns it takes. */
export interface Block extends CellRange {
	cell: TableCell;
}

/** What is drawn at every row and column. A covered cell never draws anything itself. */
export function blocksOf(el: TableShape): Block[][] {
	const out: Block[][] = el.rowH.map(() => []);
	el.cells.forEach((row, r) =>
		row.forEach((cell, c) => {
			if (cell.covered) return;
			const block = { cell, r0: r, c0: c, r1: Math.min(el.rowH.length, r + (cell.rowspan || 1)) - 1, c1: Math.min(el.colW.length, c + (cell.colspan || 1)) - 1 };
			for (const line of out.slice(r, block.r1 + 1)) for (let x = c; x <= block.c1; x++) line[x] = block;
		}),
	);
	return out;
}

/** The cells on the other side of a block's side, one for each column or row `i` along it. */
function beside(grid: readonly Block[][], block: Block, side: Side): { i: number; cell: TableCell | undefined }[] {
	const [, dr, dc] = TWIN[side];
	const [from, to] = dr ? [block.c0, block.c1] : [block.r0, block.r1];
	const r = (dr < 0 ? block.r0 : block.r1) + dr;
	const c = (dc < 0 ? block.c0 : block.c1) + dc;
	return Array.from({ length: to - from + 1 }, (_x, k) => from + k).map((i) => ({ i, cell: (dr ? grid[r]?.[i] : grid[i]?.[c])?.cell }));
}

type Spot = readonly [r: number, c: number, side: Side];

/** Draws `line` (null: no line) on the edges `spots` and on both cells at each. Inside a merged cell there is no edge
 *  (K85). Each side gets its own copy of the line.
 *
 *  A cell has one line per side. Of a merged cell beside the range the edges may be only a part of its side: then it
 *  takes the line only if that is thinner than its own, and the cells along the rest keep the one it had. As the wider
 *  half of an edge shows, that draws the line on the edges asked for and on no others.
 *
 *  Across an edge away from the first row and column of a merged cell, a cell that shows the line already is left as
 *  it is. */
function drawEdges(el: TableShape & { border: BorderLine | null }, spots: readonly Spot[], line: BorderLine | null): void {
	const grid = blocksOf(el);
	const drawn = new Map<Block, Map<Side, { places: Set<number>; always: boolean }>>();
	const mark = (block: Block, side: Side, i: number, always: boolean): void => {
		const sides = drawn.get(block) ?? new Map<Side, { places: Set<number>; always: boolean }>();
		const had = sides.get(side);
		drawn.set(block, sides.set(side, { places: (had?.places ?? new Set()).add(i), always: always || !!had?.always }));
	};
	const put = (cell: TableCell, side: Side, to: BorderLine | null): void => void (cell.border = { ...cell.border, [side]: bSide(to) });
	const pt = (l: BorderLine | null): number => l?.pt ?? 0;
	for (const [r, c, side] of spots) {
		const block = grid[r]?.[c];
		const [twin, dr, dc] = TWIN[side];
		const next = grid[r + dr]?.[c + dc];
		if (!block || block === next) continue;
		mark(block, side, dr ? c : r, true);
		if (next) mark(next, twin, dr ? c : r, !cellAt(el, r, c)?.covered && !cellAt(el, r + dr, c + dc)?.covered);
	}
	for (const [block, sides] of drawn) {
		for (const [side, { places, always }] of sides) {
			const twin = TWIN[side][0];
			const was = cellSide(el, block.cell, side);
			const rest = beside(grid, block, side).filter((x) => !places.has(x.i));
			if (rest.length && pt(line) >= pt(was)) continue;
			for (const { cell } of rest) if (cell && pt(cellSide(el, cell, twin)) < pt(was)) put(cell, twin, was);
			if (always || !sameLine(was, line)) put(block.cell, side, line);
		}
	}
}

export type BorderMode = "all" | "outer" | "inner" | "top" | "bottom" | "left" | "right" | "none";
export const BORDER_MODES: readonly BorderMode[] = ["all", "outer", "inner", "top", "bottom", "left", "right", "none"];

export interface CellRange {
	r0: number;
	c0: number;
	r1: number;
	c1: number;
}

/** The pen the border buttons draw with: a line width, a colour and solid or dashed. */
export interface BorderPen {
	pt: number;
	color: string;
	dash: boolean;
}

export const DEFAULT_PEN: Readonly<BorderPen> = { pt: 0.75, color: "999999", dash: false };

/** The line a pen draws. */
export const penLine = (pen: BorderPen): BorderLine => ({ pt: pen.pt, color: pen.color, ...(pen.dash ? { dash: true as const } : {}) });

/** Draws `line` on the cells of `range` (the whole table when null) the way `mode` says; "none"
 *  clears every line the range owns. With no range, or a range that is the whole table, "all" also
 *  sets the table's own border and "none" removes it, so columns and rows added later match. */
export function applyBorder(el: TableShape & { border: BorderLine | null }, range: CellRange | null, mode: BorderMode, line: BorderLine | null): void {
	const { r0, c0, r1, c1 } = range ?? { r0: 0, c0: 0, r1: el.rowH.length - 1, c1: el.colW.length - 1 };
	const spots: Spot[] = [];
	const put = (r: number, c: number, side: Side): void => void spots.push([r, c, side]);
	const across = (f: (c: number) => void): void => {
		for (let c = c0; c <= c1; c++) f(c);
	};
	const down = (f: (r: number) => void): void => {
		for (let r = r0; r <= r1; r++) f(r);
	};
	const top = (): void => across((c) => put(r0, c, "t"));
	const bottom = (): void => across((c) => put(r1, c, "b"));
	const left = (): void => down((r) => put(r, c0, "l"));
	const right = (): void => down((r) => put(r, c1, "r"));
	const inner = (): void => {
		for (let r = r0; r < r1; r++) across((c) => put(r, c, "b"));
		for (let c = c0; c < c1; c++) down((r) => put(r, c, "r"));
	};
	const outer = (): void => {
		top();
		bottom();
		left();
		right();
	};
	if (mode === "all" || mode === "none") {
		outer();
		inner();
	} else if (mode === "outer") outer();
	else if (mode === "inner") inner();
	else if (mode === "top") top();
	else if (mode === "bottom") bottom();
	else if (mode === "left") left();
	else right();
	drawEdges(el, spots, line);
	const whole = r0 === 0 && c0 === 0 && r1 === el.rowH.length - 1 && c1 === el.colW.length - 1;
	if (whole && mode === "all" && line) el.border = bSide(line);
	if (whole && mode === "none") el.border = null;
}
