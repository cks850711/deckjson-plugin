/* What a chart has to be told before its kind changes: which category each number belongs to, which axis a series is
 * drawn on, and which numbers of a point the other kinds have a place for. ECharts takes the data of a chart with
 * categories as plain numbers in their order or as pairs of a category and a number, in any order and with gaps; the
 * other kinds are made from numbers in their order. */
import { isScalar, scalarOf } from "./chart-number";
import { arr, isRec, text, type Rec } from "./util";

type AxisKey = "xAxis" | "yAxis";

const pairIn = (d: unknown): unknown[] | null => (Array.isArray(scalarOf(d)) ? (scalarOf(d) as unknown[]) : null);
const withValue = (d: unknown, value: unknown): unknown => (isRec(d) ? { ...d, value } : value);

/** The axes under a key, which may hold one or a list. */
export const axesOf = (v: unknown): Rec[] => (Array.isArray(v) ? (v as unknown[]) : [v]).filter(isRec);

/** The names on a category axis. */
export const labelsOf = (axis: unknown): string[] => (isRec(axis) ? arr(axis.data) : []).map((v) => text(scalarOf(v)));

/** The data of a series with one place for each category, and how many points found none: a second one in the same
 *  category, and those in a category the axis does not have. Data that is in the order of the categories is left alone.
 *  As in ECharts a number stands for the place of a category, and of two with the same name the last one is meant. */
export function placed(s: Rec, labels: readonly string[], catKey: AxisKey): { data: unknown[]; left: number } {
	const data = arr(s.data);
	if (!data.some(pairIn)) return { data, left: 0 };
	const places = new Map(labels.map((name, i) => [name, i]));
	const [cat, val] = catKey === "xAxis" ? [0, 1] : [1, 0];
	const out: unknown[] = labels.map(() => null);
	const taken = new Set<number>();
	let left = 0;
	data.forEach((d, i) => {
		const pair = pairIn(d);
		if (!pair && (scalarOf(d) ?? null) === null) return;
		const name = pair ? pair[cat] : i;
		const at = typeof name === "number" ? name : (places.get(text(name)) ?? -1);
		if (!(at in out) || taken.has(at)) {
			left++;
			return;
		}
		taken.add(at);
		out[at] = pair ? withValue(d, pair[val] ?? null) : d;
	});
	return { data: out, left };
}

/** Puts the numbers of all series in the order of the categories. */
export function placeAll(op: Rec, ss: readonly Rec[], catKey: AxisKey): void {
	const labels = labelsOf(op[catKey]);
	for (const s of ss) if (Array.isArray(s.data)) s.data = placed(s, labels, catKey).data;
}

/* ---- the axes ---- */

const REFS = [["xAxisIndex", "yAxisIndex"], ["xAxisId", "yAxisId"]] as const;
/** The keys with which a series says on which axes it is drawn. */
export const AXIS_REFS: readonly string[] = REFS.flat();

/** The series no longer says which X axis, Y axis or both it is drawn on. ECharts draws nothing at all when one series
 *  names an axis that is not there. */
export function dropAxisRefs(s: Rec, which: AxisKey | "both"): void {
	for (const [x, y] of REFS) {
		if (which !== "yAxis") Reflect.deleteProperty(s, x);
		if (which !== "xAxis") Reflect.deleteProperty(s, y);
	}
}

/** The X and the Y axes of the chart change places: so do the axes the series name and the numbers of each pair. */
export function flipSeries(s: Rec, pairs: boolean): void {
	for (const [x, y] of REFS) {
		const [a, b] = [s[x], s[y]];
		for (const [key, now] of [[x, b], [y, a]] as const) {
			if (now === undefined) Reflect.deleteProperty(s, key);
			else s[key] = now;
		}
	}
	if (!pairs || !arr(s.data).some(pairIn)) return;
	s.data = arr(s.data).map((d) => {
		const pair = pairIn(d);
		return pair && pair.length > 1 ? withValue(d, [pair[1], pair[0], ...pair.slice(2)]) : d;
	});
}

/** Whether the chart has several plot areas, each with axes of its own. */
export const hasGrids = (op: Rec): boolean => [...axesOf(op.xAxis), ...axesOf(op.yAxis)].some((ax) => Number(ax.gridIndex ?? 0) !== 0 || ax.gridId !== undefined);

/** Leaves one plot area, of the usual size. */
export function oneGrid(op: Rec): void {
	if (Array.isArray(op.grid) && op.grid.length > 1) Reflect.deleteProperty(op, "grid");
}

/* ---- points with more than an X and a Y ---- */

/** The first of the numbers of a point that no other kind has a place for, and one of them; null when there is none.
 *  `sized`: a third number can stay, as the size of a bubble, when all of them are numbers. */
export function beyondColumns(ss: readonly Rec[], sized: boolean): { from: number; sample: string } | null {
	const points = ss.flatMap((s) => arr(s.data).map((d) => pairIn(d) ?? []));
	const from = sized && points.every((p) => isScalar(p[2])) ? 3 : 2;
	const first = points.flatMap((p) => p.slice(from)).find((v) => text(v) !== "");
	return first === undefined ? null : { from: from + 1, sample: typeof first === "object" ? JSON.stringify(first) : text(first) };
}

/** Leaves the points of a scatter chart their X and Y. A third number waits with the point, as the size of a bubble
 *  does (chart-bubble.ts), when all of them are numbers. */
export function trimPoints(ss: readonly Rec[]): void {
	const long = (d: unknown): boolean => (pairIn(d)?.length ?? 0) > 2;
	const all = ss.flatMap((s) => arr(s.data));
	if (!all.some(long)) return;
	const sizes = all.every((d) => isScalar(pairIn(d)?.[2]));
	for (const s of ss) {
		s.data = arr(s.data).map((d) => {
			const pair = pairIn(d);
			if (!pair || !long(d)) return d;
			const value = pair.slice(0, 2);
			return sizes && (pair[2] ?? null) !== null ? { ...(isRec(d) ? d : {}), value, bubbleSize: pair[2] } : withValue(d, value);
		});
	}
}
