/* Native bubble charts (X27). PowerPoint works out the circles by itself: the largest number of the chart gets a quarter
 * of the shorter side of the plot area, times c:bubbleScale, and the areas of the others are in proportion. So the
 * scale is worked out here from the diameter on the canvas and the plot area that is written. That area and the ends of
 * the axes are those of the canvas, else the circles would not be at their places. A size that is empty, 0 or below 0
 * has no circle on either side. The export library leaves out the scale and the look of single circles. */
import { isBubbles, isUndrawn, largestPx } from "../model/chart-bubble";
import { dataNumber } from "../model/option-number";
import { scalarOf } from "../model/chart-number";
import { scatterPoint } from "../model/chart";
import { arr, isObj, isRec, type Rec } from "../model/util";
import { lineXml, type Border } from "./chart-fills";
import { lostColor, lostSettings, type LossCode, type Report } from "./chart-losses";
import type { RowSpan } from "./chart-scatter";
import { scatterLooks, type DotLook, type ScatterLook } from "./chart-scatter-look";
import { canvasPlot, type CanvasPlot } from "./chart-steps";

type Hex = (c: unknown) => string | null;
const rec = (v: unknown): Rec => (isObj(v) ? v : {});

/** The part of the shorter side of the plot area the largest circle has at a scale of 100. */
const QUARTER = 0.25;
/** The smallest one a new chart gets, however small it is. */
const LEAST_PX = 4;
/** The scales the format has; 0 would be no circle at all. */
const [LEAST, MOST] = [1, 300];

export interface Bubbles {
	/** The diameter of the largest circle on the canvas in px. */
	readonly most: number;
	readonly plot: CanvasPlot;
}

/** What the finished chart part gets. */
export interface BubbleLooks {
	readonly scale: number;
	readonly looks: readonly ScatterLook[];
}

/** The bubbles of a scatter chart, or null when it has none that a native chart can have: their circles do not follow
 *  the third number, or the canvas has no two axes of numbers. */
export function bubblesOf(op: Rec, ss: readonly Rec[], size: { readonly w: number; readonly h: number }): Bubbles | null {
	const most = isBubbles(ss) ? largestPx(op, ss) : null;
	const plot = most === null ? null : canvasPlot(op, size);
	return most === null || !plot ? null : { most, plot };
}

/** The diameter PowerPoint gives the largest circle of a new chart of this size; undefined when the canvas is not known. */
export function usualLargest(op: Rec, size: { readonly w: number; readonly h: number }): number | undefined {
	const area = canvasPlot(op, size)?.area;
	return area && Math.max(LEAST_PX, Math.round(QUARTER * Math.min(area.w * size.w, area.h * size.h)));
}

/** The scale at which PowerPoint draws the largest circle `most` px wide, in a plot area of this size. */
export function bubbleScale(most: number, w: number, h: number, lost: Report): number {
	const scale = Math.round((100 * most) / (QUARTER * Math.min(w, h)));
	if (scale < LEAST || scale > MOST) lost("symbolSize");
	return Math.max(LEAST, Math.min(MOST, scale));
}

/** The sizes of each series, as long as the columns of the sheet. A point without a place has none there: it would
 *  still count for the scale. */
export function sizeColumns(ss: readonly Rec[], rows: number, spans: readonly RowSpan[] | null): (number | null)[][] {
	return ss.map((s, i) => {
		const first = spans?.[i]?.first ?? 0;
		const data = arr(s.data);
		return Array.from({ length: rows }, (_v, row) => {
			const d = data[row - first];
			return scatterPoint(d)[1] === null ? null : dataNumber(arr(scalarOf(d))[2]);
		});
	});
}

const strip = (o: Rec, ...keys: string[]): Rec => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));

/** The series without what makes their circles larger or smaller. */
const unsized = (ss: readonly Rec[]): Rec[] =>
	ss.map((s) => ({ ...strip(s, "symbol", "symbolSize"), data: arr(s.data).map((d) => (isRec(d) ? strip(d, "symbol", "symbolSize") : d)) }));

export const bubbleLooks = (op: Rec, ss: readonly Rec[], hex: Hex): ScatterLook[] => scatterLooks(op, unsized(ss), hex);

/** The series for the labels: a point without a circle has no label either. */
export const labelled = (ss: readonly Rec[]): Rec[] =>
	ss.map((s) => ({ ...s, data: arr(s.data).map((d) => (isUndrawn(d) ? { ...(isRec(d) ? d : { value: d }), label: { show: false } } : d)) }));

/** What a native bubble chart cannot keep. Sizes, single colors and how solid they are, it can. */
export function lostOfBubbles(op: Rec, ss: readonly Rec[], hex: Hex, placeOf: (position: unknown) => string | undefined): LossCode[] {
	const plain = unsized(ss).map((s) => ({ ...s, itemStyle: strip(rec(s.itemStyle), "opacity"), data: arr(s.data).map((d) => (isRec(d) ? strip(d, "itemStyle") : d)) }));
	const found = new Set(lostSettings(op, plain, hex, placeOf));
	const lost: Report = (code) => void found.add(code);
	for (const s of ss) {
		for (const d of arr(s.data)) {
			if (isUndrawn(d)) continue;
			const own = isRec(d) ? d : {};
			if (![undefined, null, "circle"].includes((own.symbol ?? s.symbol) as string | undefined)) lost("symbolShape");
			lostColor(rec(own.itemStyle).color, hex, lost);
			if (Number(rec(own.itemStyle).shadowBlur) > 0) lost("shadow");
		}
	}
	return [...found];
}

const NO_EDGE = '<a:ln w="19050"><a:noFill/></a:ln>';
const edgeXml = (border: Border | null, alpha: string): string => (border ? lineXml(border, alpha) : NO_EDGE);

function shapeXml(p: DotLook): string {
	const alpha = p.opacity < 1 ? `<a:alpha val="${Math.round(p.opacity * 100000)}"/>` : "";
	return `<c:spPr><a:solidFill><a:srgbClr val="${p.color}"${alpha ? `>${alpha}</a:srgbClr>` : "/>"}</a:solidFill>${edgeXml(p.border, alpha)}<a:effectLst/></c:spPr>`;
}

function patchSeries(ser: string, look: ScatterLook): string {
	const own = look.dots.map((p) => `<c:dPt><c:idx val="${p.index}"/><c:invertIfNegative val="0"/><c:bubble3D val="0"/>${shapeXml(p)}</c:dPt>`).join("");
	return ser
		.replace(/<c:spPr>[\s\S]*?<\/c:spPr>/, () => `${shapeXml(look.dot)}<c:invertIfNegative val="0"/>${own}`)
		// Without an entry PowerPoint could take a size of its own; the cell in the sheet stays empty
		.replace(/<c:bubbleSize>[\s\S]*?<\/c:bubbleSize>/, (sizes) => sizes.replace(/<c:v><\/c:v>/g, "<c:v>0</c:v>"));
}

/** The part of a bubble chart with its scale and the look of each series, in order. */
export function patchBubbles(xml: string, { scale, looks }: BubbleLooks): string {
	let i = 0;
	return xml
		.replace(/<c:ser>[\s\S]*?<\/c:ser>/g, (ser) => {
			const look = looks[i++];
			return look ? patchSeries(ser, look) : ser;
		})
		// The library's extension of the labels is one for groups, and single labels are copies of the group
		.replace(/(<c:dLbls>(?:(?!<\/c:dLbls>)[\s\S])*?)\s*<c:extLst>[\s\S]*?<\/c:extLst>\s*<\/c:dLbls>/g, "$1</c:dLbls>")
		.replace(/<c:axId\b(?=[\s\S]*<\/c:bubbleChart>)/, (id) => `<c:bubbleScale val="${scale}"/><c:showNegBubbles val="0"/>${id}`)
		.replace(/(<c:crossBetween val=")between/g, "$1midCat");
}

/** The table in the workbook of a bubble chart: the library writes the names of the series into it as they come, signs
 *  of XML too, and takes the number of columns for the number of rows. */
export function fixBubbleTable(table: string, sheet: string): string {
	const ref = /<dimension ref="([A-Z0-9:]+)"/.exec(sheet)?.[1];
	if (!table.includes('name="Size1"') || !ref) return table;
	const count = Number(/<tableColumns count="(\d+)"/.exec(table)?.[1]);
	const names = Array.from({ length: count }, (_c, c) => (c === 0 ? "X-Values" : `${c % 2 ? "Y-Value" : "Size"} ${String(Math.ceil(c / 2))}`));
	return table
		.replace(/ ref="[A-Z0-9:]+"/, ` ref="${ref}"`)
		.replace(/<tableColumns\b[\s\S]*<\/tableColumns>/, () => `<tableColumns count="${String(count)}">${names.map((n, c) => `<tableColumn id="${String(c + 1)}" name="${n}"/>`).join("")}</tableColumns>`);
}
