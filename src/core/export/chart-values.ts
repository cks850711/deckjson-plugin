/* Empty points of native charts (X13). An empty point is one without an entry in the cache of its series and
 * without a value in the sheet behind the chart. The export library writes an entry with nothing in it, and
 * in the sheet of most charts it writes a 0 the same way, so neither could be told from the other. */
import type { Rec } from "../model/util";
import type { Report } from "./chart-losses";

/** Whether the canvas draws nothing for a value: "-" and an empty text are ways ECharts writes that. */
export const isBlank = (v: unknown): boolean => v === null || v === undefined || (typeof v === "string" && (v === "" || v.trim() === "-"));

/** How the chart treats an empty point, or undefined when it has none. One setting for the whole chart: when the
 *  series that have one do not agree, their points are not joined, which is what ECharts does by default. An area
 *  has no gaps in this format: it goes down to 0 and back (seen in LibreOffice), so its points are always joined. */
export function blanksAs(type: string, ss: readonly Rec[], values: readonly (readonly unknown[])[], lost: Report): "gap" | "span" | undefined {
	const joins = ss.filter((_s, i) => values[i]?.some(isBlank)).map((s) => s.connectNulls === true);
	if (!joins.length) return undefined;
	if (type === "area") {
		if (joins.includes(false)) lost("areaGap");
		return "span";
	}
	if (joins.includes(true) && joins.includes(false)) lost("connectNulls");
	return joins.every((j) => j) ? "span" : "gap";
}

/** The values as the library has to get them: 0 as a text, because it takes the number for nothing, and an empty
 *  point as "", because it writes the x of a scatter chart as it comes. */
export const libraryValues = (values: readonly unknown[]): unknown[] => values.map((v) => (v === 0 ? "0" : isBlank(v) ? "" : v));

/** The chart part without entries for empty points. */
export const dropBlankPoints = (xml: string): string =>
	xml.replace(/<c:numCache>[\s\S]*?<\/c:numCache>/g, (cache) => cache.replace(/<c:pt idx="\d+"><c:v><\/c:v><\/c:pt>/g, ""));

/** The sheet behind the chart without cells for empty points. */
export const dropBlankCells = (sheet: string): string => sheet.replace(/<c r="[A-Z]+\d+"><v><\/v><\/c>/g, "");
