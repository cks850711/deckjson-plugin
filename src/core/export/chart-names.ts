/* The names of the axes of a native chart, and the room the axis labels need: the parts of the layout (chart-layout.ts)
 * that depend on which way the axes run and at which side they are. */
import { degrees } from "../model/option-number";
import { isObj, text, type Rec } from "../model/util";
import type { LayoutInput } from "./chart-layout";
import { clamp, INSET_X, INSET_Y, LINE, linesOf, meetsAcross, middle, MOST, px, widthOf, type Free } from "./chart-text-room";
import type { AxisStand } from "./chart-turned";

const rec = (v: unknown): Rec => (isObj(v) ? v : {});

/** Between an axis and its labels: the tick marks and the distance after them. */
const LABEL_GAP = 8;

/** Where an axis is: at the top or right, and its line from 0 at the bottom or left to 1 (see AxisStand). */
export type AxisSide = Pick<AxisStand, "far" | "line">;
export const NEAR: AxisSide = { far: false, line: 0 };

export interface AxisName {
	/** 0 for the category (or x) axis, 1 for the value axis. */
	readonly index: 0 | 1;
	readonly upright: boolean;
	readonly at: "low" | "middle" | "high";
	readonly side: AxisSide;
	readonly turn: number;
	readonly w: number;
	readonly h: number;
}

/** The name of an axis as the canvas has it; `upright` is an axis that runs up. */
export function axisName(f: Free, ax: Rec, index: 0 | 1, upright: boolean, side: AxisSide, size: number): AxisName | null {
	const name = text(ax.name);
	if (!name) return null;
	const loc = ax.nameLocation;
	const at = middle(loc) ? "middle" : (loc === "start") === !!ax.inverse ? "high" : "low";
	const set = degrees(ax.nameRotate);
	// Degrees run the other way in the file. A name in the middle runs along its axis, one at an end does not
	const turn = -(set ?? (at === "middle" && upright ? 90 : 0)) || 0;
	const a = (Math.abs(turn) * Math.PI) / 180;
	const [sin, cos] = [Math.abs(Math.sin(a)), Math.abs(Math.cos(a))];
	const w = widthOf(name, size) + 2 * INSET_X;
	const h = linesOf(name) * size * LINE + 2 * INSET_Y;
	// Across the plot area a name takes room from it; along it only the chart is the limit
	const sides = upright === (at === "middle");
	const mostW = f.W * (sides ? (upright ? MOST.name : MOST.nameWide) : 1);
	return { index, upright, at, side, turn, w: Math.min(mostW, w * cos + h * sin), h: Math.min(sides ? f.H : f.H * MOST.name, w * sin + h * cos) };
}

/** Room the labels of the axes need outside the inner plot area. */
export interface LabelRoom {
	readonly l: number;
	readonly r: number;
	readonly t: number;
	readonly b: number;
}

/** `x` and `y` are the sides of the axis that lies down and of the one that stands. */
export function labelRoom(input: LayoutInput, xAx: Rec, yAx: Rec, flat: boolean, x: AxisSide, y: AxisSide): LabelRoom {
	const { opts, data } = input;
	const shown = (ax: Rec): boolean => rec(ax.axisLabel).show !== false;
	const numbers = data.flatMap((d) => d.values).filter((v): v is number => typeof v === "number" && isFinite(v));
	const cats = (data[0]?.labels ?? []).map(text);
	const numeric = numbers.length ? [text(Math.round(Math.max(...numbers.map(Math.abs))))] : ["0"];
	const catSize = px(opts.catAxisLabelFontSize);
	const valSize = px(opts.valAxisLabelFontSize);
	const [below, belowSize, beside, besideSize] = flat ? [numeric, valSize, cats, catSize] : [cats, catSize, numeric, valSize];
	const wide = (list: string[], size: number): number => Math.max(0, ...list.map((s) => widthOf(s, size)));
	const turn = flat ? 0 : (Math.abs(Number(opts.catAxisLabelRotate) || 0) * Math.PI) / 180;
	const row = shown(xAx) ? wide(below, belowSize) * Math.sin(turn) + belowSize * LINE * Math.cos(turn) + LABEL_GAP : LABEL_GAP / 2;
	const half = shown(yAx) && !flat ? (besideSize * LINE) / 2 : 0;
	const column = shown(yAx) ? wide(beside, besideSize) + LABEL_GAP : LABEL_GAP / 2;
	return { l: y.far ? 0 : column, r: y.far ? column : 0, t: x.far ? row : half, b: x.far ? half : row };
}

/** Whether a name stands left (or below) of the plot area: one along its axis on the side of that, one at an end there. */
const atStart = (n: AxisName): boolean => (n.at === "middle" ? !n.side.far : n.at === "low");

/** Names that stand beside, above or below the plot area take that room; the places along it are filled in later. The
 *  plot area runs from `left` over `width`, and `wantTop` is where it would like to start. */
export function takeNames(f: Free, names: readonly AxisName[], left: number, width: number, wantTop: number): Map<AxisName, { x: number; y: number }> {
	const at = new Map<AxisName, { x: number; y: number }>();
	const over = (n: AxisName): number => clamp(left + n.side.line * width - n.w / 2, f.l, f.r - n.w);
	// First what is left and right: how far a name over an axis may go depends on it
	for (const n of names) {
		if (n.upright !== (n.at === "middle")) continue;
		if (atStart(n)) {
			at.set(n, { x: f.l, y: 0 });
			f.l += n.w;
		} else {
			f.r -= n.w;
			at.set(n, { x: f.r, y: 0 });
		}
	}
	for (const n of names) {
		if (at.has(n)) continue;
		if (atStart(n)) {
			f.b -= n.h;
			at.set(n, { x: n.upright ? over(n) : 0, y: f.b });
		} else {
			// One along its axis has the whole width: it goes below all that is at the top
			const x = n.upright ? over(n) : 0;
			const under = f.top.filter((k) => !n.upright || meetsAcross(k, x, n.w)).map((k) => k.y + k.h);
			f.t = Math.max(f.t, wantTop, n.h + Math.max(0, ...under));
			at.set(n, { x, y: f.t - n.h });
			f.top.push({ x, y: f.t - n.h, w: n.upright ? n.w : f.W, h: n.h });
		}
	}
	return at;
}
