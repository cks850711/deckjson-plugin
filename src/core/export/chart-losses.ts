/* Which settings of an ECharts option a native chart cannot keep (X20). The side panel lists them, so a code belongs
 * here only when the option sets something the canvas shows and the exported chart does not; what differs in every
 * chart (the exact places PowerPoint picks, say) is no setting. A setting that starts to be written has to go. */
import { defaultPoint, isNativeXy, looksWritten } from "../model/chart-xy";
import { settingNumber } from "../model/option-number";
import { isObj, type Rec } from "../model/util";
import { isCat } from "./chart-beyond";
import { lostLabelSettings } from "./chart-labels";
import { legendOf } from "./chart-layout";
import { manyColored, paletteLost } from "./chart-palette";
import { pieTextLost } from "./chart-pie";
import { pointLost } from "./chart-points";
import { titleSide } from "./chart-title";
import { barsTurned, isPlaced } from "./chart-turned";

export type LossCode =
	| "markLine" | "labelFormatter" | "labelPosition" | "labelOutside" | "pieLabel" | "pointColor" | "lineItemColor" | "gradient" | "colorForm" | "palette"
	| "barRadius" | "barWidth" | "barGap" | "barBackground" | "opacity" | "shadow" | "roseType" | "visualMap" | "symbolShape" | "symbolSize"
	| "lineStack" | "lineType" | "step" | "areaLine" | "areaMixed" | "areaGap" | "connectNulls" | "secondAxis" | "axisList" | "axisHidden"
	| "axisPosition" | "axisLineEdge" | "axisType" | "axisFormatter" | "minorTick" | "minorGrid" | "minorGridInterval" | "hiddenValueLabels" | "titlePosition"
	| "subtitle" | "legendPosition" | "textSize" | "graphic" | "dataset" | "extraData" | "dataZoom" | "emphasis" | "tooltip"
	| "bubbleCut" | "radarArea" | "radarCircle" | "radarHole" | "radarNames" | "radarNumbers" | "radarPoints" | "radarRange";

export type Report = (code: LossCode) => void;
type Hex = (c: unknown) => string | null;

const rec = (v: unknown): Rec => (isObj(v) ? v : {});
const list = (v: unknown): Rec[] => (Array.isArray(v) ? (v as unknown[]) : [v]).filter(isObj);
const items = (s: Rec): Rec[] => (Array.isArray(s.data) ? (s.data as unknown[]).filter((d) => isObj(d) && !Array.isArray(d)) as Rec[] : []);
const given = (v: unknown): boolean => v !== undefined && v !== null;
const above = (v: unknown, min: number): boolean => (settingNumber(v) ?? min) > min;

/** A native chart takes plain colors; "inherit", "auto" and "transparent" are no colors to be lost. */
export function lostColor(c: unknown, hex: Hex, lost: Report): void {
	const one = Array.isArray(c) ? (c as unknown[])[0] : c;
	if (isObj(one)) lost("gradient");
	else if (typeof one === "string" && one && !hex(one) && !/^(inherit|auto|transparent|none)$/.test(one)) lost("colorForm");
}

/** `kept` is whether the points are written one by one, with the shapes and sizes the format has (chart-points.ts).
 *  Those of a scatter chart without any line are not: each is a circle of 6 pt, which is 8 px. The points of an area are
 *  not drawn at all. */
function symbols(s: Rec, kept: boolean, lost: Report): void {
	const line = s.type === "line";
	if (line && (s.showSymbol === false || s.symbol === "none")) return;
	const usual = defaultPoint(s);
	for (const p of [s, ...items(s)]) {
		if (kept) {
			const { shape, size } = pointLost(p.symbol ?? s.symbol ?? usual.symbol, p.symbolSize ?? s.symbolSize ?? usual.symbolSize);
			if (shape) lost("symbolShape");
			if (size) lost("symbolSize");
			continue;
		}
		if (p.symbol && p.symbol !== "circle" && !(line && p.symbol === "emptyCircle")) lost("symbolShape");
		if (given(p.symbolSize) && p.symbolSize !== 8) lost("symbolSize");
	}
}

function bars(s: Rec, lost: Report): void {
	const wide = (v: unknown): boolean => given(v) && !(typeof v === "string" && v.trim().endsWith("%"));
	if (wide(s.barWidth) || given(s.barMaxWidth) || given(s.barMinWidth)) lost("barWidth");
	if (given(s.barGap) || given(s.barCategoryGap)) lost("barGap");
	if (s.showBackground) lost("barBackground");
}

function lines(s: Rec, area: boolean, lost: Report): void {
	const ls = rec(s.lineStyle);
	symbols(s, !area, lost);
	if (s.step) lost("step");
	if (area && above(ls.width, 0)) lost("areaLine");
	if (!area && given(ls.type) && ls.type !== "solid") lost("lineType");
}

function pies(s: Rec, lost: Report): void {
	if (s.roseType) lost("roseType");
	if (pieTextLost(s)) lost("pieLabel");
}

/** `dots` is whether the points and the line of the series are written one by one (chart-scatter-look.ts). */
function looks(s: Rec, dots: boolean, hex: Hex, lost: Report): void {
	const styles = [rec(s.itemStyle), rec(s.areaStyle), ...(s.type === "line" ? [rec(s.lineStyle)] : [])];
	for (const st of [...styles, rec(s.label), ...(s.type === "pie" || dots ? items(s).map((d) => rec(d.itemStyle)) : [])]) lostColor(st.color, hex, lost);
	if (styles.some((st) => above(st.shadowBlur, 0))) lost("shadow");
	// The opacity of an area is kept, and that of the points of a scatter chart
	if (styles.some((st, i) => i !== 1 && !(dots && i === 0) && (settingNumber(st.opacity) ?? 1) < 1)) lost("opacity");
	const radius = rec(s.itemStyle).borderRadius;
	if (Array.isArray(radius) ? (radius as unknown[]).some(Boolean) : radius) lost("barRadius");
	const [a, b] = [hex(rec(s.itemStyle).color), hex(rec(s.lineStyle).color)];
	if (!dots && a && b && a !== b) lost("lineItemColor");
}

function series(s: Rec, dots: boolean, area: boolean, hex: Hex, lost: Report): void {
	if (s.markLine || s.markArea || s.markPoint) lost("markLine");
	const label = rec(s.label);
	if (s.type !== "pie" && label.show && typeof label.formatter === "string") lost("labelFormatter");
	// Colors of single points survive in pie charts, where chart colors are per item, and where points are written one by one
	if (s.type !== "pie" && !dots && items(s).some((d) => d.itemStyle)) lost("pointColor");
	if (Number(s.xAxisIndex) > 0 || Number(s.yAxisIndex) > 0) lost("secondAxis");
	looks(s, dots, hex, lost);
	if (s.type === "bar") bars(s, lost);
	else if (dots || s.type === "scatter") symbols(s, dots, lost);
	else if (s.type === "line") lines(s, area, lost);
	else if (s.type === "pie") pies(s, lost);
}

const AXIS_KEYS = ["name", "min", "max", "interval", "inverse", "splitLine", "axisLine", "axisTick"];

/** `far` is a side the native chart puts no axis at; null when it has one there (chart-turned.ts). */
function axes(axis: unknown, far: string | null, hex: Hex, lost: Report): void {
	for (const ax of list(axis)) {
		if (Array.isArray(axis) && AXIS_KEYS.some((k) => given(ax[k]))) lost("axisList");
		if (ax.show === false) lost("axisHidden");
		if (far && ax.position === far) lost("axisPosition");
		if (ax.type === "log" || ax.type === "time") lost("axisType");
		if (typeof rec(ax.axisLabel).formatter === "string") lost("axisFormatter");
		if (rec(ax.minorTick).show === true) lost("minorTick");
		for (const c of [rec(rec(ax.axisLine).lineStyle).color, rec(rec(ax.splitLine).lineStyle).color, rec(ax.axisLabel).color]) lostColor(c, hex, lost);
	}
}

/** Whether labels stand beyond the axis the bars start from: that is above bars that hang down, or right of those that
 *  grow to the left. The format has no such place. */
function beyondAxis(op: Rec, ss: readonly Rec[]): boolean {
	const flat = !isCat(op.xAxis) && isCat(op.yAxis);
	const start = flat ? "right" : "top";
	if (!barsTurned(op, ss[0]?.type, flat)) return false;
	return ss.some((s) => [rec(s.label), ...items(s).map((d) => ({ ...rec(s.label), ...rec(d.label) }))].some((l) => l.show && l.position === start));
}

function frame(op: Rec, hex: Hex, lost: Report): void {
	const title = Array.isArray(op.title) ? {} : rec(op.title);
	// PowerPoint centers a title the option gives no place; on the canvas that one stands at the left
	if (title.text && !["center", "middle", "50%"].includes(String(title.left)) && !titleSide(title)) lost("titlePosition");
	if (title.subtext) lost("subtitle");
	const lg = legendOf(op);
	if (lg.show !== false && lg.orient !== "vertical" && ((given(lg.left) && lg.left !== "center") || given(lg.right)) && !given(lg.top) && !given(lg.bottom)) lost("legendPosition");
	if (given(rec(op.textStyle).fontSize)) lost("textSize");
	for (const c of [op.backgroundColor, rec(title.textStyle).color, rec(lg.textStyle).color]) lostColor(c, hex, lost);
}

/** Settings the native chart cannot keep; the mapping adds those it finds on its way. `placeOf` is the place of a
 *  label in the chart, for a position of the option. */
export function lostSettings(op: Rec, ss: readonly Rec[], hex: Hex, placeOf: (position: unknown) => string | undefined): LossCode[] {
	const found = new Set<LossCode>();
	const lost: Report = (code) => void found.add(code);
	const [pie, area] = [ss[0]?.type === "pie", ss.some((s) => s.areaStyle)];
	const xy = isNativeXy(op, ss);
	for (const s of ss) series(s, xy && looksWritten(ss), area, hex, lost);
	if (area && ss.some((s) => !s.areaStyle)) lost("areaMixed");
	if (paletteLost(op, ss, hex)) lost("palette");
	if (ss.some((s) => manyColored(op, s))) lost("pointColor");
	for (const code of lostLabelSettings(ss, placeOf)) lost(code);
	if (!pie) {
		const placed = isPlaced(op, xy ? "scatter" : ss[0]?.type);
		axes(op.xAxis, placed ? null : "top", hex, lost);
		axes(op.yAxis, placed ? null : "right", hex, lost);
		if (beyondAxis(op, ss)) lost("labelPosition");
	}
	frame(op, hex, lost);
	for (const key of ["visualMap", "graphic", "dataset", "dataZoom"] as const) if (op[key]) lost(key);
	if (ss.some((s) => s.emphasis)) lost("emphasis");
	if (op.tooltip && !list(op.tooltip).every((t) => t.show === false)) lost("tooltip");
	return [...found];
}
