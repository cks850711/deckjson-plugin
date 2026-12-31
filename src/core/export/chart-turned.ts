/* Native charts with an axis that runs the other way (X24). In the format an axis stands at a place of the other one: its
 * line where c:crosses says, its labels at the low or the high end (c:tickLblPos). Turn one axis and the other goes to the
 * opposite side with all it has. On the canvas nothing but the direction changes: ECharts 5.5.1 (cartesianAxisHelper,
 * fixAxisOnZero in Grid) keeps the labels at the side the axis has, bottom and left unless `position` says otherwise,
 * and the line too, except that an axis goes to the 0 of a value axis that has one. So once an axis is turned, the place
 * of both is written out.
 *
 * Of the charts without a turned axis only scatter charts get here (X26): with values below 0 the line of an axis goes to
 * the 0 of the other one, and in the native chart the labels would go with it, into the middle of the points. For all
 * others the export library writes the places. */
import { scatterPoint, seriesList } from "../model/chart";
import { settingNumber } from "../model/option-number";
import { isObj, type Rec } from "../model/util";
import { axisRanges } from "./chart-steps";
import type { Opts } from "./runs";

/** The place of one axis, given at the other one. */
export interface AxisStand {
	readonly labels: "low" | "high";
	readonly crosses: "autoZero" | "min" | "max";
	/** Whether it is at the top or at the right on the canvas. */
	readonly far: boolean;
	/** Where its line is on the canvas: 0 at the left or the bottom, 1 at the right or the top. */
	readonly line: number;
	/** Whether the line is there in the native chart too. */
	readonly kept: boolean;
}

/** Category (or x) axis first, as in the part. */
export type TurnedAxes = readonly [AxisStand, AxisStand];

type Key = "xAxis" | "yAxis";
type Range = readonly [number, number];

const rec = (v: unknown): Rec => (isObj(v) ? v : {});
const isFar = (key: Key, ax: Rec): boolean => ax.position === (key === "xAxis" ? "top" : "right");

/** Whether a native chart of this option has a turned axis. One in a list has none: its settings are not read. */
export const isTurned = (op: Rec): boolean => !!rec(op.xAxis).inverse || !!rec(op.yAxis).inverse;

export const orientation = (ax: Rec): string | undefined => (ax.inverse ? "maxMin" : undefined);

/** An axis whose line stands at the end of the other one that is on its side. */
function atEdge(far: boolean, high: boolean): AxisStand {
	return { labels: high ? "high" : "low", crosses: high ? "max" : "min", far, line: far ? 1 : 0, kept: true };
}

/** An axis that crosses a value axis with these ends; null when they are not known. `starts` is whether the shapes of the
 *  chart start at its line: PowerPoint draws bars and areas from there, the canvas from 0 or the end next to it. */
function acrossValues(ax: Rec, far: boolean, other: Rec, range: Range | null, starts: boolean): AxisStand {
	const high = far !== !!other.inverse;
	const edge = atEdge(far, high);
	const [lo, hi] = range ?? [0, 1];
	const { onZero = true } = rec(ax.axisLine);
	if (onZero && lo <= 0 && hi >= 0) {
		const share = hi > lo ? -lo / (hi - lo) : 0;
		return { ...edge, crosses: "autoZero", line: other.inverse ? 1 - share : share };
	}
	// Of an axis without 0 the format takes the end next to it
	return starts ? { ...edge, crosses: "autoZero", kept: high ? hi < 0 : lo > 0 } : edge;
}

/** An axis that crosses a category axis: always at one of its ends. */
function acrossCategories(far: boolean, other: Rec): AxisStand {
	const edge = atEdge(far, far !== !!other.inverse);
	return edge.crosses === "max" ? edge : { ...edge, crosses: "autoZero" };
}

/** Whether the places of the axes are those of the canvas, whichever side they are at. */
export const isPlaced = (op: Rec, type: unknown): boolean => isTurned(op) || (type === "scatter" && !Array.isArray(op.xAxis) && !Array.isArray(op.yAxis));

/** Whether the canvas may have a scatter chart's 0 somewhere else than at the left and the bottom. Asked first, because
 *  the ranges have to be asked from ECharts. */
function mayMove(op: Rec): boolean {
	const given = ["min", "max", "scale", "boundaryGap", "position", "axisLine"];
	if ([op.xAxis, op.yAxis].some((ax) => given.some((k) => rec(ax)[k] !== undefined) || !["value", undefined].includes(rec(ax).type as string))) return true;
	const data = seriesList(op.series).flatMap((s) => (Array.isArray(rec(s).data) ? (rec(s).data as unknown[]) : []));
	return data.some((d) => scatterPoint(d).some((v) => v !== null && v < 0));
}

/** The option with the ends of its axes as the native chart gets them: ECharts reads no number in "14px". */
function withEnds(op: Rec): Rec {
	const fix = (ax: Rec): Rec => ({ ...ax, ...Object.fromEntries(["min", "max"].filter((k) => settingNumber(ax[k]) !== undefined).map((k) => [k, settingNumber(ax[k])])) });
	return { ...op, xAxis: fix(rec(op.xAxis)), yAxis: fix(rec(op.yAxis)) };
}

/** Where the export library puts an axis: at the 0 of the other one, which is at the left or the bottom. */
const isUsual = (at: AxisStand): boolean => at.labels === "low" && at.crosses === "autoZero" && at.line === 0;

/** The places of both axes, or null when they need not be written. `catKey` is the axis the native chart has first. */
export function turnedAxes(op: Rec, catKey: Key, type: string): TurnedAxes | null {
	if (!isPlaced(op, type) || (!isTurned(op) && !mayMove(op))) return null;
	const valKey = catKey === "xAxis" ? "yAxis" : "xAxis";
	const [cat, value] = [rec(op[catKey]), rec(op[valKey])];
	const ranges = axisRanges(isTurned(op) ? op : withEnds(op));
	const first = acrossValues(cat, isFar(catKey, cat), value, ranges?.[valKey] ?? null, type === "bar" || type === "area");
	const far = isFar(valKey, value);
	const both: TurnedAxes = [first, type === "scatter" ? acrossValues(value, far, cat, ranges?.[catKey] ?? null, false) : acrossCategories(far, cat)];
	return !isTurned(op) && both.every(isUsual) ? null : both;
}

/** Whether the canvas shows the line of the category axis where the native chart cannot have it. */
export const lineMoved = (cat: Rec, turned: TurnedAxes | null): boolean => !!turned && !turned[0].kept && cat.show !== false && rec(cat.axisLine).show !== false;

/** Whether the bars of a chart grow downwards or to the left. */
export const barsTurned = (op: Rec, type: unknown, flat: boolean): boolean => type === "bar" && !!rec(flat ? op.xAxis : op.yAxis).inverse;

/** Whether the first bar of each category is the last one in the format, which counts from the start of the category axis:
 *  the canvas counts from the left or the top, whichever way the axis runs (chart-bar-order.ts). */
export const barsFromEnd = (opts: Opts): boolean => (opts.barDir === "bar") !== (opts.catAxisOrientation === "maxMin");

/** The chart part with both axes at their places. Labels that are hidden stay so. */
export function patchTurned(xml: string, turned: TurnedAxes): string {
	let i = 0;
	return xml.replace(/<c:(catAx|valAx)>[\s\S]*?<\/c:\1>/g, (ax) => {
		const at = turned[i++];
		if (!at) return ax;
		return ax.replace(/(<c:tickLblPos val=")(?!none")\w+/, `$1${at.labels}`).replace(/(<c:crosses val=")\w+/, `$1${at.crosses}`);
	});
}
