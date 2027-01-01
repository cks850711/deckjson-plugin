/* ECharts option -> native PowerPoint chart (the export library's addChart). One way and only at
 * export: the option stays the single source of truth and is never written back. It answers the
 * same conditions as nativeChartOk() in the model, so a chart that can be ticked as native also
 * exports as native. Reasons and dropped settings are codes; the UI words for them belong to the
 * language packs. */
import { seriesList } from "../model/chart";
import { isNativeXy } from "../model/chart-xy";
import { solidHex } from "../model/css-color";
import { axisStep, dataNumber, degrees, fontPoints, lineWidth, PT_PER_PX, settingNumber, TEXT_PT, TITLE_PT } from "../model/option-number";
import { isObj, own, str, type Rec } from "../model/util";
import { valueAxisExtras, type AxisExtras, type ChartExtras } from "./chart-axes";
import { fitCategories, isCat } from "./chart-beyond";
import { bubbleLooks, bubblesOf, labelled, lostOfBubbles, sizeColumns, type Bubbles } from "./chart-bubble";
import { isCutOff } from "./chart-bubble-room";
import { bubbleScale } from "./chart-bubble-size";
import { areaFill, barFill, pieFill } from "./chart-fills";
import { chartFontOpts } from "./chart-fonts";
import { seriesLabels } from "./chart-labels";
import { chartLayout, legendOf, legendSide } from "./chart-layout";
import { lostSettings, type LossCode, type Report } from "./chart-losses";
import { isRing, pieTexts } from "./chart-pie";
import { sliceColors, seriesColors } from "./chart-palette";
import { radarChart } from "./chart-radar";
import { holeSize } from "./chart-pie-room";
import { areaLine, linePoints, type SeriesPoints } from "./chart-points";
import { scatterRows } from "./chart-scatter";
import { scatterLooks } from "./chart-scatter-look";
import { StandIns } from "./chart-see-through";
import { canvasStep, type AxisEnds, type Plotted } from "./chart-steps";
import { titleSide } from "./chart-title";
import { barsTurned, lineMoved, orientation, turnedAxes, type TurnedAxes } from "./chart-turned";
import { blanksAs, isBlank } from "./chart-values";
import { lineSeriesStyle, type LineSeriesStyle } from "./chart-xml";
import type { ExportLabels } from "./labels";
import type { Opts } from "./runs";

const UNSUPPORTED: Readonly<Record<string, true>> = {
	sankey: true, treemap: true, sunburst: true, gauge: true, graph: true, heatmap: true, candlestick: true,
	boxplot: true, funnel: true, parallel: true, themeRiver: true, tree: true, map: true, pictorialBar: true,
	custom: true, effectScatter: true,
};

export interface ChartSeriesData {
	name: unknown;
	labels?: unknown[];
	values: unknown[];
	/** Only in a bubble chart. */
	sizes?: unknown[];
}

export type NativeMapResult =
	| { ok: false; reason: string; seriesType?: string }
	| { ok: true; type: string; data: ChartSeriesData[]; opts: Opts; drop: LossCode[]; lineSeries: readonly LineSeriesStyle[] | null; extras: ChartExtras };

/** The size of the chart element in px. */
interface ChartSize {
	readonly w: number;
	readonly h: number;
}
const USUAL_SIZE: ChartSize = { w: 480, h: 320 };

const rec = (v: unknown): Rec => (isObj(v) ? v : {});

/** srgbClr takes six digits only; the canvas takes any form of a CSS color. See-through ones: chart-see-through.ts. */
export const nvHex = (c: unknown): string | null => (typeof c === "string" ? solidHex(c) : null);

const nvNum = (v: unknown): unknown => (isObj(v) ? (Array.isArray(v) ? (v as unknown[])[1] : v.value) : v);
/** A value of the chart: null where the canvas draws nothing. */
const pointValue = (v: unknown): number | null => dataNumber(nvNum(v));

/* What ECharts draws when the option says nothing. */
const [GRID_COLOR, AXIS_COLOR] = ["E0E6F1", "6E7079"];
const linePt = (width: unknown): number => lineWidth(width, 1, 1 / PT_PER_PX) * PT_PER_PX;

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

const LABEL_POS: Readonly<Record<string, string>> = { top: "t", inside: "ctr", insideTop: "inEnd", insideBottom: "inBase", outside: "outEnd", center: "ctr" };
type PlaceOf = (position: unknown) => string | undefined;
/** The label of a point can stand at each of its sides; one inside a bar has no counterpart there. */
const POINT_POS: Readonly<Record<string, string>> = { top: "t", bottom: "b", left: "l", right: "r", inside: "ctr", insideTop: "ctr", insideBottom: "ctr" };
const placeAt = (ss: readonly Rec[]): PlaceOf => (p) => own(POINT_POS, p ?? (ss[0]?.type === "line" ? "top" : "inside"));
const SWAPPED: Readonly<Record<string, string>> = { insideTop: "insideBottom", insideBottom: "insideTop" };
/** The place of a label for a position of the option. Stacked bars may not have theirs outside: [MS-OI29500] on
 *  dLblPos allows ctr, inEnd and inBase there, and the library lets outEnd through. Bars that hang down have their end
 *  at the bottom. */
const placeIn = (stackedBars: boolean, hanging: boolean): PlaceOf => (p) => (stackedBars && p === "outside" ? "inEnd" : own(LABEL_POS, hanging ? (own(SWAPPED, p) ?? p) : p));
const TITLE_ALIGN: Readonly<Record<string, string>> = { left: "left", center: "center", right: "right" };

function titleOpts(op: Rec): Opts {
	const ti = isObj(op.title) && !Array.isArray(op.title) ? op.title : null;
	if (!ti || !ti.text) return { showTitle: false };
	const ts = rec(ti.textStyle);
	return {
		showTitle: true,
		title: str(ti.text),
		titleAlign: own(TITLE_ALIGN, ti.left) || (titleSide(ti) ? "left" : "center"),
		...(nvHex(ts.color) ? { titleColor: nvHex(ts.color) } : {}),
		titleFontSize: fontPoints(ts.fontSize) ?? TITLE_PT,
	};
}

/* Everything that can be fixed is fixed: fonts and colors are not left to the target theme. Text sizes are always
   written: the library's own default is 12 pt, a third more than the canvas draws, and the room for the legend and
   the names is computed from them. */
function commonOpts(op: Rec, ss: Rec[], placeOf: PlaceOf): Opts {
	const flat = !isCat(op.xAxis) && isCat(op.yAxis);
	const lg = legendOf(op);
	const legendOn = isObj(op.legend) && lg.show !== false;
	const lb0 = rec(ss[0]?.label);
	const lts = rec(lg.textStyle);
	return {
		showLegend: legendOn,
		legendPos: legendSide(lg),
		chartColors: seriesColors(op, ss, nvHex),
		showValue: ss.some((s) => isObj(s.label) && s.label.show),
		dataLabelFontSize: fontPoints(lb0.fontSize) ?? TEXT_PT,
		dataLabelColor: nvHex(lb0.color) || undefined,
		dataLabelPosition: placeOf(lb0.position),
		legendFontSize: fontPoints(lts.fontSize) ?? TEXT_PT,
		legendColor: nvHex(lts.color) || undefined,
		...(typeof op.backgroundColor === "string" && nvHex(op.backgroundColor) ? { chartArea: { fill: { color: nvHex(op.backgroundColor) } } } : {}),
		...titleOpts(op),
		...chartFontOpts(op, ss, rec(flat ? op.yAxis : op.xAxis), rec(flat ? op.xAxis : op.yAxis)),
	};
}

function pieChart(op: Rec, ss: Rec[], common: Opts, labels: ExportLabels, drop: LossCode[], size: ChartSize | undefined, standIns: StandIns): NativeMapResult {
	const s0 = rec(ss[0]);
	const raw = Array.isArray(s0.data) ? (s0.data as unknown[]) : [];
	if (!raw.length) return { ok: false, reason: "emptyData" };
	const d = raw.map((v, i) => ({ name: (isObj(v) && v.name) || labels.item(i + 1), value: pointValue(v) }));
	const ring = isRing(s0);
	const start = settingNumber(s0.startAngle);
	// A slice takes from the pie what it does not set itself
	const solid = raw.map((d) => opacityOf({ ...rec(s0.itemStyle), ...rec(rec(d).itemStyle) }));
	const fill = pieFill(s0, raw, nvHex);
	const slices = (fill.slices ?? []).map((b, i) => b && { ...b, color: standIns.fade(b.color, solid[i] ?? 1) });
	return {
		ok: true,
		drop,
		lineSeries: null,
		extras: { axes: [], labels: [seriesLabels(s0, nvHex)], fills: [{ ...fill, slices }], pieTexts: pieTexts(s0) },
		type: ring ? "doughnut" : "pie",
		data: [{ name: s0.name || labels.series(1), labels: d.map((x) => x.name), values: d.map((x) => x.value) }],
		opts: {
			...common,
			// The format takes 0 to 360 only
			...(start === undefined ? {} : { firstSliceAng: (((90 - start) % 360) + 360) % 360 }),
			// Pie colors are per item, not per series
			chartColors: sliceColors(op, s0, raw, nvHex).map((c, i) => standIns.fade(c, solid[i] ?? 1)),
			...(ring ? { holeSize: holeSize(s0, size) } : {}),
		},
	};
}

/** Puts a setting that is lost on the list, once. */
const reporter = (drop: LossCode[]): Report => (code) => {
	if (!drop.includes(code)) drop.push(code);
};

/** The extras of a value axis; what they cannot hold goes on the list of lost settings. Minor grid lines need the step
 *  of the axis: the one of the option, or else the one the canvas picks. */
function valueAxis(op: Rec, key: "xAxis" | "yAxis", drop: LossCode[], plotted: Pick<Plotted, "values"> & Partial<Plotted>): AxisExtras {
	const ax = rec(op[key]);
	const there = { stacked: false, unstacked: false, area: false, min: settingNumber(ax.min), max: settingNumber(ax.max), ...plotted };
	return valueAxisExtras(op[key], (parts) => axisStep(ax.interval) ?? canvasStep(op, key, parts, there), nvHex, reporter(drop));
}

/* Written only when the option has a step, or minor grid lines need one: a fixed unit no longer follows the numbers
   when someone changes them in PowerPoint. */
const majorUnit = (ax: Rec, x: AxisExtras): number | undefined => axisStep(ax.interval) ?? x.step ?? undefined;

function scatterChart(op: Rec, ss: Rec[], common: Opts, labels: ExportLabels, drop: LossCode[]): NativeMapResult {
	const { x, ys, spans } = scatterRows(ss);
	if (ys.every((y) => y.every(isBlank))) return { ok: false, reason: "scatterData" };
	const axes = [valueAxis(op, "xAxis", drop, { values: [x] }), valueAxis(op, "yAxis", drop, { values: ys })] as const;
	const turned = turnedAxes(op, "xAxis", "scatter");
	const joined = ss.map((s) => s.type === "line");
	const blanks = blanksAs("line", ss.filter((_s, i) => joined[i]), ys.filter((_y, i) => joined[i]), reporter(drop));
	return {
		ok: true,
		drop,
		lineSeries: null,
		extras: { axes, turned, labels: ss.map((s) => seriesLabels(s, nvHex)), rows: spans, looks: scatterLooks(op, ss, nvHex) },
		type: "scatter",
		data: [{ name: "X", values: x }, ...ss.map((s, i) => ({ name: s.name || labels.series(i + 1), values: ys[i] ?? [] }))],
		opts: { ...common, ...scatterAxisOpts(rec(op.xAxis), rec(op.yAxis), axes), ...(blanks ? { displayBlanksAs: blanks } : {}) },
	};
}

/** The place of the label of a bubble: in its middle unless the option says otherwise. */
const placeOnBubble: PlaceOf = (p) => own(POINT_POS, p ?? "inside");

/** A bubble chart (chart-bubble.ts). Its plot area and the ends of its axes are those of the canvas. */
function bubbleChart(op: Rec, ss: Rec[], { most, plot }: Bubbles, labels: ExportLabels, { w, h }: ChartSize): NativeMapResult {
	const { x, ys, spans } = scatterRows(ss);
	if (ys.every((y) => y.every(isBlank))) return { ok: false, reason: "scatterData" };
	const drop = lostOfBubbles(op, ss, nvHex, placeOnBubble);
	const withEnds = (ax: unknown, ends: AxisEnds | null): Rec => ({ ...(Array.isArray(ax) ? {} : rec(ax)), ...ends });
	const [xAxis, yAxis] = [withEnds(op.xAxis, plot.x), withEnds(op.yAxis, plot.y)];
	const known = { ...op, xAxis: Array.isArray(op.xAxis) ? op.xAxis : xAxis, yAxis: Array.isArray(op.yAxis) ? op.yAxis : yAxis };
	const axes = [valueAxis(known, "xAxis", drop, { values: [x] }), valueAxis(known, "yAxis", drop, { values: ys })] as const;
	const turned = turnedAxes(op, "xAxis", "scatter");
	const sizes = sizeColumns(ss, x.length, spans);
	const data = [{ name: "X", values: x }, ...ss.map((s, i) => ({ name: s.name || labels.series(i + 1), values: ys[i] ?? [], sizes: sizes[i] ?? [] }))];
	const opts = { ...commonOpts(op, ss, placeOnBubble), ...scatterAxisOpts(xAxis, yAxis, axes), dataLabelFormatCode: "General" };
	const layout = chartLayout({ w, h, option: op, type: "bubble", data, opts, turned, area: plot.area });
	if (isCutOff(ss, { w: layout.plot.w * w, h: layout.plot.h * h }, plot)) drop.push("bubbleCut");
	const bubbles = { scale: bubbleScale(op, most, { w, h }, reporter(drop)), looks: bubbleLooks(op, ss, nvHex) };
	const extras = { axes, turned, labels: labelled(ss).map((s) => seriesLabels(s, nvHex)), rows: spans, bubbles, layout };
	return { ok: true, drop, lineSeries: null, extras, type: "bubble", data, opts };
}

/** Both axes of a scatter chart are value axes; the library calls the x axis the category axis here too. */
function scatterAxisOpts(x: Rec, y: Rec, [xExtra, yExtra]: readonly [AxisExtras, AxisExtras]): Opts {
	return {
		// No line from point to point: a series that has one gets it later (chart-scatter-look.ts)
		lineSize: 0,
		catGridLine: gridLine(x, true),
		valGridLine: gridLine(y, true),
		...axisNameOpts(x, y),
		...axisStyleOpts(x, y),
		catAxisMinVal: settingNumber(x.min),
		valAxisMinVal: settingNumber(y.min),
		catAxisMaxVal: settingNumber(x.max),
		valAxisMaxVal: settingNumber(y.max),
		catAxisMajorUnit: majorUnit(x, xExtra),
		valAxisMajorUnit: majorUnit(y, yExtra),
		catAxisOrientation: orientation(x),
		valAxisOrientation: orientation(y),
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
		catAxisTitleFontSize: fontPoints(cn.fontSize) ?? TEXT_PT,
		valAxisTitleFontSize: fontPoints(vn.fontSize) ?? TEXT_PT,
		catAxisTitleColor: nvHex(cn.color) || undefined,
		valAxisTitleColor: nvHex(vn.color) || undefined,
	};
}

/** How solid the bars, slices or points of a style are, or a line: from 0 to 1. */
const opacityOf = (style: unknown): number => Math.max(0, Math.min(1, settingNumber(rec(style).opacity) ?? 1));

/** Whether the option maps to a native chart, and the mapping: `{ ok, type, data, opts, drop }`. Only the hole of some
 *  doughnuts, the scale of bubbles and the place of a radar depend on the size. */
export function nativeMap(option: unknown, labels: ExportLabels, size?: ChartSize): NativeMapResult {
	if (!isObj(option)) return { ok: false, reason: "notObject" };
	const taken = StandIns.take(option);
	const map = mapOption(taken.option, labels, size, taken.standIns);
	return map.ok && taken.standIns.real.size ? { ...map, extras: { ...map.extras, seeThrough: taken.standIns.real } } : map;
}

function mapOption(option: Rec, labels: ExportLabels, size: ChartSize | undefined, standIns: StandIns): NativeMapResult {
	const all = seriesList(option.series).filter(isObj);
	const s0 = all[0];
	if (!s0) return { ok: false, reason: "noSeries" };
	const bad = all.find((s) => own(UNSUPPORTED, s.type));
	if (bad) return { ok: false, reason: "unsupported", seriesType: String(bad.type) };
	const xy = isNativeXy(option, all);
	if (!xy && all.some((s) => s.type !== s0.type)) return { ok: false, reason: "mixedTypes" };
	if (s0.type === "radar") return radarChart(option, all, labels, size ?? USUAL_SIZE, { common: commonOpts, axisStyle: axisStyleOpts, grid: gridLine, hex: nvHex });
	const bubbles = xy ? bubblesOf(option, all, size ?? USUAL_SIZE) : null;
	if (bubbles) return bubbleChart(option, all, bubbles, labels, size ?? USUAL_SIZE);
	const { op, ss, lost } = !xy && (s0.type === "bar" || s0.type === "line") ? fitCategories(option, all) : { op: option, ss: all, lost: false };
	const placeOf = xy ? placeAt(ss) : placeIn(s0.type === "bar" && ss.some((s) => s.stack), isCat(op.xAxis) && barsTurned(op, s0.type, false));
	const drop = lostSettings(op, ss, nvHex, placeOf);
	if (lost) drop.push("extraData");
	const common = commonOpts(op, ss, placeOf);
	if (s0.type === "pie") return pieChart(op, ss, common, labels, drop, size, standIns);
	if (xy) return scatterChart(op, ss, common, labels, drop);
	return categoryChart(op, ss, common, labels, drop, standIns);
}

function categoryChart(op: Rec, ss: Rec[], common: Opts, labels: ExportLabels, drop: LossCode[], standIns: StandIns): NativeMapResult {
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
		// A text that is no number has always been 0 here, though the canvas leaves it out
		values: (Array.isArray(s.data) ? (s.data as unknown[]) : []).map((v) => pointValue(v) ?? (isBlank(nvNum(v)) ? null : 0)),
	}));
	const displayBlanksAs = blanksAs(type, ss, data.map((d) => d.values), reporter(drop));
	const lineSeries = type === "line" ? ss.map(lineSeriesStyle) : null;
	/** The colors of the bars or points of a series, as solid as its item style says. */
	const faded = (s: Rec) => (c: unknown): string | null => {
		const hex = nvHex(c);
		return hex && standIns.fade(hex, opacityOf(s.itemStyle));
	};
	const colors = seriesColors(op, ss, nvHex);
	// The color of a series is that of its bars, or of its line; its points then need their own
	const chartColors = type === "area" ? colors : colors.map((c, i) => standIns.fade(c, opacityOf(type === "bar" ? ss[i]?.itemStyle : ss[i]?.lineStyle)));
	const pointsOf = (s: Rec, i: number): SeriesPoints => {
		const seen = [s.itemStyle, s.lineStyle].some((st) => opacityOf(st) < 1);
		return linePoints(s, cats.length, faded(s), seen ? { point: faded(s)(colors[i]) ?? "", inside: faded(s)("FFFFFF") ?? "" } : undefined);
	};
	const fills = type === "line" ? [] : ss.map((s) => (type === "bar" ? barFill(s, faded(s)) : areaFill(s, nvHex)));
	const val = valueAxis(op, xCat ? "yAxis" : "xAxis", drop, { values: data.map((d) => d.values), stacked: stacked && type !== "line", unstacked: stacked && type === "line", area: type === "area" });
	const points = type === "bar" ? undefined : ss.map((s, i) => (type === "area" ? areaLine(s, nvHex) : pointsOf(s, i)));
	const turned = categoryTurned(op, xCat, type, catAx, drop);
	const extras = { axes: [null, val], turned, labels: ss.map((s) => seriesLabels(s, nvHex)), fills, points };
	const axes = { ...axisOpts(type, stacked, isCat(op.yAxis), ss, catAx, valAx, lineSeries), valAxisMajorUnit: majorUnit(valAx, val) };
	return { ok: true, drop, type, data, lineSeries, extras, opts: { ...common, chartColors, ...axes, ...(displayBlanksAs ? { displayBlanksAs } : {}) } };
}

function categoryTurned(op: Rec, xCat: boolean, type: string, catAx: Rec, drop: LossCode[]): TurnedAxes | null {
	const turned = turnedAxes(op, xCat ? "xAxis" : "yAxis", type);
	if (lineMoved(catAx, turned)) reporter(drop)("axisLineEdge");
	return turned;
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
		catAxisLabelFontSize: fontPoints(cl.fontSize) ?? TEXT_PT,
		valAxisLabelFontSize: fontPoints(vl.fontSize) ?? TEXT_PT,
		catAxisLabelColor: nvHex(cl.color) || undefined,
		valAxisLabelColor: nvHex(vl.color) || undefined,
		catAxisLabelRotate: degrees(cl.rotate),
		catAxisLineColor: nvHex(cls.color) ?? AXIS_COLOR,
		valAxisLineColor: nvHex(vls.color) ?? AXIS_COLOR,
		catAxisLineSize: linePt(cls.width),
		valAxisLineSize: linePt(vls.width),
	};
}

function axisOpts(type: string, stacked: boolean, yCat: boolean, ss: Rec[], catAx: Rec, valAx: Rec, lines: readonly LineSeriesStyle[] | null): Opts {
	const s0 = rec(ss[0]);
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
		catAxisOrientation: orientation(catAx),
		valAxisOrientation: orientation(valAx),
		...(lines
			? // Chart-wide values for a line chart: the first visible width, so the library writes a normal
				// line element that the per-series patch can adjust (it writes "no line" for a chart-wide 0)
				{ lineSize: lines.find((l) => l.width > 0)?.width ?? 0, lineDataSymbol: lines.some((l) => l.marker) ? "circle" : "none" }
			: type !== "bar"
				? { lineSize: lineWidth(rec(s0.lineStyle).width, 2), lineDataSymbol: s0.symbol === "none" ? "none" : "circle" }
				: {}),
		// Axis range: locked only when the option sets it, otherwise PowerPoint scales it
		valAxisMinVal: settingNumber(valAx.min),
		valAxisMaxVal: settingNumber(valAx.max),
	};
}
