/* The data points of native line charts and the lines of native area charts (X15). The export library has one
 * shape and size for the points of all series, and no line for an area at all, so both are written into the
 * finished chart part. What the canvas draws is what ECharts 5.5.1 makes of the option (visual/symbol.js,
 * util/symbol.js, chart/helper/Symbol.js). */
import { px2emu } from "../model/constants";
import { lineWidth, PT_PER_PX, settingNumber } from "../model/option-number";
import { isObj, own, type Rec } from "../model/util";
import { borderOf, DASH, lineXml, type Border } from "./chart-fills";

/** What one data point looks like. */
export interface PointLook {
	/** The symbol of the format, "none" for no point. */
	readonly symbol: string;
	/** In points, a whole number. */
	readonly size: number;
	/** White inside, with an outline in the color of the series. */
	readonly hollow: boolean;
}

export interface LinePoints {
	readonly look: PointLook;
	/** The outline of the points that are not hollow. */
	readonly border: Border | null;
	/** Points that differ from their series. */
	readonly points: ReadonlyArray<PointLook & { readonly index: number }>;
	/** Six hex digits for the points, and for the inside of hollow ones, when they are not those of the line. */
	readonly colors?: { readonly point: string; readonly inside: string };
}

/** The line of an area; no color is the one of the series. */
export interface AreaLine {
	readonly color: string | null;
	readonly px: number;
	readonly dash: string;
	/** From 0 to 1. */
	readonly opacity: number;
}

/** What each series gets, in order: all of one chart are of one kind. */
export type SeriesPoints = { readonly line: LinePoints } | { readonly area: AreaLine };

type Hex = (c: unknown) => string | null;
const rec = (v: unknown): Rec => (isObj(v) ? v : {});

/* The symbols of ECharts. The format has none for a rounded square, a pin and an arrow: they get the closest one. */
const SHAPES: Readonly<Record<string, string>> = { circle: "circle", rect: "square", square: "square", roundRect: "square", triangle: "triangle", diamond: "diamond", line: "dash", pin: "circle", arrow: "triangle", none: "none" };
/* The format counts the size of a point in whole points, from 2 to 72 (ST_MarkerSize). */
const [LEAST, MOST] = [2, 72];
/** What ECharts draws when a line series says nothing: hollow circles, 4 px wide. */
const [SYMBOL, SIZE_PX] = ["emptyCircle", 4];
/** The outline of a hollow symbol, whatever the option says about borders. */
export const HOLLOW_PX = 2;
/** The line along an area when the option gives no width. */
const AREA_PX = 2;

/** The larger one of width and height, read as ECharts reads them: anything that is no number is 0. */
function sizeOf(v: unknown): number {
	const n = (x: unknown): number => Math.abs(Number(x)) || 0;
	return Array.isArray(v) ? Math.max(n(v[0]), n(v[1])) : n(v);
}

/** The shape of a symbol: "emptyRect" is a hollow "rect", and a name ECharts does not know a square. */
function shapeOf(symbol: string): { shape: string; hollow: boolean } {
	const empty = symbol.startsWith("empty");
	const name = empty ? symbol.charAt(5).toLowerCase() + symbol.slice(6) : symbol;
	if (/^(?:image|path):\/\//.test(name)) return { shape: "circle", hollow: false };
	const shape = own(SHAPES, name) ?? "square";
	return { shape, hollow: empty && shape !== "dash" };
}

export function lookOf(symbol: unknown, symbolSize: unknown): PointLook {
	const { shape, hollow } = shapeOf(typeof symbol === "string" && symbol ? symbol : "circle");
	const px = sizeOf(symbolSize);
	return { symbol: px > 0 ? shape : "none", size: Math.max(LEAST, Math.min(MOST, Math.round(px * PT_PER_PX))), hollow };
}

const KEPT = new Set(["circle", "square", "triangle", "diamond", "none"]);

/** Whether the format has no symbol like this one, or none of its size and proportions. */
export function pointLost(symbol: unknown, symbolSize: unknown): { shape: boolean; size: boolean } {
	const name = typeof symbol === "string" && symbol ? symbol : "circle";
	const look = lookOf(name, symbolSize);
	const plain = name.startsWith("empty") ? name.charAt(5).toLowerCase() + name.slice(6) : name;
	const [w, h] = Array.isArray(symbolSize) ? [sizeOf(symbolSize[0]), sizeOf(symbolSize[1])] : [sizeOf(symbolSize), sizeOf(symbolSize)];
	const pt = Math.round(Math.max(w, h) * PT_PER_PX);
	return look.symbol === "none" ? { shape: false, size: false } : { shape: plain !== "rect" && !KEPT.has(plain), size: w !== h || pt < LEAST || pt > MOST };
}

const same = (a: PointLook, b: PointLook): boolean => a.symbol === b.symbol && (a.symbol === "none" || (a.size === b.size && a.hollow === b.hollow));

/** The points of a series of a line chart; `count` is how many categories there are. */
export function linePoints(s: Rec, count: number, hex: Hex, colors?: LinePoints["colors"]): SeriesPoints {
	const { symbol = SYMBOL, symbolSize = SIZE_PX, showSymbol = true } = s;
	const look = showSymbol ? lookOf(symbol, symbolSize) : lookOf("none", 0);
	const points = (showSymbol && Array.isArray(s.data) ? (s.data as unknown[]).slice(0, count) : []).flatMap((d, index) => {
		if (!isObj(d) || Array.isArray(d)) return [];
		// A point takes from its series what it does not set itself
		const p = lookOf(d.symbol ?? symbol, d.symbolSize ?? symbolSize);
		return same(p, look) ? [] : [{ ...p, index }];
	});
	return { line: { look, border: borderOf(rec(s.itemStyle), hex), points, ...(colors ? { colors } : {}) } };
}

/** The line of a series of an area chart. */
export function areaLine(s: Rec, hex: Hex): SeriesPoints {
	const ls = rec(s.lineStyle);
	return { area: { color: hex(ls.color), px: lineWidth(ls.width, AREA_PX, 1 / PT_PER_PX), dash: own(DASH, ls.type) ?? "solid", opacity: Math.max(0, Math.min(1, settingNumber(ls.opacity) ?? 1)) } };
}

const MARKER = /<c:marker>[\s\S]*?<\/c:marker>/;

function markerXml(xml: string, p: PointLook, border: Border | null, colors: LinePoints["colors"]): string {
	const colored = colors ? xml.replace(/(<a:srgbClr val=")\w+/g, `$1${colors.point}`) : xml;
	const out = colored.replace(/(<c:symbol val=")\w+/, `$1${p.symbol}`);
	if (p.symbol === "none") return out;
	const sized = out.replace(/(<c:size val=")\d+/, `$1${p.size}`);
	if (p.hollow) return sized.replace(/(<c:spPr>\s*<a:solidFill><a:srgbClr val=")\w+/, `$1${colors?.inside ?? "FFFFFF"}`).replace(/(<a:ln w=")\d+/, `$1${px2emu(HOLLOW_PX)}`);
	return sized.replace(/<a:ln\b[^>]*>[\s\S]*?<\/a:ln>/, border ? lineXml(border) : "<a:ln><a:noFill/></a:ln>");
}

/* The library writes the marker after the labels, but points have to come between the two. A point without a
   shape of its own would get the automatic line, so it takes the one of its series along. */
function patchPoints(ser: string, { look, border, points, colors }: LinePoints): string {
	const marker = MARKER.exec(ser)?.[0];
	if (!marker) return ser;
	const mine = markerXml(marker, look, border, colors);
	if (!points.length) return ser.replace(MARKER, () => mine);
	const shape = /<c:spPr>[\s\S]*?<\/c:spPr>/.exec(ser)?.[0] ?? "";
	const own = points.map((p) => `<c:dPt><c:idx val="${p.index}"/>${markerXml(marker, p, border, colors)}<c:bubble3D val="0"/>${shape}</c:dPt>`).join("");
	return ser.replace(MARKER, "").replace("<c:dLbls>", (labels) => mine + own + labels);
}

/* The format draws the line all around the area, the canvas only along its top. */
function patchAreaLine(ser: string, line: AreaLine): string {
	return ser.replace(/<c:spPr>[\s\S]*?<\/c:spPr>/, (sp) => {
		const color = line.color ?? /<a:srgbClr val="(\w+)"/.exec(sp)?.[1];
		if (!color || !(line.px > 0) || !(line.opacity > 0)) return sp;
		const alpha = line.opacity < 1 ? `<a:alpha val="${Math.round(line.opacity * 100000)}"/>` : "";
		return sp.replace("</a:solidFill>", (end) => end + lineXml({ color, px: line.px, dash: line.dash }, alpha));
	});
}

/** The chart part with the points, or the line of the area, of each series (in order). */
export function patchChartPoints(xml: string, series: readonly SeriesPoints[]): string {
	let i = 0;
	return xml.replace(/<c:ser>[\s\S]*?<\/c:ser>/g, (ser) => {
		const st = series[i++];
		if (!st) return ser;
		return "line" in st ? patchPoints(ser, st.line) : patchAreaLine(ser, st.area);
	});
}
