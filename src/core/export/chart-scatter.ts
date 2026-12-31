/* Native scatter charts (X17). The export library writes one column of x values for all series. Series with x
 * values of their own therefore go below one another: the column holds the x values of all of them, and each
 * series has its y values in the rows that are its own. The library still gives every series the whole column,
 * so the finished part is narrowed to those rows here. The x axis is a value axis with leftovers of a category
 * axis in it, which the format does not allow there. */
import { scatterPoint } from "../model/chart";
import type { Rec } from "../model/util";

/** The rows of one series among the data of the chart, counted from 0. */
export interface RowSpan {
	readonly first: number;
	readonly count: number;
}

export interface ScatterRows {
	readonly x: (number | null)[];
	/** One list for each series, as long as `x`. */
	readonly ys: (number | null)[][];
	/** Where each series stands, or null when all of them use all rows. */
	readonly spans: RowSpan[] | null;
}

/** The points of all series as columns of the sheet. An entry that is no point keeps its row, so that a label
 *  is still found by the number of its point. */
export function scatterRows(ss: readonly Rec[]): ScatterRows {
	const all = ss.map((s) => (Array.isArray(s.data) ? (s.data as unknown[]) : []).map(scatterPoint));
	const first = all[0] ?? [];
	if (all.every((ps) => ps.length === first.length && ps.every(([x], i) => x === first[i]?.[0]))) {
		return { x: first.map(([x]) => x), ys: all.map((ps) => ps.map(([, y]) => y)), spans: null };
	}
	const x: (number | null)[] = [];
	const spans = all.map((ps): RowSpan => {
		const at = x.length;
		// A series without points still needs a row it can point to
		x.push(...(ps.length ? ps.map((p) => p[0]) : [null]));
		return { first: at, count: x.length - at };
	});
	return { x, ys: all.map((ps, i) => x.map((_x, row) => ps[row - (spans[i]?.first ?? 0)]?.[1] ?? null)), spans };
}

/** The values of one series (`<c:xVal>`, `<c:yVal>` or `<c:bubbleSize>`) cut down to its rows; the first row of the sheet is the header. */
function narrow(xml: string, { first, count }: RowSpan): string {
	return xml
		.replace(/(<c:f>[^<]*!\$[A-Z]+\$)\d+(:\$[A-Z]+\$)\d+/, `$1${first + 2}$2${first + count + 1}`)
		.replace(/(<c:ptCount val=")\d+/, `$1${count}`)
		.replace(/<c:pt idx="(\d+)">([\s\S]*?)<\/c:pt>/g, (_m, idx: string, v: string) => {
			const i = Number(idx) - first;
			return i >= 0 && i < count ? `<c:pt idx="${i}">${v}</c:pt>` : "";
		});
}

/** The part of a scatter or bubble chart with each series on its own rows and an x axis the format allows. */
export function patchScatter(xml: string, spans: readonly RowSpan[] | null): string {
	let i = 0;
	const out = spans
		? xml.replace(/<c:ser>[\s\S]*?<\/c:ser>/g, (ser) => {
				const span = spans[i++];
				return span ? ser.replace(/<c:(xVal|yVal|bubbleSize)>[\s\S]*?<\/c:\1>/g, (v) => narrow(v, span)) : ser;
			})
		: xml;
	return out.replace(/<c:auto val="\d"\/>\s*<c:lblAlgn val="\w+"\/>\s*<c:noMultiLvlLbl val="\d"\/>/, '<c:crossBetween val="midCat"/>');
}
