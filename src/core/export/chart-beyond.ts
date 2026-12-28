/* Series with more data than their chart has categories. On the canvas the axis has as many places as it has names,
 * and what lies beyond the last one is not drawn. The export library writes it all the same, as points with numbers
 * above the count it gives: such a file does not open in LibreOffice. So a native chart is made from the data the
 * axis has room for. An axis with an empty list of names is another matter: the canvas gives it a place for every
 * entry of the longest series, without a name. */
import { dataNumber, lineWidth } from "../model/option-number";
import { isObj, isRec, type Rec } from "../model/util";
import { valueRanges } from "./chart-steps";

export interface Fitted {
	readonly op: Rec;
	readonly ss: Rec[];
	/** Whether the canvas shows something of the data that is left out. */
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

/** Whether the canvas draws something of the data of a series after the first `n` entries. `room` is whether the axis
 *  goes on for half a place after the last category, as it does by default. */
function drawnBeyond(s: Rec, n: number, room: boolean): boolean {
	const all = dataOf(s);
	if (!all.slice(n).some(drawable)) return false;
	if (s.clip !== undefined && !s.clip) return true;
	// On an axis with a single place all data stand in it. A pair names its category itself, whatever its number is
	if (n === 1 || all.slice(n).some((d) => Array.isArray(valueOf(d)))) return true;
	// Without that room the canvas lets bars reach over the edge, so half of the next one can be seen
	if (s.type === "bar") return !room && drawable(all[n]);
	const line = !!s.areaStyle || lineWidth(isObj(s.lineStyle) ? s.lineStyle.width : undefined, 2) > 0;
	// The line to the next point is drawn up to the edge
	return line && room && (s.connectNulls ? all.slice(0, n).some(drawable) : drawable(all[n - 1]) && drawable(all[n]));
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
	const room = axis.boundaryGap === undefined || !!axis.boundaryGap;
	const other = key === "xAxis" ? "yAxis" : "xAxis";
	// Even a value that is not drawn counts for the length of the value axis
	const longer = (): boolean => {
		const [here, there] = [valueRanges(op, other), valueRanges(fitted, other)];
		return !here || here !== there;
	};
	const extra = ss.some((s) => dataOf(s).slice(n).some(drawable));
	return { op: fitted, ss: cut, lost: extra && (ss.some((s) => drawnBeyond(s, n, room)) || longer()) };
}
