/* The text of the chart window's option JSON page, and of a map file, as outside content (C01). What is
 * typed or pasted there is only ever parsed, never run, and is held to limits before anything walks it:
 * size before parsing, nesting after. An option has to be an object (the reference writes `5` or `[]`
 * into the chart as they are; here that is a mistake like a syntax error is), and a `series` has to be
 * something the chart can draw. Strings that look like script or markup stay strings: they are made
 * harmless when the chart is drawn (render/chart.ts, chartSafeOption), not by changing what was written. */
import { checkMapSeries, normChartColors, normMaps, seriesList, type NormalizeReport, emptyReport } from "./chart";
import { PASTE_MAX_CHARS, PASTE_MAX_DEPTH, tooDeep } from "./clipboard";
import { isCssColor } from "./css-color";
import { arr, isRec, type Rec } from "./util";

/** Longest option text. Chart data of a few hundred thousand points is about this size; a pasted
 *  option has no pictures in it, so it gets far less than a paste of elements does. */
export const CHART_TEXT_MAX_CHARS = 8_000_000;

export type ChartTextCode = "tooLarge" | "tooDeep" | "notObject" | "badSeries" | "notGeo";

/** A text that is refused for a reason of this editor's own; a JSON syntax error is the engine's SyntaxError instead. */
export class ChartTextError extends Error {
	constructor(readonly code: ChartTextCode) {
		super(code);
		this.name = "ChartTextError";
	}
}

function parse(text: string, max: number): unknown {
	if (text.length > max) throw new ChartTextError("tooLarge");
	const v: unknown = JSON.parse(text);
	if (tooDeep(v, PASTE_MAX_DEPTH)) throw new ChartTextError("tooDeep");
	return v;
}

/** The option the text says: an object, whose `series` (when it has the key) is a list of objects or one object. */
export function parseOptionText(text: string): Rec {
	const v = parse(text, CHART_TEXT_MAX_CHARS);
	if (!isRec(v)) throw new ChartTextError("notObject");
	if ("series" in v) {
		const s = v.series;
		if (!Array.isArray(s) && !isRec(s)) throw new ChartTextError("badSeries");
		if (arr(s).some((x) => !isRec(x))) throw new ChartTextError("badSeries");
	}
	return v;
}

/** The GeoJSON the text of a map file says (a feature collection or a geometry collection). */
export function parseMapText(text: string): Rec {
	const v = parse(text, PASTE_MAX_CHARS);
	if (!isRec(v) || !normMaps({ tmp: v })) throw new ChartTextError("notGeo");
	return v;
}

/** Repairs `option` in place the way opening a deck does (a lone series object becomes a list, chart
 *  colours get their `#`) and reports what could not be repaired: colours nobody can read, maps the
 *  deck has no data for, regions the map has no name for. */
export function settleOption(option: Rec, maps: Rec | null, isColor: (v: string) => boolean = isCssColor): NormalizeReport {
	const report = emptyReport();
	if (option.series !== undefined) option.series = seriesList(option.series);
	normChartColors(option, "", report, isColor);
	for (const s of seriesList(option.series)) checkMapSeries(s, report, maps);
	return report;
}
