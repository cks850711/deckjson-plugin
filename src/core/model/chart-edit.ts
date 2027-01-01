/* The rules the chart window's visual page edits an ECharts option by (C02). The page never rebuilds
 * an option: every control writes only its own cell, so what was written by hand (a mark line, the
 * tooltip, a colour map) stays exactly as it was. Free of the DOM; chart-form.ts describes the
 * controls and uses these. */
import { seriesList } from "./chart";
import { askRoom, dropRoom, isBubbles, toBubbles, toPoints } from "./chart-bubble";
import { dropAxisRefs, flipSeries, placeAll, trimPoints } from "./chart-places";
import { catToRadar, radarParts, radarToCat } from "./chart-radar";
import { catToXy, isXyChart, xyToCat } from "./chart-xy";
import { isObj, isRec, own, setOwn, text, type Rec } from "./util";

/** A text of the window as its Chinese source with `{0}` places and what fills them; the editor
 *  translates it. An argument can be a text of its own. */
export type Arg = string | number | Text;
export type Text = string | readonly [string, ...Arg[]];

/** The kinds the panel can turn a chart into. */
export type ChartKind = "bar" | "barH" | "line" | "area" | "pie" | "doughnut" | "radar" | "scatter" | "bubble";

/** What of an option the panel can edit: category charts (bars, lines, areas), one pie, a radar chart, scatter and bubble
 *  charts; anything else leaves the data to the JSON page and gives the reason. */
export type ChartShape =
	| { kind: "none"; reason: Text }
	| { kind: "pie"; ss: Rec[] }
	| { kind: "xy"; ss: Rec[] }
	| { kind: "radar"; ss: Rec[] }
	| { kind: "cat"; ss: Rec[]; catKey: "xAxis" | "yAxis"; valKey: "xAxis" | "yAxis" };

export const CHART_KINDS: readonly (readonly [ChartKind, string])[] = [
	["bar", "直條圖"],
	["barH", "橫條圖"],
	["line", "折線圖"],
	["area", "區域圖"],
	["pie", "圓餅圖"],
	["doughnut", "環圈圖"],
	["radar", "雷達圖"],
	["scatter", "散布圖"],
	["bubble", "泡泡圖"],
];

/** Writes `val` at a dotted path ("series.0.itemStyle.color"), making the objects on the way (a list
 *  where the next step is a number); `undefined` removes the last key instead. */
export function cvSet(obj: Rec, path: string, val: unknown): void {
	const ks = path.split(".");
	let o: Rec = obj;
	for (let i = 0; i < ks.length - 1; i++) {
		const k = ks[i] ?? "";
		const next = /^\d+$/.test(ks[i + 1] ?? "");
		if (!isObj(own(o, k))) setOwn(o, k, next ? [] : {});
		o = own(o, k) as Rec;
	}
	const last = ks[ks.length - 1] ?? "";
	if (val === undefined) Reflect.deleteProperty(o, last);
	else setOwn(o, last, val);
}

const isCatAxis = (ax: unknown): boolean => isRec(ax) && ax.type === "category" && Array.isArray(ax.data);

export function chartShape(op: Rec): ChartShape {
	const ss = seriesList(op.series).filter(isObj);
	if (!ss.length) return { kind: "none", reason: "option 內沒有 series" };
	if (ss.some((s) => s.type === "pie")) return ss.length === 1 ? { kind: "pie", ss } : { kind: "none", reason: "多個圓餅 series 疊圖，請用 JSON 編輯" };
	if (ss.every((s) => s.type === "bar" || s.type === "line")) {
		const xCat = isCatAxis(op.xAxis);
		if (xCat || isCatAxis(op.yAxis)) return { kind: "cat", ss, catKey: xCat ? "xAxis" : "yAxis", valKey: xCat ? "yAxis" : "xAxis" };
		if (isXyChart(op, ss)) return { kind: "xy", ss };
		return { kind: "none", reason: "找不到類別軸（xAxis.data 或 yAxis.data）" };
	}
	if (isXyChart(op, ss)) return { kind: "xy", ss };
	if (radarParts(op, ss)) return { kind: "radar", ss };
	return { kind: "none", reason: ["{0} 的資料結構面板未涵蓋，請用 JSON 編輯", ss.map((s) => String(s.type)).join(" / ")] };
}

export function chartKind(_op: Rec, sh: ChartShape): ChartKind | null {
	const s0 = sh.kind === "none" ? undefined : sh.ss[0];
	if (!s0) return null;
	if (sh.kind === "pie") return Array.isArray(s0.radius) && parseFloat(String(s0.radius[0])) > 0 ? "doughnut" : "pie";
	if (sh.kind === "radar") return "radar";
	if (sh.kind === "xy") return isBubbles(sh.ss) ? "bubble" : "scatter";
	if (sh.kind !== "cat") return null;
	if (s0.type === "bar") return sh.catKey === "yAxis" ? "barH" : "bar";
	return sh.ss.some((s) => s.areaStyle) ? "area" : "line";
}

/** A number out of a chart datum: a plain number, a `[x, y]` pair's y, or an object's `value`; 0 when it is none. */
export function cvNum(v: unknown): number {
	const n: unknown = isObj(v) ? (Array.isArray(v) ? (v as unknown[])[1] : v.value) : v;
	const f = parseFloat(text(n));
	return Number.isFinite(f) ? f : 0;
}

const itemStyleOf = (s: Rec): Rec | null => (isRec(s.itemStyle) ? s.itemStyle : null);

/** The size a bubble had, which waits with its item for the way back (chart-bubble.ts). */
const waiting = (v: unknown): Rec => (isRec(v) && v.bubbleSize !== undefined ? { bubbleSize: v.bubbleSize } : {});

/** A category chart becomes a pie: labels and numbers are paired, the axes (which would draw as stray axes) go. */
function toPie(op: Rec, sh: Extract<ChartShape, { kind: "cat" }>): void {
	const axis = op[sh.catKey];
	const labels = (isRec(axis) && Array.isArray(axis.data) ? (axis.data as unknown[]) : []).map((v) => (isObj(v) && !Array.isArray(v) && v.value !== null && v.value !== undefined ? text(v.value) : text(v)));
	const s0 = sh.ss[0] as Rec;
	const data = Array.isArray(s0.data) ? s0.data : [];
	s0.type = "pie";
	s0.data = labels.map((name, i) => ({ name, value: cvNum(data[i]), ...waiting(data[i]) }));
	for (const k of ["stack", "areaStyle", "smooth", "barWidth", "lineStyle", "symbol"]) Reflect.deleteProperty(s0, k);
	const style = itemStyleOf(s0);
	if (style) Reflect.deleteProperty(style, "borderRadius");
	op.series = [s0];
	Reflect.deleteProperty(op, "xAxis");
	Reflect.deleteProperty(op, "yAxis");
}

/** A pie becomes a category chart: the slice names are the labels on a new category axis. */
function fromPie(op: Rec, sh: Extract<ChartShape, { kind: "pie" }>, itemName: (n: number) => string): void {
	const s0 = sh.ss[0] as Rec;
	const rows = (Array.isArray(s0.data) ? s0.data : []).map((v, i) => ({ name: (isRec(v) && v.name ? text(v.name) : "") || itemName(i + 1), value: cvNum(v), rest: waiting(v) }));
	for (const k of ["radius", "roseType", "center", "startAngle"]) Reflect.deleteProperty(s0, k);
	dropAxisRefs(s0, "both");
	s0.type = "bar";
	s0.data = rows.map((x) => (Object.keys(x.rest).length ? { ...x.rest, value: x.value } : x.value));
	op.xAxis = { type: "category", data: rows.map((x) => x.name) };
	op.yAxis = { type: "value" };
	op.series = [s0];
}

/** Turns the chart into `kind`. Within a family (bar and horizontal bar, bar line and area, pie and
 *  doughnut) the data stays as it is; between a category chart and a pie it changes shape, which loses
 *  nothing but every series after the first; what else can get lost is asked before (chart-kind-losses.ts).
 *  From and to a scatter chart, see chart-xy.ts, a radar chart, see chart-radar.ts; a bubble chart is a
 *  scatter chart with sizes (chart-bubble.ts). `itemName(n)` names a slice that has no name, `bubble` is the
 *  diameter of the largest bubble of a new chart. A chart the panel does not cover is left alone. */
export function setChartKind(op: Rec, kind: ChartKind, itemName: (n: number) => string, bubble?: (op: Rec) => number | undefined): void {
	let sh = chartShape(op);
	const now = chartKind(op, sh);
	if (now === kind && (kind === "bubble" || kind === "radar")) return;
	const radar = sh.kind === "radar" ? radarParts(op, sh.ss) : null;
	if (radar) {
		radarToCat(op, radar);
		sh = chartShape(op);
	}
	if (now === "bubble" && sh.kind === "xy") {
		dropRoom(op);
		toPoints(op, sh.ss);
	}
	const toPieKind = kind === "pie" || kind === "doughnut";
	const points = kind === "scatter" || kind === "bubble";
	if (now === "scatter" && sh.kind === "xy" && kind !== now) trimPoints(sh.ss);
	if (sh.kind === "cat" && (points || toPieKind || kind === "radar")) placeAll(op, sh.ss, sh.catKey);
	if (sh.kind === "xy" && !points) {
		if (toPieKind) op.series = sh.ss.slice(0, 1);
		xyToCat(op, seriesList(op.series).filter(isRec));
		sh = chartShape(op);
	}
	if (sh.kind === "cat" && toPieKind) {
		toPie(op, sh);
		sh = chartShape(op);
	} else if (sh.kind === "pie" && !toPieKind) {
		fromPie(op, sh, itemName);
		sh = chartShape(op);
	}
	if (sh.kind === "cat" && points) catToXy(op, sh.ss, sh.catKey);
	else if (sh.kind === "cat" && kind === "radar") catToRadar(op, sh.ss, sh.catKey);
	else applyKind(op, sh, kind);
	if (kind === "bubble" && sh.kind !== "none") {
		toBubbles(seriesList(op.series).filter(isRec), bubble?.(op));
		askRoom(op);
	}
}

/** What is left to do once the data has the shape the kind needs. */
function applyKind(op: Rec, sh: ChartShape, kind: ChartKind): void {
	if (sh.kind === "pie") {
		const s0 = sh.ss[0] as Rec;
		if (kind === "doughnut") {
			if (!Array.isArray(s0.radius) || !(parseFloat(String(s0.radius[0])) > 0)) s0.radius = ["45%", "70%"];
		} else Reflect.deleteProperty(s0, "radius");
		return;
	}
	if (sh.kind !== "cat") return;
	const want = kind === "barH" ? "yAxis" : "xAxis";
	if (sh.catKey !== want) {
		const c = op[sh.catKey];
		const v = op[sh.valKey];
		op[want] = c;
		op[want === "xAxis" ? "yAxis" : "xAxis"] = v;
		for (const s of sh.ss) flipSeries(s, true);
	}
	for (const s of sh.ss) {
		const bars = kind === "bar" || kind === "barH";
		s.type = bars ? "bar" : "line";
		if (kind === "area") {
			if (!s.areaStyle) s.areaStyle = {};
		} else Reflect.deleteProperty(s, "areaStyle");
		if (bars) for (const k of ["smooth", "lineStyle", "symbol"]) Reflect.deleteProperty(s, k);
		else {
			Reflect.deleteProperty(s, "barWidth");
			const style = itemStyleOf(s);
			if (style) Reflect.deleteProperty(style, "borderRadius");
		}
	}
}
