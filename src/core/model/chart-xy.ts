/* Scatter charts of the chart window (C04): points at an X and a Y of their own, each series with or without a line
 * from point to point, as in PowerPoint. ECharts has no line for a scatter series; a `line` series on two value axes
 * draws the same points with one. So the type of a series says whether it is joined, and a chart of such series is
 * one kind here, whatever the mix. */
import { readNumber, scalarOf } from "./chart-number";
import { axesOf, dropAxisRefs, flipSeries, hasGrids, labelsOf, oneGrid } from "./chart-places";
import { arr, isRec, text, type Rec } from "./util";

/** How the points of a series are joined. */
export type XyJoin = "none" | "straight" | "smooth";

/** The point of each type when the option says nothing. */
const POINT = { scatter: { symbol: "circle", symbolSize: 10 }, line: { symbol: "emptyCircle", symbolSize: 4 } } as const;

/** What the points of a series look like when the option leaves it open. */
export const defaultPoint = (s: Rec): { symbol: string; symbolSize: number } => (s.type === "line" ? POINT.line : POINT.scatter);

const oneValueAxis = (ax: unknown): boolean => isRec(ax) && (ax.type === "value" || ax.type === "log");
const isValueAxis = (ax: unknown): boolean => (Array.isArray(ax) ? ax.length > 0 && (ax as unknown[]).every(oneValueAxis) : oneValueAxis(ax));
const isPair = (d: unknown): boolean => d === null || (Array.isArray(scalarOf(d)) && (scalarOf(d) as unknown[]).length === 2);

/** Whether a line series has its points at an X and a Y, and nothing a scatter chart cannot have. */
const isJoined = (s: Rec): boolean => s.type === "line" && !s.areaStyle && !s.stack && !s.step && Array.isArray(s.data) && (s.data as unknown[]).every(isPair);

const allDots = (ss: readonly Rec[]): boolean => ss.length > 0 && ss.every((s) => s.type === "scatter");

/** Whether the series make a scatter chart the window can edit: both axes say that they count in numbers. */
export function isXyChart(op: Rec, ss: readonly Rec[]): boolean {
	if (ss.some((s) => s.encode !== undefined || (s.coordinateSystem !== undefined && s.coordinateSystem !== "cartesian2d"))) return false;
	if (!isValueAxis(op.xAxis) || !isValueAxis(op.yAxis)) return false;
	return allDots(ss) || (ss.every((s) => s.type === "scatter" || isJoined(s)) && ss.some((s) => arr(s.data).length > 0));
}

/** Whether a native chart of these series is a scatter chart. */
export const isNativeXy = (op: Rec, ss: readonly Rec[]): boolean => allDots(ss) || isXyChart(op, ss);

/** Whether a native scatter chart gets the looks of its points one by one: only when a series is joined by a line. */
export const looksWritten = (ss: readonly Rec[]): boolean => ss.some((s) => s.type === "line");

export const joinOf = (s: Rec): XyJoin => (s.type !== "line" ? "none" : s.smooth ? "smooth" : "straight");

/** Joins the points of a series, or takes the line away. The points go on looking as they did: what the other type
 *  would draw by itself is written out. A series that showed only its line gets its points back with it gone. */
export function setJoin(s: Rec, to: XyJoin): void {
	const type = to === "none" ? "scatter" : "line";
	if (s.type !== type) {
		const was = defaultPoint(s);
		const hidden = s.symbol === "none" || s.showSymbol === false;
		if (hidden) for (const k of ["symbol", "showSymbol"]) Reflect.deleteProperty(s, k);
		else s.symbol ??= was.symbol;
		s.symbolSize ??= hidden ? POINT.scatter.symbolSize : was.symbolSize;
		s.type = type;
	}
	if (to !== "smooth") Reflect.deleteProperty(s, "smooth");
	else if (!s.smooth) s.smooth = true;
}

/* ---- from and to a chart with categories ---- */

/** The X of each category: the numbers they are, or 1, 2, 3 as in PowerPoint when one of them is none. `name` is what
 *  the number does not say; the point keeps it, so that going back brings the categories back. */
function placesOf(labels: readonly string[], count: number): { x: number; name: string }[] {
	const numbers = labels.map((s) => readNumber(s));
	const all = labels.length > 0 && labels.length >= count && numbers.every((n) => typeof n === "number");
	return Array.from({ length: Math.max(count, labels.length) }, (_, i) => {
		const x = all ? (numbers[i] as number) : i + 1;
		const label = labels[i] ?? "";
		return { x, name: label === String(x) ? "" : label };
	});
}

const without = (o: Rec, keys: readonly string[]): void => keys.forEach((k) => void Reflect.deleteProperty(o, k));

function dotted(s: Rec, places: readonly { x: number; name: string }[]): void {
	const data = arr(s.data);
	s.data = places.map(({ x, name }, i) => {
		const d = data[i];
		const value = [x, scalarOf(d) ?? null];
		return isRec(d) || name ? { ...(isRec(d) ? d : {}), ...(name ? { name } : {}), value } : value;
	});
	s.type = "scatter";
	without(s, ["stack", "areaStyle", "smooth", "step", "barWidth", "showSymbol", ...(s.symbol === "none" ? ["symbol"] : [])]);
	const style = isRec(s.itemStyle) ? s.itemStyle : {};
	without(style, ["borderRadius"]);
	const line = isRec(s.lineStyle) ? s.lineStyle.color : undefined;
	if (line && !style.color) s.itemStyle = { ...style, color: line };
}

/** A chart with categories becomes a scatter chart; its numbers are in the order of the categories. `catKey` is the axis with the names, which gives the X axis. */
export function catToXy(op: Rec, ss: readonly Rec[], catKey: "xAxis" | "yAxis"): void {
	const cat = isRec(op[catKey]) ? op[catKey] : {};
	const values = op[catKey === "xAxis" ? "yAxis" : "xAxis"];
	const places = placesOf(labelsOf(cat), ss.reduce((n, s) => Math.max(n, arr(s.data).length), 0));
	for (const s of ss) {
		dotted(s, places);
		if (catKey === "yAxis") flipSeries(s, false);
	}
	without(cat, ["data", "boundaryGap", "min", "max"]);
	cat.type = "value";
	op.xAxis = cat;
	op.yAxis = Array.isArray(values) ? values : { type: "value", ...(isRec(values) ? values : {}) };
}

interface Row {
	readonly x: unknown;
	/** Which one it is of the points of a series with this X. */
	readonly nth: number;
	name: string;
}

/** The categories for the points of all series, and in which of them each point is. */
function rowsOf(ss: readonly Rec[]): { rows: Row[]; at: number[][] } {
	const rows = new Map<string, Row>();
	const keys = ss.map((s) => {
		const seen = new Map<string, number>();
		return arr(s.data).map((d) => {
			const x = arr(scalarOf(d))[0] ?? null;
			const nth = seen.get(text(x)) ?? 0;
			seen.set(text(x), nth + 1);
			const key = `${text(x)}#${String(nth)}`;
			const row = rows.get(key) ?? { x, nth, name: "" };
			row.name ||= isRec(d) ? text(d.name) : "";
			rows.set(key, row);
			return key;
		});
	});
	const list = [...rows.entries()];
	const place = ([, r]: [string, Row]): number => (r.x === null || Number.isNaN(Number(r.x)) ? Infinity : Number(r.x));
	// Series that share their X keep its order; X values put together from several series only make sense sorted
	if (keys.some((k) => k.join() !== keys[0]?.join())) list.sort((a, b) => (place(a) === place(b) ? a[1].nth - b[1].nth : place(a) - place(b)));
	const index = new Map(list.map(([key], i) => [key, i]));
	return { rows: list.map(([, r]) => r), at: keys.map((k) => k.map((key) => index.get(key) ?? 0)) };
}

const labelOf = (r: Row): string => r.name || text(r.x);

/** What the categories have no place for when points are called something: the category is the name then, and the X is
 *  gone unless the way back gives the same one again; and points at one X have one name between them. In points. */
export function lostInCategories(ss: readonly Rec[]): { xs: number; names: number } {
	const { rows, at } = rowsOf(ss);
	const back = placesOf(rows.map(labelOf), rows.length);
	const gone = rows.map((r, i) => r.name !== "" && !["", "-", r.name].includes(text(r.x)) && back[i]?.x !== Number(r.x));
	const lost = { xs: 0, names: 0 };
	ss.forEach((s, i) => {
		arr(s.data).forEach((d, j) => {
			const row = at[i]?.[j] ?? 0;
			const name = isRec(d) ? text(d.name) : "";
			if (gone[row]) lost.xs++;
			if (name && name !== rows[row]?.name) lost.names++;
		});
	});
	return lost;
}

/** A scatter chart becomes a chart with categories, still to be told which kind: the X values are the names, or what the
 *  points are called. A series without a point at one of them has an empty place there. */
export function xyToCat(op: Rec, ss: readonly Rec[]): void {
	const { rows, at } = rowsOf(ss);
	ss.forEach((s, i) => {
		const data: unknown[] = rows.map(() => null);
		arr(s.data).forEach((d, j) => {
			const value = arr(scalarOf(d))[1] ?? null;
			const rest: Rec = isRec(d) ? { ...d, value } : {};
			Reflect.deleteProperty(rest, "name");
			data[at[i]?.[j] ?? 0] = Object.keys(rest).length > 1 ? rest : value;
		});
		s.data = data;
		s.type = "line";
	});
	// The categories are one axis for all series. In other plot areas there is none, so those go
	const [axis = {}] = axesOf(op.xAxis);
	const grids = hasGrids(op);
	for (const s of ss) dropAxisRefs(s, grids ? "both" : "xAxis");
	if (grids) {
		op.yAxis = axesOf(op.yAxis)[0];
		oneGrid(op);
		for (const ax of [axis, op.yAxis as Rec]) without(ax, ["gridIndex", "gridId"]);
	}
	without(axis, ["min", "max", "interval", "minInterval", "maxInterval", "splitNumber", "scale", "logBase", "minorTick", "minorSplitLine"]);
	axis.type = "category";
	axis.data = rows.map(labelOf);
	op.xAxis = axis;
	op.yAxis ??= { type: "value" };
}
