/* Bubble charts of the chart window (C05): scatter charts whose points have a third number, the size. ECharts has no such
 * kind, and JSON cannot hold the function that would turn a size into a circle. So every point carries the diameter that
 * goes with its number, `{ value: [x, y, size], symbolSize: px }`, and they are worked out anew whenever a number or the
 * scale changes: the area follows the number, and the largest number of the whole chart has the diameter the series keep
 * in their own `symbolSize`. A size that is empty, 0 or below 0 has no circle, as in PowerPoint.
 *
 * Diameters written by hand in some other way are left alone until somebody sets the scale. */
import { isScalar, scalarOf } from "./chart-number";
import { dataNumber } from "./option-number";
import { arr, isObj, isRec, type Rec } from "./util";

/** The diameter of the largest bubble when nobody can say how large the chart is. */
const USUAL_PX = 60;
/** ECharts draws the points of a scatter chart this large when the option leaves it open. */
const POINT_PX = 10;
/** Diameters may be rounded to whole pixels and still follow their numbers. */
const ROUNDED_PX = 0.6;

const valuesOf = (d: unknown): unknown[] => arr(scalarOf(d));
const without = (o: Rec, keys: readonly string[]): void => keys.forEach((k) => void Reflect.deleteProperty(o, k));

/** Whether the points of these scatter series have a size: some have a third number (or an empty place for it), and none
 *  has anything else there. */
export function isBubbles(ss: readonly Rec[]): boolean {
	if (!ss.length || !ss.every((s) => s.type === "scatter" && s.encode === undefined && (s.coordinateSystem === undefined || s.coordinateSystem === "cartesian2d"))) return false;
	const all = ss.flatMap((s) => arr(s.data).map(valuesOf));
	return all.some((v) => v.length === 3) && all.every((v) => v.length < 3 || (v.length === 3 && isScalar(v[2])));
}

/** The size of a point that has a bubble; 0 for one that has none. */
function shownSize(d: unknown): number {
	const [x, y, size] = valuesOf(d).map(dataNumber);
	return typeof x === "number" && typeof y === "number" ? Math.max(0, size ?? 0) : 0;
}

/** Whether a point stands somewhere and still has no bubble, because of its size. */
export function isUndrawn(d: unknown): boolean {
	const [x, y] = valuesOf(d).map(dataNumber);
	return typeof x === "number" && typeof y === "number" && shownSize(d) === 0;
}

/** How many points have no bubble because of their size. */
export const countUndrawn = (ss: readonly Rec[]): number => ss.reduce((n, s) => n + arr(s.data).filter(isUndrawn).length, 0);

const largestSize = (ss: readonly Rec[]): number => ss.reduce((top, s) => arr(s.data).reduce<number>((n, d) => Math.max(n, shownSize(d)), top), 0);

/** The diameter of a size on the scale where the size `top` has `px`: the areas are in proportion. */
const diameter = (size: number, top: number, px: number): number => (top > 0 ? px * Math.sqrt(size / top) : 0);

/** The diameter on the canvas; NaN when it is none that a circle can have (a width and a height). */
function pxOf(d: unknown, s: Rec): number {
	const own = isRec(d) ? d : {};
	if ((own.symbol ?? s.symbol) === "none") return 0;
	const px = own.symbolSize ?? s.symbolSize ?? POINT_PX;
	return typeof px === "number" ? px : NaN;
}

/** Whether a visual map decides how large the points are. */
const sizedByMap = (op: Rec): boolean =>
	(Array.isArray(op.visualMap) ? (op.visualMap as unknown[]) : [op.visualMap]).some((m) => isObj(m) && ["inRange", "outOfRange"].some((k) => isObj(m[k]) && m[k].symbolSize !== undefined));

/** The diameter of the largest bubble when all circles on the canvas follow their numbers; null when they do not. */
export function largestPx(op: Rec, ss: readonly Rec[]): number | null {
	if (sizedByMap(op)) return null;
	const top = largestSize(ss);
	const points = ss.flatMap((s) => arr(s.data).map((d) => ({ size: shownSize(d), px: pxOf(d, s), bare: isUndrawn(d) })));
	const kept = ss.map((s) => s.symbolSize).find((n) => typeof n === "number");
	const px = top > 0 ? points.find((p) => p.size === top)?.px : kept;
	if (px === undefined || !(px > 0)) return null;
	return points.every((p) => (p.size > 0 ? Math.abs(p.px - diameter(p.size, top, px)) <= ROUNDED_PX : !p.bare || p.px === 0)) ? px : null;
}

/** Where the circles are, in the numbers of the axes, and their diameters in px. */
export const circlesOf = (ss: readonly Rec[]): { x: number; y: number; px: number }[] =>
	ss.flatMap((s) => arr(s.data).flatMap((d) => {
		const [x, y] = valuesOf(d).map(dataNumber);
		return typeof x === "number" && typeof y === "number" && shownSize(d) > 0 ? [{ x, y, px: pxOf(d, s) }] : [];
	}));

/* The room at the ends of the axes that keeps whole circles in the plot area. An axis nobody has set a range for gets
 * it, as in PowerPoint, through the boundaryGap of ECharts. How much depends on the size of the chart, so
 * chart-bubble-room.ts works it out; here an axis is only marked with `bubbleRoom`, which is also what was given to it
 * last: a boundaryGap that somebody has changed since is theirs. */

const AXES = ["xAxis", "yAxis"] as const;

/** The axes that are marked, and whose boundaryGap is still the one given to them. */
export const roomAxes = (op: Rec): Rec[] =>
	AXES.map((k) => op[k]).filter(isRec).filter((ax) => Array.isArray(ax.bubbleRoom) ? JSON.stringify(ax.bubbleRoom) === JSON.stringify(ax.boundaryGap) : ax.bubbleRoom === true && ax.boundaryGap === undefined);

/** Whether the axis finds its ends by itself. */
export const isFree = (ax: Rec): boolean => ax.type === "value" && [ax.min, ax.max].every((v) => v === undefined || v === null);

/** Marks the axes of a new bubble chart that get the room. */
export function askRoom(op: Rec): void {
	for (const k of AXES) {
		const ax = op[k];
		if (isRec(ax) && isFree(ax) && ax.boundaryGap === undefined) ax.bubbleRoom = true;
	}
}

/** Takes the room and the marks away again. */
export function dropRoom(op: Rec): void {
	for (const ax of roomAxes(op)) without(ax, ["boundaryGap"]);
	for (const k of AXES) if (isRec(op[k])) without(op[k], ["bubbleRoom"]);
}

/** Gives every point the diameter of its size; the largest one gets `px`. A point without a bubble is no symbol at all,
 *  so that its label goes too. */
export function setLargest(ss: readonly Rec[], px: number): void {
	const top = largestSize(ss);
	for (const s of ss) {
		s.symbolSize = px;
		s.data = arr(s.data).map((d) => {
			if (d === null || d === undefined) return d;
			const point: Rec = isRec(d) ? d : { value: d };
			const size = shownSize(d);
			point.symbolSize = Math.round(diameter(size, top, px) * 100) / 100;
			if (!size) point.symbol = "none";
			else if (point.symbol === "none") Reflect.deleteProperty(point, "symbol");
			return point;
		});
	}
}

/** Points without a size become bubbles. Those that had one before (toPoints) get it back; else all are alike, as
 *  PowerPoint does it. `px` is the diameter of the largest bubble unless the chart had one before. */
export function toBubbles(ss: readonly Rec[], px: number = USUAL_PX): void {
	const known = ss.some((s) => arr(s.data).some((d) => isRec(d) && d.bubbleSize !== undefined));
	const before = ss.map((s) => s.bubbleSize).find((n): n is number => typeof n === "number");
	for (const s of ss) {
		const line = s.type === "line" && isRec(s.lineStyle) ? s.lineStyle.color : undefined;
		const style = isRec(s.itemStyle) ? s.itemStyle : {};
		if (line && !style.color) s.itemStyle = { ...style, color: line };
		s.type = "scatter";
		without(s, ["symbol", "showSymbol", "smooth", "bubbleSize"]);
		s.data = arr(s.data).map((d) => {
			if (d === null) return null;
			const { bubbleSize, ...rest }: Rec = isRec(d) ? d : {};
			without(rest, ["symbol", "symbolSize"]);
			const [x = null, y = null] = valuesOf(d);
			return { ...rest, value: [x, y, known ? (bubbleSize ?? null) : 1] };
		});
	}
	// Without a single point nothing would say that this is a bubble chart
	const [first] = ss;
	if (first && !ss.some((s) => arr(s.data).length)) first.data = [[null, null, null]];
	setLargest(ss, before ?? px);
}

/** Bubbles become points of one size. Sizes that say something stay with the points, out of sight, for the way back. */
export function toPoints(op: Rec, ss: readonly Rec[]): void {
	const px = largestPx(op, ss);
	const sizes = ss.flatMap((s) => arr(s.data).map((d) => valuesOf(d)[2] ?? null));
	const keep = sizes.some((n) => n !== null && n !== 1);
	for (const s of ss) {
		s.data = arr(s.data).map((d) => {
			const [x = null, y = null, size = null] = valuesOf(d);
			const rest: Rec = isRec(d) ? { ...d } : {};
			// Circles that did not follow the sizes look the same without them
			if (px !== null) without(rest, ["symbolSize", ...(rest.symbol === "none" ? ["symbol"] : [])]);
			if (keep && size !== null) rest.bubbleSize = size;
			without(rest, ["value"]);
			return d === null ? null : Object.keys(rest).length ? { ...rest, value: [x, y] } : [x, y];
		});
		if (px === null) continue;
		Reflect.deleteProperty(s, "symbolSize");
		if (keep) s.bubbleSize = px;
	}
}
