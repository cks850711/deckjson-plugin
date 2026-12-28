/* ECharts option -> native PowerPoint chart (the export library's addChart). One way and only at
 * export: the option stays the single source of truth and is never written back. It answers the
 * same conditions as nativeChartOk() in the model, so a chart that can be ticked as native also
 * exports as native. Reasons and dropped settings are codes; the UI words for them belong to the
 * language packs. */
import { seriesList } from "../model/chart";
import { isObj, own, str, type Rec } from "../model/util";
import { valueAxisExtras, type AxisExtras, type ChartExtras } from "./chart-axes";
import { areaFill, barFill, pieFill } from "./chart-fills";
import { chartFontOpts } from "./chart-fonts";
import { lostLabelSettings, seriesLabels } from "./chart-labels";
import { legendOf, legendSide, TEXT_PT } from "./chart-layout";
import { scatterRows } from "./chart-scatter";
import { blanksAs, isBlank } from "./chart-values";
import type { LineSeriesStyle } from "./chart-xml";
import type { ExportLabels } from "./labels";
import type { Opts } from "./runs";

/** ECharts default palette, used for series without a color of their own. */
export const CHART_PAL = ["5470C6", "91CC75", "FAC858", "EE6666", "73C0DE", "3BA272", "FC8452", "9A60B4"];

const UNSUPPORTED: Readonly<Record<string, true>> = {
	sankey: true, treemap: true, sunburst: true, gauge: true, graph: true, heatmap: true, candlestick: true,
	boxplot: true, funnel: true, parallel: true, themeRiver: true, tree: true, map: true, pictorialBar: true,
	custom: true, effectScatter: true,
};

export interface ChartSeriesData {
	name: unknown;
	labels?: unknown[];
	values: unknown[];
}

export type NativeMapResult =
	| { ok: false; reason: string; seriesType?: string }
	| { ok: true; type: string; data: ChartSeriesData[]; opts: Opts; drop: string[]; lineSeries: readonly LineSeriesStyle[] | null; extras: ChartExtras };

const rec = (v: unknown): Rec => (isObj(v) ? v : {});

/** ECharts accepts "#f00"; srgbClr takes six digits only. */
export function nvHex(c: unknown): string | null {
	if (typeof c !== "string") return null;
	const h = c.replace("#", "").trim().toUpperCase();
	if (/^[0-9A-F]{3}$/.test(h)) return `${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}`;
	return /^[0-9A-F]{6}$/.test(h) ? h : null;
}

const nvNum = (v: unknown): unknown => (isObj(v) ? (Array.isArray(v) ? (v as unknown[])[1] : v.value) : v);
/** A value of the chart: null where the canvas draws nothing. */
const pointValue = (v: unknown): unknown => (isBlank(nvNum(v)) ? null : nvNum(v));

/* One series has one color in OOXML, while ECharts has a line color and an item color. The item
   color wins (legend and labels follow it); the line color is the fallback, so a line chart that
   only sets a line color does not silently fall back to the default palette. */
const serColor = (s: Rec): string | null => nvHex(rec(s.itemStyle).color) || nvHex(rec(s.lineStyle).color);

/* What ECharts draws when the option says nothing. A width on the canvas is a length in px, 96 of which are 72 pt. */
const [GRID_COLOR, AXIS_COLOR] = ["E0E6F1", "6E7079"];
const linePt = (width: unknown): number => (typeof width === "number" ? width : 1) * 0.75;

/** The major grid lines of an axis; those of a category axis are off unless they are switched on. */
function gridLine(ax: Rec, on: boolean): Opts {
	const sl = rec(ax.splitLine);
	const ls = rec(sl.lineStyle);
	const size = linePt(ls.width);
	if (!(typeof sl.show === "boolean" ? sl.show : on) || !(size > 0)) return { style: "none" };
	// With several colors the canvas takes them in turn, a native chart has one
	const color = Array.isArray(ls.color) ? (ls.color as unknown[])[0] : ls.color;
	return { color: nvHex(color) ?? GRID_COLOR, size, style: ls.type === "dashed" ? "dash" : ls.type === "dotted" ? "dot" : "solid" };
}

/** Settings the native chart cannot keep, as codes. */
function droppedSettings(op: Rec, ss: Rec[]): string[] {
	const drop: string[] = [];
	const chk = (cond: unknown, what: string): void => {
		if (cond && !drop.includes(what)) drop.push(what);
	};
	for (const s of ss) {
		chk(s.markLine || s.markArea || s.markPoint, "markLine");
		chk(isObj(s.label) && typeof s.label.formatter === "string", "labelFormatter");
		chk(s.emphasis, "emphasis");
		// Per-point colors survive only in pie charts, where chart colors are per item
		chk(s.type !== "pie" && Array.isArray(s.data) && (s.data as unknown[]).some((v) => isObj(v) && v.itemStyle), "pointColor");
		chk(rec(s.itemStyle).borderRadius, "barRadius");
		const a = nvHex(rec(s.itemStyle).color);
		const b = nvHex(rec(s.lineStyle).color);
		chk(a && b && a !== b, "lineItemColor");
		if (s.type !== "scatter") continue;
		// Every point is written as a circle of 6 pt, which is 8 px
		for (const p of [s, ...(Array.isArray(s.data) ? (s.data as unknown[]).filter(isObj) : [])]) {
			chk(p.symbol && p.symbol !== "circle", "symbolShape");
			chk(p.symbolSize !== undefined && p.symbolSize !== null && p.symbolSize !== 8, "symbolSize");
		}
	}
	for (const code of lostLabelSettings(ss, (p) => own(LABEL_POS, p))) chk(true, code);
	chk(op.visualMap, "visualMap");
	chk(op.graphic, "graphic");
	chk(op.dataZoom, "dataZoom");
	chk(op.tooltip, "tooltip");
	return drop;
}

const LABEL_POS: Readonly<Record<string, string>> = { top: "t", inside: "ctr", insideTop: "inEnd", insideBottom: "inBase", outside: "outEnd", center: "ctr" };
const TITLE_ALIGN: Readonly<Record<string, string>> = { left: "left", center: "center", right: "right" };

function titleOpts(op: Rec): Opts {
	const ti = isObj(op.title) && !Array.isArray(op.title) ? op.title : null;
	if (!ti || !ti.text) return { showTitle: false };
	const ts = rec(ti.textStyle);
	return {
		showTitle: true,
		title: str(ti.text),
		titleAlign: own(TITLE_ALIGN, ti.left) || "center",
		...(nvHex(ts.color) ? { titleColor: nvHex(ts.color) } : {}),
		...(ts.fontSize ? { titleFontSize: ts.fontSize } : {}),
	};
}

/* Everything that can be fixed is fixed: fonts and colors are not left to the target theme. */
function commonOpts(op: Rec, ss: Rec[]): Opts {
	const flat = !isCat(op.xAxis) && isCat(op.yAxis);
	const lg = legendOf(op);
	const legendOn = isObj(op.legend) && lg.show !== false;
	const lb0 = rec(ss[0]?.label);
	const lts = rec(lg.textStyle);
	return {
		showLegend: legendOn,
		legendPos: legendSide(lg),
		chartColors: ss.map((s, i) => serColor(s) || CHART_PAL[i % CHART_PAL.length]),
		showValue: ss.some((s) => isObj(s.label) && s.label.show),
		dataLabelFontSize: lb0.fontSize,
		dataLabelColor: nvHex(lb0.color) || undefined,
		dataLabelPosition: own(LABEL_POS, lb0.position) || undefined,
		// Written even when it is not set: the room for the legend and the axis names is computed from their size
		legendFontSize: lts.fontSize || TEXT_PT,
		legendColor: nvHex(lts.color) || undefined,
		...(typeof op.backgroundColor === "string" && nvHex(op.backgroundColor) ? { chartArea: { fill: { color: nvHex(op.backgroundColor) } } } : {}),
		...titleOpts(op),
		...chartFontOpts(op, ss, rec(flat ? op.yAxis : op.xAxis), rec(flat ? op.xAxis : op.yAxis)),
	};
}

function pieChart(ss: Rec[], common: Opts, labels: ExportLabels, drop: string[]): NativeMapResult {
	const s0 = rec(ss[0]);
	const raw = Array.isArray(s0.data) ? (s0.data as unknown[]) : [];
	if (!raw.length) return { ok: false, reason: "emptyData" };
	const d = raw.map((v, i) => ({ name: (isObj(v) && v.name) || labels.item(i + 1), value: pointValue(v) }));
	const r = s0.radius;
	const inner = Array.isArray(r) ? parseFloat(String(r[0])) : 0;
	return {
		ok: true,
		drop,
		lineSeries: null,
		extras: { axes: [], labels: [seriesLabels(s0, nvHex)], fills: [pieFill(s0, raw, nvHex)] },
		type: inner > 0 ? "doughnut" : "pie",
		data: [{ name: s0.name || labels.series(1), labels: d.map((x) => x.name), values: d.map((x) => x.value) }],
		opts: {
			...common,
			...(typeof s0.startAngle === "number" ? { firstSliceAng: (360 - s0.startAngle + 90) % 360 } : {}),
			// Pie colors are per item, not per series
			chartColors: d.map((_x, i) => nvHex(rec(rec(raw[i]).itemStyle).color) || CHART_PAL[i % CHART_PAL.length]),
			...(inner > 0 ? { holeSize: Math.max(10, Math.min(90, Math.round(inner))) } : {}),
		},
	};
}

/** Puts a setting that is lost on the list, once. */
const reporter = (drop: string[]) => (code: string): void => {
	if (!drop.includes(code)) drop.push(code);
};

/** The extras of a value axis; what they cannot hold goes on the list of lost settings. */
const valueAxis = (axis: unknown, step: unknown, drop: string[]): AxisExtras =>
	valueAxisExtras(axis, typeof step === "number" && step > 0 ? step : null, nvHex, reporter(drop));

function scatterChart(op: Rec, ss: Rec[], common: Opts, labels: ExportLabels, drop: string[]): NativeMapResult {
	const { x, ys, spans } = scatterRows(ss);
	if (ys.every((y) => y.every(isBlank))) return { ok: false, reason: "scatterData" };
	const [xAx, yAx] = [rec(op.xAxis), rec(op.yAxis)];
	return {
		ok: true,
		drop,
		lineSeries: null,
		extras: { axes: [valueAxis(op.xAxis, xAx.interval, drop), valueAxis(op.yAxis, yAx.interval, drop)], labels: ss.map((s) => seriesLabels(s, nvHex)), rows: spans },
		type: "scatter",
		data: [{ name: "X", values: x }, ...ss.map((s, i) => ({ name: s.name || labels.series(i + 1), values: ys[i] ?? [] }))],
		opts: { ...common, ...scatterAxisOpts(xAx, yAx) },
	};
}

/** Both axes of a scatter chart are value axes; the library calls the x axis the category axis here too. */
function scatterAxisOpts(x: Rec, y: Rec): Opts {
	const numeric = (v: unknown): number | undefined => (typeof v === "number" ? v : undefined);
	return {
		// No line from point to point
		lineSize: 0,
		catGridLine: gridLine(x, true),
		valGridLine: gridLine(y, true),
		...axisNameOpts(x, y),
		...axisStyleOpts(x, y),
		catAxisMinVal: numeric(x.min),
		valAxisMinVal: numeric(y.min),
		catAxisMaxVal: numeric(x.max),
		valAxisMaxVal: numeric(y.max),
		catAxisMajorUnit: numeric(x.interval),
		valAxisMajorUnit: numeric(y.interval),
		catAxisOrientation: x.inverse ? "maxMin" : undefined,
		valAxisOrientation: y.inverse ? "maxMin" : undefined,
	};
}

/** The names of the axes, for the library: category (or x) axis first. Their places are those of chart-layout.ts. */
function axisNameOpts(catAx: Rec, valAx: Rec): Opts {
	const cn = rec(catAx.nameTextStyle);
	const vn = rec(valAx.nameTextStyle);
	return {
		catAxisTitle: catAx.name || undefined,
		showCatAxisTitle: !!catAx.name,
		valAxisTitle: valAx.name || undefined,
		showValAxisTitle: !!valAx.name,
		catAxisTitleFontSize: cn.fontSize || TEXT_PT,
		valAxisTitleFontSize: vn.fontSize || TEXT_PT,
		catAxisTitleColor: nvHex(cn.color) || undefined,
		valAxisTitleColor: nvHex(vn.color) || undefined,
	};
}

const isCat = (ax: unknown): boolean => isObj(ax) && ax.type === "category" && Array.isArray(ax.data);

/** Whether the option maps to a native chart, and the mapping: `{ ok, type, data, opts, drop }`. */
export function nativeMap(op: unknown, labels: ExportLabels): NativeMapResult {
	if (!isObj(op)) return { ok: false, reason: "notObject" };
	const ss = seriesList(op.series).filter(isObj);
	const s0 = ss[0];
	if (!s0) return { ok: false, reason: "noSeries" };
	const bad = ss.find((s) => own(UNSUPPORTED, s.type));
	if (bad) return { ok: false, reason: "unsupported", seriesType: String(bad.type) };
	if (ss.some((s) => s.type !== s0.type)) return { ok: false, reason: "mixedTypes" };
	const drop = droppedSettings(op, ss);
	const common = commonOpts(op, ss);
	if (s0.type === "pie") return pieChart(ss, common, labels, drop);
	if (s0.type === "scatter") return scatterChart(op, ss, common, labels, drop);
	return categoryChart(op, ss, common, labels, drop);
}

function categoryChart(op: Rec, ss: Rec[], common: Opts, labels: ExportLabels, drop: string[]): NativeMapResult {
	const xCat = isCat(op.xAxis);
	if (!xCat && !isCat(op.yAxis)) return { ok: false, reason: "noCategoryAxis" };
	const catAx = rec(xCat ? op.xAxis : op.yAxis);
	const valAx = rec(xCat ? op.yAxis : op.xAxis);
	const cats = (catAx.data as unknown[]).map((v) => String(isObj(v) && v.value !== null && v.value !== undefined ? v.value : v));
	const t0 = rec(ss[0]).type;
	const type = t0 === "bar" ? "bar" : t0 === "line" ? (ss.some((s) => s.areaStyle) ? "area" : "line") : null;
	if (!type) return { ok: false, reason: "noNativeType", seriesType: String(t0) };
	const stacked = ss.some((s) => s.stack);
	// The library's lineChart never writes <c:grouping>: a stacked line chart cannot be expressed
	if (type === "line" && stacked && !drop.includes("lineStack")) drop.push("lineStack");
	const data = ss.map((s, i) => ({
		name: s.name || labels.series(i + 1),
		labels: cats,
		values: (Array.isArray(s.data) ? (s.data as unknown[]) : []).map(pointValue).map((v) => (isFinite(v as number) ? v : 0)),
	}));
	const displayBlanksAs = blanksAs(type, ss, data.map((d) => d.values), reporter(drop));
	const lineSeries = type === "line" ? ss.map(lineStyle) : null;
	const fills = type === "line" ? [] : ss.map((s) => (type === "bar" ? barFill : areaFill)(s, nvHex));
	const extras = { axes: [null, valueAxis(xCat ? op.yAxis : op.xAxis, valAx.interval, drop)], labels: ss.map((s) => seriesLabels(s, nvHex)), fills };
	const axes = axisOpts(type, stacked, isCat(op.yAxis), ss, catAx, valAx, lineSeries);
	return { ok: true, drop, type, data, lineSeries, extras, opts: { ...common, ...axes, ...(displayBlanksAs ? { displayBlanksAs } : {}) } };
}

/* A line series keeps its own smoothing, markers and width (the library only has chart-wide options
   for them; chart-xml.ts patches each series). ECharts: smooth is true or a number above 0, symbols
   are off with symbol "none" or showSymbol false, and the line is 2 wide unless it says otherwise. */
function lineStyle(s: Rec): LineSeriesStyle {
	const w = rec(s.lineStyle).width;
	return {
		smooth: s.smooth === true || (typeof s.smooth === "number" && s.smooth > 0),
		marker: s.symbol !== "none" && s.showSymbol !== false,
		width: typeof w === "number" && isFinite(w) && w >= 0 ? w : 2,
	};
}

function axisStyleOpts(catAx: Rec, valAx: Rec): Opts {
	const cl = rec(catAx.axisLabel);
	const vl = rec(valAx.axisLabel);
	const cls = rec(rec(catAx.axisLine).lineStyle);
	const vls = rec(rec(valAx.axisLine).lineStyle);
	return {
		catAxisLineShow: rec(catAx.axisLine).show !== false && linePt(cls.width) > 0,
		valAxisLineShow: rec(valAx.axisLine).show !== false && linePt(vls.width) > 0,
		catAxisMajorTickMark: isObj(catAx.axisTick) && catAx.axisTick.show === false ? "none" : "out",
		valAxisMajorTickMark: isObj(valAx.axisTick) && valAx.axisTick.show === false ? "none" : "out",
		catAxisLabelPos: cl.show === false && isObj(catAx.axisLabel) ? "none" : undefined,
		catAxisLabelFontSize: cl.fontSize,
		valAxisLabelFontSize: vl.fontSize,
		catAxisLabelColor: nvHex(cl.color) || undefined,
		valAxisLabelColor: nvHex(vl.color) || undefined,
		catAxisLabelRotate: cl.rotate,
		catAxisLineColor: nvHex(cls.color) ?? AXIS_COLOR,
		valAxisLineColor: nvHex(vls.color) ?? AXIS_COLOR,
		catAxisLineSize: linePt(cls.width),
		valAxisLineSize: linePt(vls.width),
	};
}

function axisOpts(type: string, stacked: boolean, yCat: boolean, ss: Rec[], catAx: Rec, valAx: Rec, lines: readonly LineSeriesStyle[] | null): Opts {
	const s0 = rec(ss[0]);
	const lw = rec(s0.lineStyle).width;
	return {
		barDir: type === "bar" ? (yCat ? "bar" : "col") : undefined,
		/* Area charts need a value too: the library writes <c:grouping> for areaChart only when it is
		   "stacked", and a stacked area chart would export as overlapping areas without notice. */
		barGrouping: type === "bar" ? (stacked ? "stacked" : "clustered") : type === "area" ? (stacked ? "stacked" : "standard") : undefined,
		lineSmooth: lines ? lines.some((l) => l.smooth) : type !== "bar" && ss.some((s) => s.smooth),
		// splitLine belongs to the axis being split: valGridLine and catGridLine follow that
		valGridLine: gridLine(valAx, true),
		catGridLine: gridLine(catAx, false),
		// barWidth is the bar's share of the category; barGapWidthPct is the gap as a share of the bar
		barGapWidthPct: type === "bar" && s0.barWidth ? Math.max(0, Math.min(500, Math.round(100 / (parseFloat(str(s0.barWidth)) / 100) - 100))) : undefined,
		...axisNameOpts(catAx, valAx),
		...axisStyleOpts(catAx, valAx),
		valAxisMajorUnit: typeof valAx.interval === "number" ? valAx.interval : undefined,
		valAxisOrientation: valAx.inverse ? "maxMin" : undefined,
		...(lines
			? // Chart-wide values for a line chart: the first visible width, so the library writes a normal
				// line element that the per-series patch can adjust (it writes "no line" for a chart-wide 0)
				{ lineSize: lines.find((l) => l.width > 0)?.width ?? 0, lineDataSymbol: lines.some((l) => l.marker) ? "circle" : "none" }
			: type !== "bar"
				? { lineSize: lw !== null && lw !== undefined ? lw : 2, lineDataSymbol: s0.symbol === "none" ? "none" : "circle" }
				: {}),
		// Axis range: locked only when the option sets it, otherwise PowerPoint scales it
		valAxisMinVal: typeof valAx.min === "number" ? valAx.min : undefined,
		valAxisMaxVal: typeof valAx.max === "number" ? valAx.max : undefined,
	};
}
