/* What shows through the areas of native charts, and the borders of bars and slices (X18). The export library has
 * one opacity and one border for a whole chart, and for the border it only takes a width it fixes itself, so both
 * are written into the finished chart part. */
import { px2emu } from "../model/constants";
import { lineWidth, settingNumber } from "../model/option-number";
import { isObj, own, type Rec } from "../model/util";

export interface Border {
	/** Six hex digits. */
	readonly color: string;
	readonly px: number;
	readonly dash: string;
}

/** What the shapes of one series get besides their color. */
export interface SeriesFill {
	/** Only for areas: the color when it is not that of the series, and the opacity from 0 to 1. */
	readonly area: { readonly color: string | null; readonly opacity: number } | null;
	readonly border: Border | null;
	/** Only for pies and doughnuts: the border of each slice. */
	readonly slices: readonly (Border | null)[] | null;
}

type Hex = (c: unknown) => string | null;
const rec = (v: unknown): Rec => (isObj(v) ? v : {});
export const DASH: Readonly<Record<string, string>> = { dashed: "dash", dotted: "dot" };

/* The canvas draws a border only when it has a color; it is 1 px wide unless the option says otherwise. */
export function borderOf(style: Rec, hex: Hex): Border | null {
	const color = hex(style.borderColor);
	const px = lineWidth(style.borderWidth, 1, 96 / 72);
	return color && px > 0 ? { color, px, dash: own(DASH, style.borderType) ?? "solid" } : null;
}

export const barFill = (s: Rec, hex: Hex): SeriesFill => ({ area: null, border: borderOf(rec(s.itemStyle), hex), slices: null });

/** ECharts fills an area with an opacity of 0.7 unless the option says otherwise. */
export function areaFill(s: Rec, hex: Hex): SeriesFill {
	const { color, opacity } = rec(s.areaStyle);
	return { area: { color: hex(color), opacity: Math.max(0, Math.min(1, settingNumber(opacity) ?? 0.7)) }, border: null, slices: null };
}

/** A slice takes from the series what it does not set itself. */
export const pieFill = (s: Rec, items: readonly unknown[], hex: Hex): SeriesFill => ({
	area: null,
	border: null,
	slices: items.map((d) => borderOf({ ...rec(s.itemStyle), ...rec(rec(d).itemStyle) }, hex)),
});

/** In the form the library writes a border. `inColor` goes into the color, an alpha for example. */
export const lineXml = (b: Border, inColor = ""): string =>
	`<a:ln w="${px2emu(b.px)}" cap="flat"><a:solidFill><a:srgbClr val="${b.color}"${inColor ? `>${inColor}</a:srgbClr>` : "/>"}</a:solidFill><a:prstDash val="${b.dash}"/><a:round/></a:ln>`;

/** The first shape in `xml` with a border right after its fill, where the format wants it. */
const bordered = (xml: string, b: Border | null): string => (b ? xml.replace(/<c:spPr>[\s\S]*?<\/a:solidFill>/, (head) => head + lineXml(b)) : xml);

function patchArea(ser: string, area: NonNullable<SeriesFill["area"]>): string {
	return ser.replace(/(<c:spPr>\s*<a:solidFill>)<a:srgbClr val="(\w+)"\/>/, (_m, head: string, color: string) => {
		const val = area.color ?? color;
		return head + (area.opacity < 1 ? `<a:srgbClr val="${val}"><a:alpha val="${Math.round(area.opacity * 100000)}"/></a:srgbClr>` : `<a:srgbClr val="${val}"/>`);
	});
}

function patchSlices(ser: string, slices: readonly (Border | null)[]): string {
	// The library draws a light line around all slices; the canvas has none where the option sets none
	const out = ser.replace(/<a:ln\b[^>]*><a:solidFill><a:srgbClr val="F9F9F9"\/>[\s\S]*?<\/a:ln>/, "<a:ln><a:noFill/></a:ln>");
	return out.replace(/<c:dPt>\s*<c:idx val="(\d+)"\/>[\s\S]*?<\/c:dPt>/g, (pt, idx: string) => bordered(pt, slices[Number(idx)] ?? null));
}

/** The chart part with the fills and borders of each series, in order. */
export function patchChartFills(xml: string, fills: readonly SeriesFill[]): string {
	let i = 0;
	return xml.replace(/<c:ser>[\s\S]*?<\/c:ser>/g, (ser) => {
		const f = fills[i++];
		if (!f) return ser;
		if (f.slices) return patchSlices(ser, f.slices);
		return bordered(f.area ? patchArea(ser, f.area) : ser, f.border);
	});
}
