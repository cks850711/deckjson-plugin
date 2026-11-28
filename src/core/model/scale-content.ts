/* What changes inside an element when its box is scaled: font sizes of text and table cells, and
 * the free-drawing layer (`graphic`) of a chart option. Each function returns new objects and
 * leaves its input alone: the scaled values are always computed from the snapshot taken when the
 * drag began, so a long drag does not pile up rounding errors, and the snapshot (which may end up
 * in an undo step) is never shared with the live element. */
import { cloneJson, isRec } from "./util";

const MIN_PT = 4;

export const round1 = (v: number): number => Math.round(v * 10) / 10;

/** A font size times `f`, rounded to 0.1 and never below 4 pt; a missing size stays missing. */
function scalePt(v: unknown, f: number): unknown {
	return typeof v === "number" && v ? Math.max(MIN_PT, round1(v * f)) : v;
}

function scaleRun(r: unknown, f: number): unknown {
	if (!isRec(r)) return r;
	return "sizePt" in r ? { ...r, sizePt: scalePt(r.sizePt, f) } : { ...r };
}

/** Paragraphs with every run's font size scaled (runs without one inherit and stay as they are). */
export function scaleParas(paras: unknown, f: number): unknown {
	if (!Array.isArray(paras)) return paras;
	return paras.map((p: unknown) => (isRec(p) && Array.isArray(p.runs) ? { ...p, runs: p.runs.map((r: unknown) => scaleRun(r, f)) } : p));
}

/* A table cell's size is set on two levels, the cell and the runs inside it, and a run that sets
   its own size ignores the cell's. Both levels take the same factor or the run stays at its old
   size while everything around it shrinks. */
function scaleCell(c: unknown, f: number): unknown {
	if (!isRec(c)) return c;
	const o: Record<string, unknown> = { ...c };
	if ("sizePt" in c) o.sizePt = scalePt(c.sizePt, f);
	if (Array.isArray(c.runs)) o.runs = c.runs.map((r: unknown) => scaleRun(r, f));
	return o;
}

export function scaleCells(cells: unknown, f: number): unknown {
	if (!Array.isArray(cells)) return cells;
	return cells.map((row: unknown) => (Array.isArray(row) ? row.map((c: unknown) => scaleCell(c, f)) : row));
}

const GFX_X = new Set(["x", "x1", "x2", "cx", "cpx1", "cpx2", "width", "left", "right"]);
const GFX_Y = new Set(["y", "y1", "y2", "cy", "cpy1", "cpy2", "height", "top", "bottom"]);
/* Radii, line widths and font sizes have no two axes; an uneven stretch takes the smaller factor. */
const GFX_ISO = new Set(["r", "r0", "lineWidth", "fontSize", "borderWidth"]);

function scaleGraphicNode(node: unknown, sx: number, sy: number): void {
	if (Array.isArray(node)) {
		for (const c of node) scaleGraphicNode(c, sx, sy);
		return;
	}
	if (!isRec(node)) return;
	const iso = Math.min(sx, sy);
	for (const k of Object.keys(node)) {
		const v = node[k];
		if (k === "points" && Array.isArray(v)) {
			for (const p of v) {
				if (Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1])) {
					p[0] = Number(p[0]) * sx;
					p[1] = Number(p[1]) * sy;
				}
			}
		} else if (typeof v === "number" && Number.isFinite(v)) {
			// String positions such as left: "center" are not numbers and stay.
			if (GFX_X.has(k)) node[k] = v * sx;
			else if (GFX_Y.has(k)) node[k] = v * sy;
			else if (GFX_ISO.has(k)) node[k] = v * iso;
		} else if (isRec(v) || Array.isArray(v)) {
			scaleGraphicNode(v, sx, sy);
		}
	}
}

/** The chart option with its `graphic` layer scaled by (sx, sy), or undefined when the option has
 *  none or the factors are not usable. `graphic` is in pixels of the chart's box (everything else in
 *  an option is a percentage), so it does not follow a resize by itself. */
export function scaleChartOption(option: unknown, sx: number, sy: number): unknown {
	if (!isRec(option) || !option.graphic || !(sx > 0) || !(sy > 0) || !Number.isFinite(sx) || !Number.isFinite(sy)) return undefined;
	const graphic = cloneJson(option.graphic);
	scaleGraphicNode(graphic, sx, sy);
	return { ...option, graphic };
}
