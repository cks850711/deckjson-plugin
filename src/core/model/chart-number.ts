/* Numbers of the chart data table (C03): reading them the way people write them and spreadsheets copy
 * them, and showing them. */
import { isRec, text } from "./util";

/** Longer than any number written out; a longer text is refused before it is looked at. */
const MAX_CHARS = 64;
const NUMBER = /^(?:\d{1,3}(?:,\d{3})+|\d+)?(?:\.\d*)?(?:e[+-]?\d+)?$/i;
const MONEY = /^(?:NT\$|US\$|HK\$|[$¥€£])\s*/;

/** The number `s` says: null for an empty cell (a dash alone is one too), undefined when it is no number.
 *  Taken: thousands separators, full-width digits, a currency sign in front, (1,234) for a negative.
 *  A percent sign is dropped, 12% is 12: a chart has no number format, so the 0.12 a spreadsheet keeps
 *  would be drawn as 0.12, and nobody who typed 12% wants to see that. */
export function readNumber(s: string): number | null | undefined {
	if (s.length > MAX_CHARS) return s.trim() === "" ? null : undefined;
	let t = s.normalize("NFKC").replace(/[\u2212\u2013]/g, "-").trim();
	if (t === "" || t === "-" || t === "\u2014") return null;
	const owed = /^\(([^()+-]+)\)$/.exec(t);
	let sign = owed ? -1 : 1;
	if (owed) t = (owed[1] ?? "").trim();
	else if (/^[+-]/.test(t)) {
		if (t.startsWith("-")) sign = -1;
		t = t.slice(1).trim();
	}
	t = t.replace(MONEY, "").replace(/\s*%$/, "");
	if (!/\d/.test(t) || !NUMBER.test(t)) return undefined;
	const n = Number(t.replace(/,/g, ""));
	if (!Number.isFinite(n)) return undefined;
	return n === 0 ? 0 : sign * n;
}

/** Whether a value of the option is one ECharts draws as a number or as an empty point. */
export function isScalar(v: unknown): boolean {
	if (v === null || v === undefined || typeof v === "number") return true;
	return typeof v === "string" && (v === "-" || Number.isFinite(Number(v)));
}

/** A value of the option as the table shows it; ECharts writes an empty point as null, "-" or nothing. */
export const showScalar = (v: unknown): string => (v === "-" ? "" : text(v).trim());

/** The value of a point, which may be an object that has more to say about it. */
export const scalarOf = (point: unknown): unknown => (isRec(point) ? point.value : point);
