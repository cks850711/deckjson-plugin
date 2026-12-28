/* Series with more data than their chart has categories. On the canvas the axis has as many places as it has names,
 * and what lies beyond the last one is not drawn. The export library writes it all the same, as points with numbers
 * above the count it gives: such a file does not open in LibreOffice. So a native chart is made from the data the
 * axis has room for. An axis with an empty list of names is another matter: the canvas gives it a place for every
 * entry of the longest series, without a name. */
import { dataNumber, lineWidth } from "../model/option-number";
import { isObj, isRec, str, type Rec } from "../model/util";
import { valueRanges } from "./chart-steps";

export interface Fitted {
	readonly op: Rec;
	readonly ss: Rec[];
	/** Whether the canvas shows something of the data that is left out, or may do so. */
	readonly lost: boolean;
}

/* Not "": the library has no text in the workbook for a category without one, and the names after it move up. */
const NO_NAME = " ";

export const isCat = (ax: unknown): boolean => isObj(ax) && ax.type === "category" && Array.isArray(ax.data);

const dataOf = (s: Rec): unknown[] => (Array.isArray(s.data) ? (s.data as unknown[]) : []);
const valueOf = (d: unknown): unknown => (isRec(d) ? d.value : d);
/** Whether the canvas has something to draw for an entry, a number or a pair with one. */
function drawable(d: unknown): boolean {
	const v = valueOf(d);
	return (Array.isArray(v) ? (v as unknown[]) : [v]).some((x) => dataNumber(x) !== null);
}

/* The settings with which data beyond the last category stay out of sight, or for which showsBeyond() has a rule. Any
 * other one puts them on the list: most settings that bring them into sight are rare (max of the category axis,
 * realtimeSort, showBackground, markLine), and naming those instead missed some. An entry too many on the list does
 * less harm than data that are gone without a word. */
const words = (s: string): ReadonlySet<string> => new Set(s.split(" "));
const LOOKS = "id name show z zlevel silent cursor tooltip animation animationDuration animationEasing animationDelay animationThreshold animationDurationUpdate animationEasingUpdate animationDelayUpdate";
const CHART = words(`${LOOKS} xAxis yAxis series grid legend title color textStyle backgroundColor toolbox graphic axisPointer`);
const AXIS = words(`${LOOKS} type data boundaryGap inverse position offset gridIndex nameLocation nameGap nameRotate nameTextStyle axisLine axisTick axisLabel splitLine splitArea axisPointer triggerEvent`);
const SERIES = words(`${LOOKS} type data xAxisIndex yAxisIndex stack color itemStyle lineStyle areaStyle label emphasis blur select selectedMode legendHoverLink symbol symbolSize symbolRotate showSymbol showAllSymbol clip smooth connectNulls barWidth barMaxWidth`);
const POINT = words("value name itemStyle label emphasis symbol symbolRotate");

/** Whether an object has no other settings than these; one that is off counts as absent. */
const only = (o: Rec, known: ReadonlySet<string>): boolean => Object.keys(o).every((k) => known.has(k) || o[k] === undefined || o[k] === null || o[k] === false);

/** Whether the ends of a value axis can be asked from ECharts: a function is not passed on to it, and texts or dates
 *  are no numbers for drawable(). */
const plainValues = (ax: unknown): boolean =>
	(Array.isArray(ax) ? (ax as unknown[]) : [ax]).every((a) => !isObj(a) || ([undefined, null, "value", "log"].includes(a.type as string) && typeof a.min !== "function" && typeof a.max !== "function"));

function plainSeries(s: Rec): boolean {
	// ECharts looks at a sample of the points to see whether all symbols have room; how many there are changes the sample
	const sizes = typeof s.symbolSize !== "function";
	return (s.type === "bar" || s.type === "line") && sizes && only(s, SERIES) && dataOf(s).every((d) => !isRec(d) || only(d, POINT));
}

/** Whether the bars of a category can be wider than its place, and those beyond the last one reach into the grid. */
function wideBars(ss: readonly Rec[], n: number): boolean {
	const bars = ss.filter((s) => s.type === "bar");
	// The name of a stack can be a number: as a text it is not taken for the place of another series
	const columns = new Set(bars.map((s, i) => (s.stack ? str(s.stack) : i))).size;
	const share = (w: unknown): boolean => typeof w === "string" && /^\s*[\d.]+%\s*$/.test(w) && parseFloat(w) < 100;
	if (bars.some((s) => s.barWidth !== undefined && s.barWidth !== null && !(columns === 1 && share(s.barWidth)))) return true;
	// No bar is narrower than 1 px, so on a small chart many of them need more than their place
	return columns > 1 && columns * n > 40;
}

/** Whether the line or the area of a series changes with the data after the first `n` entries. */
function lineBeyond(s: Rec, all: readonly unknown[], n: number, room: boolean, palette: unknown): boolean {
	const given = isObj(s.lineStyle) ? s.lineStyle.width : undefined;
	const width = lineWidth(given, 2);
	if (!s.areaStyle && width === 0) return false;
	// The next point bends the last stretch of a smooth line, and a line across a gap goes to it from further back
	if (s.smooth || s.connectNulls) return true;
	// A gradient spans the whole line, with what the edge cuts off
	const colors = [s.color, ...[s.itemStyle, s.lineStyle, s.areaStyle].map((x) => (isObj(x) ? x.color : undefined)), ...(Array.isArray(palette) ? (palette as unknown[]) : [palette])];
	if (colors.some((c) => c !== undefined && c !== null && typeof c !== "string")) return true;
	// The canvas cuts a line off half its width after the edge: of a line of normal width that is 1 px
	// ECharts puts a width that is a text together with other numbers, and cuts the line off far too late
	if (width > 2 || typeof given === "string") return true;
	// The line to the next point is drawn up to the edge
	return room && drawable(all[n - 1]) && drawable(all[n]);
}

/** Whether the canvas may show something of the data of a series after the first `n` entries. `room` is whether the axis
 *  goes on for half a place after the last category, as it does by default. */
function drawnBeyond(s: Rec, n: number, room: boolean, palette: unknown): boolean {
	const all = dataOf(s);
	if (!all.slice(n).some(drawable)) return false;
	if (s.clip !== undefined && !s.clip) return true;
	// On an axis with a single place all data stand in it. A pair names its category itself, whatever its number is,
	// and after pairs a single number can stand at a category too
	if (n === 1 || all.some((d) => Array.isArray(valueOf(d)))) return true;
	// Without that room the canvas lets bars reach over the edge, so half of the next one can be seen
	return s.type === "bar" ? !room : lineBeyond(s, all, n, room, palette);
}

/** Whether the canvas may show something of the data after the first `n` entries. Only when all settings are known to
 *  keep them out of sight, and the value axis is the same without them, the answer is no. */
function showsBeyond(op: Rec, fitted: Rec, ss: readonly Rec[], key: "xAxis" | "yAxis", n: number): boolean {
	const other = key === "xAxis" ? "yAxis" : "xAxis";
	const axis = op[key] as Rec;
	if (!only(op, CHART) || !only(axis, AXIS) || !plainValues(op[other]) || !ss.every(plainSeries)) return true;
	if (!ss.some((s) => dataOf(s).slice(n).some(drawable))) return false;
	const room = axis.boundaryGap === undefined || !!axis.boundaryGap;
	if (wideBars(ss, n) || ss.some((s) => drawnBeyond(s, n, room, op.color))) return true;
	// Even a value that is not drawn counts for the length of the value axis
	const [here, there] = [valueRanges(op, other), valueRanges(fitted, other)];
	return !here || here !== there;
}

/** The option of a chart with a category axis with as much data as the canvas has places for; the same objects when
 *  there is nothing to change. */
export function fitCategories(op: Rec, ss: Rec[]): Fitted {
	const key = isCat(op.xAxis) ? "xAxis" : isCat(op.yAxis) ? "yAxis" : null;
	if (!key) return { op, ss, lost: false };
	const axis = op[key] as Rec;
	const n = (axis.data as unknown[]).length;
	const longest = ss.reduce((most, s) => Math.max(most, dataOf(s).length), 0);
	if (longest <= n) return { op, ss, lost: false };
	if (!n) return { op: { ...op, [key]: { ...axis, data: new Array<string>(longest).fill(NO_NAME) } }, ss, lost: false };
	const cut = ss.map((s) => (dataOf(s).length > n ? { ...s, data: dataOf(s).slice(0, n) } : s));
	const fitted = { ...op, series: cut };
	return { op: fitted, ss: cut, lost: showsBeyond(op, fitted, ss, key, n) };
}
