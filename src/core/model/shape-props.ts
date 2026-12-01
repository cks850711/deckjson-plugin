/* What the shape panel does to the deck (K18): gradient fills, the sliders behind the yellow dots, and
 * the arrows of a line. Plain functions; the panel's controls only call them. The rules follow the
 * reference implementation's panel, except the arrow choice, which the reference has no control for. */
import { GRAD_MAX } from "./constants";
import { adjBounds } from "./adjust";
import { LINE_KINDS, adjCount } from "./shapes";
import type { Gradient } from "./types";
import type { NumSpec } from "./text-props";

/** The limits of the numeric fields of the shape panel. */
export const SHAPE_FIELDS = {
	lineWidth: { min: 0.25, max: 100, step: 0.25 },
	gradAngle: { min: 0, max: 359, step: 15 },
	stopPos: { min: 0, max: 100, step: 5 },
} as const satisfies Record<string, NumSpec>;

/** The colour a gradient starts from when the shape has no fill. */
const GRAD_START = "4D9DE0";

/** The gradient the switch gives a shape: from its fill to white, linear, 90 degrees. */
export function newGradient(fill: string | null | undefined): Gradient {
	return { type: "linear", angle: 90, stops: [{ pos: 0, color: fill || GRAD_START }, { pos: 100, color: "FFFFFF" }] };
}

/** A gradient angle made whole and brought into 0..359. */
export const gradAngle = (v: number): number => ((Math.round(v) % 360) + 360) % 360;

/** The position of a stop: a whole number in 0..100, and not a number counts as 0. */
export const stopPos = (v: number): number => Math.max(0, Math.min(100, Math.round(v) || 0));

/** Gives stop `i` a new position and puts the stops in order (equal positions keep their order). */
export function moveStop(g: Gradient, i: number, v: number): void {
	const stop = g.stops[i];
	if (!stop) return;
	stop.pos = stopPos(v);
	g.stops.sort((a, b) => a.pos - b.pos);
}

/** Adds a stop in the middle of the widest gap (the first one when gaps are equal), with the colour
 *  of the stop after the gap; false at the limit. */
export function addStop(g: Gradient): boolean {
	if (g.stops.length >= GRAD_MAX) return false;
	let at = 0;
	let widest = -1;
	for (let i = 0; i < g.stops.length - 1; i++) {
		const w = (g.stops[i + 1]?.pos ?? 0) - (g.stops[i]?.pos ?? 0);
		if (w > widest) {
			widest = w;
			at = i;
		}
	}
	const before = g.stops[at];
	const after = g.stops[at + 1];
	if (!before || !after) return false;
	g.stops.splice(at + 1, 0, { pos: Math.round((before.pos + after.pos) / 2), color: after.color });
	return true;
}

/** Takes stop `i` out; false when only two are left (or there is no such stop). */
export function removeStop(g: Gradient, i: number): boolean {
	if (g.stops.length <= 2 || i < 0 || i >= g.stops.length) return false;
	g.stops.splice(i, 1);
	return true;
}

/** One slider of the geometry rows: `mi` is the adjust value it sets, `index` its place among the sliders. */
export interface AdjSlider {
	index: number;
	mi: number;
	lo: number;
	hi: number;
	step: number;
}

/** The sliders of a shape: one for each adjust value a yellow dot refers to (a value no dot uses is
 *  a filler of the preset and gets none). Range as the dot can reach, step a 400th of it. */
export function adjSliders(el: { shape?: unknown; w?: unknown; h?: unknown }): AdjSlider[] {
	if (!adjCount(el.shape)) return [];
	const out: AdjSlider[] = [];
	adjBounds(el.shape, Number(el.w), Number(el.h) || 1).forEach((b, mi) => {
		if (b.fixed) return;
		out.push({ index: out.length, mi, lo: Math.round(b.lo), hi: Math.round(b.hi), step: Math.max(1, Math.round((b.hi - b.lo) / 400)) });
	});
	return out;
}

/** Where a line has arrowheads: none, at the start (where it was begun), at the end, or both. */
export type ArrowChoice = "none" | "begin" | "end" | "both";

export const ARROW_CHOICES: readonly ArrowChoice[] = ["none", "begin", "end", "both"];

type Line = { shape?: unknown; arrowBegin?: unknown };

const kindOf = (el: Line): { pptx: string; begin?: 1; end?: 1 } | undefined => (typeof el.shape === "string" ? LINE_KINDS[el.shape] : undefined);

/** The choice a line shows now. */
export function arrowChoice(el: Line): ArrowChoice {
	const kind = kindOf(el);
	const begin = !!kind?.begin || el.arrowBegin === true;
	const end = !!kind?.end;
	return begin && end ? "both" : begin ? "begin" : end ? "end" : "none";
}

/* A line kind says what its ends look like (the library's kinds: line, arrow, double arrow, and the
   same three as an elbow), so end-only and both-ends are written as the kind a reference deck also
   knows. There is no kind for a head at the start only; that is the plain kind plus `arrowBegin`. */
const KIND_BY_ARROW: Readonly<Record<string, Readonly<Record<"none" | "end" | "both", string>>>> = {
	line: { none: "line", end: "arrow", both: "doubleArrow" },
	bentConnector3: { none: "elbow", end: "elbowArrow", both: "elbowDoubleArrow" },
};

/** Gives the line the choice: the kind of line changes, the elbow stays an elbow. */
export function setArrowChoice(el: { shape?: unknown; arrowBegin?: unknown }, choice: ArrowChoice): void {
	const kinds = KIND_BY_ARROW[kindOf(el)?.pptx ?? "line"] ?? KIND_BY_ARROW.line;
	if (!kinds) return;
	delete el.arrowBegin;
	if (choice === "begin") {
		el.shape = kinds.none;
		el.arrowBegin = true;
	} else el.shape = kinds[choice];
}
