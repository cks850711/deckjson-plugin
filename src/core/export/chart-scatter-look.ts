/* What the points of native scatter charts look like, and the lines between them (X26). The export library writes one
 * shape, size and line for all series, so both are written into the finished chart part, series by series and for the
 * points that differ from their series. On the canvas the two are series of ECharts 5.5.1: `scatter` without a line,
 * `line` on two value axes with one (chart-xy.ts). */
import { px2emu } from "../model/constants";
import { defaultPoint } from "../model/chart-xy";
import { lineWidth, PT_PER_PX, settingNumber } from "../model/option-number";
import { isObj, isRec, own, type Rec } from "../model/util";
import { borderOf, DASH, lineXml, type Border } from "./chart-fills";
import { seriesColors } from "./chart-palette";
import { HOLLOW_PX, lookOf, type PointLook } from "./chart-points";

/** One point: its shape and size, its color, how solid it is, and its outline when it is not hollow. */
export interface DotLook extends PointLook {
	/** Six hex digits. */
	readonly color: string;
	/** From 0 to 1. */
	readonly opacity: number;
	readonly border: Border | null;
}

export interface ScatterLook {
	readonly dot: DotLook;
	/** Points that differ from their series. */
	readonly dots: ReadonlyArray<DotLook & { readonly index: number }>;
	/** The line from point to point, null for none. */
	readonly line: Border | null;
	/** How solid the line is, from 0 to 1. */
	readonly lineOpacity: number;
	readonly smooth: boolean;
}

type Hex = (c: unknown) => string | null;
const rec = (v: unknown): Rec => (isObj(v) ? v : {});

/** ECharts draws the points of a scatter series a little transparent, those of a line series solid. */
const OPACITY = { scatter: 0.8, line: 1 } as const;
const LINE_PX = 2;
const share = (v: unknown, usual: number): number => Math.max(0, Math.min(1, settingNumber(v) ?? usual));
const alphaXml = (opacity: number): string => (opacity < 1 ? `<a:alpha val="${Math.round(opacity * 100000)}"/>` : "");

function dotOf(s: Rec, d: Rec, color: string, hex: Hex): DotLook {
	const usual = defaultPoint(s);
	const style = { ...rec(s.itemStyle), ...rec(d.itemStyle) };
	const hidden = s.type === "line" && s.showSymbol === false;
	return {
		...(hidden ? lookOf("none", 0) : lookOf(d.symbol ?? s.symbol ?? usual.symbol, d.symbolSize ?? s.symbolSize ?? usual.symbolSize)),
		color: hex(rec(d.itemStyle).color) ?? color,
		opacity: share(style.opacity, s.type === "line" ? OPACITY.line : OPACITY.scatter),
		border: borderOf(style, hex),
	};
}

/** The looks of all series, in order. */
export function scatterLooks(op: Rec, ss: readonly Rec[], hex: Hex): ScatterLook[] {
	// The points of a line have the color of the series also when its line has one of its own
	const colors = seriesColors(op, ss.map((s) => ({ ...s, lineStyle: undefined })), hex);
	return ss.map((s, i) => {
		const color = colors[i] ?? "";
		const dot = dotOf(s, {}, color, hex);
		const dots = (Array.isArray(s.data) ? (s.data as unknown[]) : []).flatMap((d, index) => {
			const own = isRec(d) ? dotOf(s, d, color, hex) : dot;
			return JSON.stringify(own) === JSON.stringify(dot) ? [] : [{ ...own, index }];
		});
		const style = rec(s.lineStyle);
		const px = s.type === "line" ? lineWidth(style.width, LINE_PX, 1 / PT_PER_PX) : 0;
		const line = px > 0 ? { color: hex(style.color) ?? color, px, dash: own(DASH, style.type) ?? "solid" } : null;
		return { dot, dots, line, lineOpacity: share(style.opacity, 1), smooth: s.type === "line" && !!s.smooth };
	});
}

export function markerXml(p: DotLook): string {
	if (p.symbol === "none") return '<c:marker><c:symbol val="none"/></c:marker>';
	const alpha = alphaXml(p.opacity);
	const fill = `<a:solidFill><a:srgbClr val="${p.hollow ? "FFFFFF" : p.color}"${alpha ? `>${alpha}</a:srgbClr>` : "/>"}</a:solidFill>`;
	const edge = p.hollow ? lineXml({ color: p.color, px: HOLLOW_PX, dash: "solid" }, alpha) : p.border ? lineXml(p.border, alpha) : `<a:ln w="${px2emu(1)}"><a:noFill/></a:ln>`;
	return `<c:marker><c:symbol val="${p.symbol}"/><c:size val="${p.size}"/><c:spPr>${fill}${edge}<a:effectLst/></c:spPr></c:marker>`;
}

const NO_LINE = "<a:ln><a:noFill/></a:ln>";

function patchSeries(ser: string, st: ScatterLook): string {
	const line = st.line ? lineXml(st.line, alphaXml(st.lineOpacity)) : NO_LINE;
	const lined = ser.replace(/(<c:spPr>[\s\S]*?)<a:ln\b[^>]*>[\s\S]*?<\/a:ln>/, (_m, head: string) => head + line);
	const shape = /<c:spPr>[\s\S]*?<\/c:spPr>/.exec(lined)?.[0] ?? "";
	// A point without a shape of its own would get the automatic line, so it takes the one of its series along
	const points = st.dots.map((p) => `<c:dPt><c:idx val="${p.index}"/>${markerXml(p)}<c:bubble3D val="0"/>${shape}</c:dPt>`).join("");
	return lined.replace(/<c:marker>[\s\S]*?<\/c:marker>/, () => markerXml(st.dot) + points).replace(/<c:smooth val="\d"\/>/, `<c:smooth val="${st.smooth ? 1 : 0}"/>`);
}

/** The part of a scatter chart with the points and the line of each series, in order. */
export function patchScatterLooks(xml: string, looks: readonly ScatterLook[]): string {
	let i = 0;
	return xml.replace(/<c:ser>[\s\S]*?<\/c:ser>/g, (ser) => {
		const st = looks[i++];
		return st ? patchSeries(ser, st) : ser;
	});
}
