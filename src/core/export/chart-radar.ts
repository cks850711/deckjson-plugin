/* Native radar charts (X28). ECharts 5.5.1 goes round against the clock, PowerPoint with it, and there the first spoke is
 * always straight up. The canvas decides: the spokes are written, in the chart and in its sheet, in the order in which
 * PowerPoint has to have them to put each where the canvas has it. PowerPoint has one scale for all spokes; a chart
 * without one, or without a spoke straight up, is no native chart (radarRefusal() in the model).
 *
 * A native radar chart is either filled or not. As soon as one shape is filled the chart is, and the others get no fill;
 * points are drawn only in one that is not filled. The export library writes one style for all shapes, and an element
 * into each that the format does not have there, so all that is patched in the finished part. */
import { fullShape, isBeyond, markName, radarParts, radarRefusal, sharedScale, turnOf, valuesOf, type RadarParts, type RadarScale } from "../model/chart-radar";
import { dataNumber, lineWidth, PT_PER_PX, settingNumber } from "../model/option-number";
import { isObj, own, text, type Rec } from "../model/util";
import { borderOf, DASH, lineXml, type Border } from "./chart-fills";
import { seriesLabels } from "./chart-labels";
import { chartLayout, type Place } from "./chart-layout";
import { lostColor, lostSettings, type LossCode, type Report } from "./chart-losses";
import { sliceColors } from "./chart-palette";
import { lookOf, pointLost } from "./chart-points";
import { markerXml, type DotLook } from "./chart-scatter-look";
import type { ExportLabels } from "./labels";
import type { NativeMapResult } from "./native-chart";
import type { Opts } from "./runs";

type Hex = (c: unknown) => string | null;
type PlaceOf = (position: unknown) => string | undefined;
interface Size {
	readonly w: number;
	readonly h: number;
}
/** What native-chart.ts does for all kinds of charts. */
interface Shared {
	readonly common: (op: Rec, ss: Rec[], placeOf: PlaceOf) => Opts;
	readonly axisStyle: (catAx: Rec, valAx: Rec) => Opts;
	readonly grid: (ax: Rec, on: boolean) => Opts;
	readonly hex: Hex;
}

/** What one shape looks like. */
interface ShapeLook {
	readonly line: Border | null;
	/** From 0 to 1, as for the fill. */
	readonly opacity: number;
	readonly fill: { readonly color: string; readonly opacity: number } | null;
	readonly dot: DotLook;
}

/** What the finished chart part gets. */
export interface RadarLooks {
	readonly filled: boolean;
	readonly looks: readonly ShapeLook[];
	/** Whether any label is shown. */
	readonly labels: boolean;
	/** Whether a value is missing: the canvas draws that point in the middle. */
	readonly blanks: boolean;
}

const rec = (v: unknown): Rec => (isObj(v) && !Array.isArray(v) ? v : {});
const without = (o: Rec, ...keys: string[]): Rec => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
const share = (v: unknown, usual: number): number => Math.max(0, Math.min(1, settingNumber(v) ?? usual));

/* What ECharts draws when the option says nothing. */
const [SPOKE, SYMBOL, SYMBOL_PX, LINE_PX, FILL] = ["#bbb", "circle", 8, 2, 0.7];

function lookOfShape(x: Rec, color: string, hex: Hex): ShapeLook {
	const [line, item, area] = [rec(x.lineStyle), rec(x.itemStyle), rec(x.areaStyle)];
	const px = lineWidth(line.width, LINE_PX, 1 / PT_PER_PX);
	return {
		line: px > 0 ? { color: hex(line.color) ?? color, px, dash: own(DASH, line.type) ?? "solid" } : null,
		opacity: share(line.opacity, 1),
		fill: x.areaStyle ? { color: hex(area.color) ?? color, opacity: share(area.opacity, FILL) } : null,
		dot: { ...lookOf(x.symbol ?? SYMBOL, x.symbolSize ?? SYMBOL_PX), color, opacity: share(item.opacity, 1), border: borderOf(item, hex) },
	};
}

/** A position of the option in px: a number, a percentage of `total`, or a word for one end or the middle. */
function pxOf(v: unknown, total: number): number {
	const word = own({ center: 50, middle: 50, left: 0, top: 0, right: 100, bottom: 100 }, v);
	const n = word ?? parseFloat(text(v));
	return word !== undefined || (typeof v === "string" && v.trim().endsWith("%")) ? (n * total) / 100 : n;
}

/** The square around the outermost ring on the canvas, in shares of the chart. PowerPoint draws that ring as large as its
 *  plot area allows. */
function ringArea(radar: Rec, { w, h }: Size): Place {
	const center = Array.isArray(radar.center) ? (radar.center as unknown[]) : ["50%", "50%"];
	const [cx, cy] = [pxOf(center[0], w), pxOf(center[1], h)];
	const outer = Array.isArray(radar.radius) ? (radar.radius as unknown[])[1] : radar.radius;
	const r = Math.min(pxOf(outer ?? "75%", Math.min(w, h) / 2), cx, w - cx, cy, h - cy);
	return r > 0 ? { x: (cx - r) / w, y: (cy - r) / h, w: (2 * r) / w, h: (2 * r) / h } : { x: 0.1, y: 0.1, w: 0.8, h: 0.8 };
}

/** The distance of the rings: on the canvas, with both ends set, they always divide the scale evenly. */
const ringStep = (radar: Rec, { min, max }: RadarScale): number => Number(((max - min) / Math.max(1, Math.round(settingNumber(radar.splitNumber) ?? 5))).toPrecision(12));

/** The radar as the two axes of a native chart. */
function asAxes(radar: Rec, names: string[], { min, max }: RadarScale): { cat: Rec; val: Rec } {
	const line = rec(radar.axisLine);
	const axisLine = { ...line, lineStyle: { color: SPOKE, ...rec(line.lineStyle) } };
	const name = rec(radar.axisName ?? radar.name);
	return {
		cat: { type: "category", data: names, axisLabel: { color: axisLine.lineStyle.color, ...without({ ...name, ...rec(name.textStyle) }, "formatter") }, axisLine },
		val: { type: "value", min, max, axisLine, axisLabel: { show: false, color: axisLine.lineStyle.color, ...rec(radar.axisLabel) }, splitLine: rec(radar.splitLine), axisTick: { show: false, ...rec(radar.axisTick) } },
	};
}

/** The names of the spokes, as the canvas shows them. */
function namesOf({ radar, marks }: RadarParts): string[] {
	const { formatter } = rec(radar.axisName ?? radar.name);
	return marks.map((m) => (typeof formatter === "string" ? formatter.replace("{value}", () => markName(m)) : markName(m)));
}

const placeOf: PlaceOf = () => "t";

/** What a native radar chart cannot keep. */
function lostOf(op: Rec, p: RadarParts, full: readonly Rec[], filled: boolean, hex: Hex): Set<LossCode> {
	const { radar, marks, s } = p;
	const plain = full.map((x) => ({ ...without(x, "data", "value", "lineStyle", "areaStyle"), type: "radar", colorBy: "series", itemStyle: without(rec(x.itemStyle), "opacity", "borderRadius") }));
	const found = new Set(lostSettings(op, plain, hex, placeOf));
	const lost: Report = (code) => void found.add(code);
	for (const x of full) {
		for (const st of [rec(x.lineStyle), rec(x.areaStyle)]) {
			lostColor(st.color, hex, lost);
			if (Number(st.shadowBlur) > 0) lost("shadow");
		}
		const [symbol, size] = [x.symbol ?? SYMBOL, x.symbolSize ?? SYMBOL_PX];
		const { shape, size: resized } = pointLost(symbol, size);
		const seen = lookOf(symbol, size).symbol !== "none";
		if (filled && seen) lost("radarPoints");
		if (!filled && seen && shape) lost("symbolShape");
		if (!filled && seen && resized) lost("symbolSize");
		const label = rec(x.label);
		if (label.show && ![undefined, null, "top", "outside"].includes(label.position as string | undefined)) lost("labelPosition");
	}
	if (rec(radar.splitArea).show !== false) lost("radarArea");
	if (radar.shape === "circle") lost("radarCircle");
	if (rec(radar.axisLabel).show) lost("radarNumbers");
	if (Array.isArray(radar.radius) && pxOf((radar.radius as unknown[])[0], 100) > 0) lost("radarHole");
	if (marks.some((m) => m.color)) lost("radarNames");
	if (s.emphasis) lost("emphasis");
	const low = sharedScale(marks)?.min ?? 0;
	if (p.shapes.some((x) => marks.some((m, i) => isBeyond(m, valuesOf(x)[i]) || (low !== 0 && dataNumber(valuesOf(x)[i]) === null)))) lost("radarRange");
	return found;
}

/** A radar chart as a native chart, or why it is none. */
export function radarChart(op: Rec, ss: Rec[], labels: ExportLabels, size: Size, { common, axisStyle, grid, hex }: Shared): NativeMapResult {
	const why = radarRefusal(op, ss);
	const p = radarParts(op, ss);
	const scale = p && sharedScale(p.marks);
	if (why || !p || !scale) return { ok: false, reason: why ?? "radarOther" };
	const { radar, marks, s, shapes } = p;
	const n = marks.length;
	const turn = turnOf(radar, n) ?? 0;
	// The spokes of the canvas with the clock, from the one straight up
	const order = Array.from({ length: n }, (_v, i) => (2 * n - turn - i) % n);
	const inOrder = <T>(list: readonly T[]): T[] => order.map((i) => list[i] as T);
	const { cat, val } = asAxes(radar, inOrder(namesOf(p)), scale);
	const known = { ...op, xAxis: cat, yAxis: val };
	const full = shapes.map((x) => fullShape(s, x));
	const colors = sliceColors(op, { colorBy: "data", ...s }, shapes, hex);
	const looks = full.map((x, i) => lookOfShape(x, colors[i] ?? "", hex));
	const filled = looks.some((x) => x.fill);
	const lost = lostOf(known, p, full, filled, hex);
	const values = shapes.map((x) => inOrder(marks.map((_m, i) => dataNumber(valuesOf(x)[i]))));
	const data = full.map((x, i) => ({ name: x.name || labels.series(i + 1), labels: cat.data as unknown[], values: values[i] ?? [] }));
	const named = rec(cat.axisLabel).show !== false;
	// A point without a value has no number to show, and on the canvas a shape without points has no labels
	const shown = full.map((x, i) => seriesLabels({ label: x.symbol === "none" ? undefined : x.label, data: (values[i] ?? []).map((v) => (v === null ? { label: { show: false } } : v)) }, hex));
	const opts = {
		...common(known, full, placeOf),
		showValue: shown.some((l) => l.show),
		...axisStyle(cat, val),
		chartColors: colors,
		radarStyle: filled ? "filled" : "marker",
		displayBlanksAs: "gap",
		catGridLine: { style: "none" },
		valGridLine: grid(val, true),
		catAxisMajorTickMark: "none",
		catAxisLabelPos: named ? "nextTo" : "none",
		valAxisMinVal: scale.min,
		valAxisMaxVal: scale.max,
		valAxisMajorUnit: ringStep(radar, scale),
	};
	const layout = chartLayout({ ...size, option: without(op, "xAxis", "yAxis"), type: "radar", data, opts, area: ringArea(radar, size) });
	const looked = { filled, looks, labels: opts.showValue, blanks: values.some((list) => list.includes(null)) };
	const axes = [null, { hideLabels: rec(val.axisLabel).show === false, minor: null, step: null }];
	return { ok: true, drop: [...lost], lineSeries: null, type: "radar", data, opts, extras: { axes, labels: shown, layout, radar: looked } };
}

const alphaOf = (opacity: number): string => (opacity < 1 ? `<a:alpha val="${Math.round(opacity * 100000)}"/>` : "");

function shapeXml({ line, opacity, fill }: ShapeLook, filled: boolean): string {
	const alpha = fill ? alphaOf(fill.opacity) : "";
	const inside = fill ? `<a:solidFill><a:srgbClr val="${fill.color}"${alpha ? `>${alpha}</a:srgbClr>` : "/>"}</a:solidFill>` : filled ? "<a:noFill/>" : "";
	return `<c:spPr>${inside}${line ? lineXml(line, alphaOf(opacity)) : "<a:ln><a:noFill/></a:ln>"}<a:effectLst/></c:spPr>`;
}

/** The part of a radar chart with the look of each shape, in order. */
export function patchRadar(xml: string, { filled, looks, labels, blanks }: RadarLooks): string {
	// The library gives labels to the chart only. Those of a series have no lines that lead to them in this kind of chart
	const group = labels ? (/<c:dLbls>[\s\S]*?<\/c:dLbls>/.exec(xml.slice(xml.lastIndexOf("</c:ser>")))?.[0] ?? "").replace(/\s*<c:showLeaderLines\b[^>]*\/>/, "") : "";
	let i = 0;
	const out = xml.replace(/<c:ser>[\s\S]*?<\/c:ser>/g, (ser) => {
		const look = looks[i++];
		if (!look) return ser;
		return ser
			.replace(/\s*<c:invertIfNegative\b[^>]*\/>/, "")
			.replace(/<c:spPr>[\s\S]*?<\/c:spPr>/, () => shapeXml(look, filled))
			.replace(/<c:marker>[\s\S]*?<\/c:marker>/, () => (filled ? "" : markerXml(look.dot)))
			.replace(/<c:cat>/, () => `${group}<c:cat>`)
			// One level of names, as PowerPoint writes it
			.replace(/<(\/?)c:multiLvlStr(Ref|Cache)>/g, "<$1c:str$2>")
			.replace(/<\/?c:lvl>/g, "");
	});
	return blanks ? out.replace(/(<c:dispBlanksAs val=")\w+/, "$1zero") : out;
}
