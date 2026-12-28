/* Numbers of an ECharts option, for native charts. An option may write a number as text, some with a unit ("12",
 * "12px"), and nothing keeps one within what a chart part of a pptx allows. Every setting and every value goes
 * through here before it is written or computed with: `sz="NaN"` makes a file PowerPoint may refuse. */

/* The limits are those of ISO/IEC 29500: ST_TextFontSize is 100 to 400000 hundredths of a point, ST_LineWidth
   0 to 20116800 EMU. */
const MIN_FONT_PT = 1;
const MAX_FONT_PT = 4000;
const MAX_LINE_PT = 1584;

/** A setting as a finite number: 12, "12" and "12px" are 12. Anything else, a percentage included, counts as not set. */
export function settingNumber(v: unknown): number | undefined {
	const m = typeof v === "string" ? /^\s*([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)\s*(?:px)?\s*$/i.exec(v) : null;
	const n = m ? Number(m[1]) : v;
	return typeof n === "number" && isFinite(n) ? n : undefined;
}

/** A size or width of an option counts in px, a chart part in points: 96 px are 72 pt. */
export const PT_PER_PX = 0.75;

/** The sizes in points of a chart's title and of any other text when the option gives none: ECharts 5.5.1 draws
 *  them with 18 and 12 px. */
export const TITLE_PT = 13.5;
export const TEXT_PT = 9;

/** The size in points for a text size of the option; one that is not above 0 is none. */
export function fontPoints(v: unknown): number | undefined {
	const n = settingNumber(v);
	return n !== undefined && n > 0 ? Math.max(MIN_FONT_PT, Math.min(MAX_FONT_PT, n * PT_PER_PX)) : undefined;
}

/** A line width, `or` when none is set. Below 0 it is 0: the canvas draws no such line. `perPoint` is how many units
 *  of the width make a point. */
export function lineWidth(v: unknown, or: number, perPoint = 1): number {
	return Math.max(0, Math.min(MAX_LINE_PT * perPoint, settingNumber(v) ?? or));
}

/** Degrees within one turn, with the sign they had. */
export function degrees(v: unknown): number | undefined {
	const n = settingNumber(v);
	return n === undefined ? undefined : n % 360;
}

/** The step of an axis, which has to be above 0. */
export function axisStep(v: unknown): number | undefined {
	const n = settingNumber(v);
	return n !== undefined && n > 0 ? n : undefined;
}

/** A value of the data, null for one the canvas does not draw. Read as ECharts reads it (parseDataValue in 5.5.1):
 *  `Number(v)`, so true is 1, but "35%" and "12px" are no numbers there, unlike in a setting. */
export function dataNumber(v: unknown): number | null {
	if (v === null || v === undefined || v === "") return null;
	const n = Number(v);
	return isFinite(n) ? n : null;
}
