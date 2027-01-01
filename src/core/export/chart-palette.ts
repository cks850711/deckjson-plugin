/* The colors of native charts (X25). A series, or a slice of a pie, without a color of its own takes the next one of a
 * palette. The rules are those of ECharts 5.5.1 (getFromPalette in model/mixin/palette, visual/style): one that has a
 * color takes none, those with the same name share theirs, the palette of the series goes before the one of the chart,
 * and after the last color comes the first. */
import { isObj, type Rec } from "../model/util";

/** The palette of ECharts for charts without one. */
export const CHART_PAL = ["5470C6", "91CC75", "FAC858", "EE6666", "73C0DE", "3BA272", "FC8452", "9A60B4", "EA7CCC"];

type Hex = (c: unknown) => string | null;
const rec = (v: unknown): Rec => (isObj(v) ? v : {});
const list = (v: unknown): readonly unknown[] => (Array.isArray(v) ? (v as unknown[]) : v === undefined || v === null ? [] : [v]);
const fallback = (at: number): string => CHART_PAL[at % CHART_PAL.length] ?? "";

/** A color given to a series or a slice. */
interface Dealt {
	/** As the palette has it, which can be something a native chart cannot have. */
	readonly color: unknown;
	/** How many were given before. */
	readonly at: number;
}

/** The color of a palette for a native chart. Only hex is taken from there: a name or rgb() in a palette is still on the
 *  list of what is lost, as "palette", unlike one a series sets itself. */
const dealtHex = (c: unknown, hex: Hex): string | null => (typeof c === "string" && /^\s*#?[0-9a-f]+\s*$/i.test(c) ? hex(c) : null);

/** Gives out the colors of a palette, the same one for the same name. An empty name is none. */
class Dealer {
	next = 0;
	private readonly named = new Map<string, Dealt>();
	constructor(private readonly palette: readonly unknown[]) {}

	deal(name: string): Dealt {
		const known = this.named.get(name);
		if (known) return known;
		const dealt = { color: this.palette[this.next % this.palette.length], at: this.next++ };
		if (name) this.named.set(name, dealt);
		return dealt;
	}
}

const paletteOf = (op: Rec): Dealer => new Dealer(op.color === undefined ? CHART_PAL : list(op.color));
const isName = (v: unknown): v is string | number => typeof v === "string" || typeof v === "number";
/** ECharts makes a name of its own for a series that has none, a different one for each. */
const seriesName = (s: Rec, i: number): string => (isName(s.name) ? String(s.name) : `\0${i}`);

/** Whether the item style names a color; "auto" is the one of the palette. */
const hasColor = (s: Rec): boolean => !!rec(s.itemStyle).color && rec(s.itemStyle).color !== "auto";
/** Whether each bar, point or slice has the next color, instead of all of a series the same. */
const byItem = (op: Rec, s: Rec): boolean => ((s.colorBy ?? (s.type === "pie" ? "data" : op.colorBy)) || "series") !== "series";

/** What the palettes give each series: null for one with a color of its own. */
function dealSeries(op: Rec, ss: readonly Rec[]): { dealt: (Dealt | null)[]; before: number[] } {
	const shared = paletteOf(op);
	const before: number[] = [];
	const dealt = ss.map((s, i) => {
		before.push(shared.next);
		if (hasColor(s)) return null;
		const [first] = list(s.color);
		return first ? { color: first, at: shared.next } : shared.deal(seriesName(s, i));
	});
	return { dealt, before };
}

/** The color of each series. An area is filled, and has its key in the legend, with this one unless areaStyle has a color
 *  of its own (chart-fills.ts); its line gets the color of lineStyle from chart-points.ts.
 *
 *  One series has one color in OOXML, while a line has one for the line and one for its points. The color of the points
 *  wins (legend and labels follow it); the line color is the fallback, so a line chart that only sets a line color does
 *  not silently fall back to the palette. */
export function seriesColors(op: Rec, ss: readonly Rec[], hex: Hex): string[] {
	const { dealt, before } = dealSeries(op, ss);
	return ss.map((s, i) => {
		const given = dealt[i];
		const auto = dealtHex(given?.color, hex) ?? fallback(given?.at ?? before[i] ?? 0);
		const line = s.type === "line" ? hex(rec(s.lineStyle).color) : null;
		const item = hex(rec(s.itemStyle).color);
		if (!s.areaStyle) return item ?? line ?? auto;
		// The canvas never fills with the color of the line. It is only the best guess for a fill that cannot be written
		const fill = rec(s.areaStyle).color;
		return item ?? (!given || (fill && !hex(fill)) ? line : null) ?? auto;
	});
}

interface Slice {
	/** The color the slice or its pie sets, or null. */
	readonly own: { readonly color: unknown } | null;
	readonly dealt: Dealt | null;
}

function dealSlices(op: Rec, s: Rec, data: readonly unknown[]): Slice[] {
	const all = hasColor(s) ? { color: rec(s.itemStyle).color } : null;
	const same = all || byItem(op, s) ? null : (dealSeries(op, [s]).dealt[0] ?? null);
	const dealer = list(s.color).length ? new Dealer(list(s.color)) : paletteOf(op);
	return data.map((d, i) => {
		const item = Array.isArray(d) ? {} : rec(d);
		const { color } = rec(item.itemStyle);
		if (color !== undefined && color !== null) return { own: { color }, dealt: null };
		if (all) return { own: all, dealt: null };
		return { own: null, dealt: same ?? dealer.deal((isName(item.name) ? String(item.name) : "") || String(i)) };
	});
}

/** The color of each slice of a pie. */
export const sliceColors = (op: Rec, s: Rec, data: readonly unknown[], hex: Hex): string[] =>
	dealSlices(op, s, data).map(({ own, dealt }, i) => (own ? hex(own.color) : dealtHex(dealt?.color, hex)) ?? fallback(dealt?.at ?? i));

/** Whether a color of a palette is seen that the native chart cannot have. */
export function paletteLost(op: Rec, ss: readonly Rec[], hex: Hex): boolean {
	const [s0] = ss;
	const lost = (d: Dealt | null | undefined): boolean => !!d && (!dealtHex(d.color, hex) || !!op.colorLayer);
	if (s0?.type === "pie") return dealSlices(op, s0, Array.isArray(s0.data) ? (s0.data as unknown[]) : []).some((x) => lost(x.dealt));
	const { dealt } = dealSeries(op, ss);
	return ss.some((s, i) => {
		// The color of its line does not fill an area
		const seen = s.type !== "line" || !rec(s.lineStyle).color || (!!s.areaStyle && !rec(s.areaStyle).color);
		return seen && lost(dealt[i]);
	});
}

/** Whether the bars or points of a series have colors of their own from the palette. */
export const manyColored = (op: Rec, s: Rec): boolean => s.type !== "pie" && byItem(op, s) && !hasColor(s);
