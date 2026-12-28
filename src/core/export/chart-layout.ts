/* Where the parts of a native chart stand (X14). The plot area always had a fixed box taken from the chart's
 * grid, with layoutTarget "inner", and the legend had none. ISO/IEC 29500-1 on c:layoutTarget: "inside (not
 * including axis and axis labels) or outside (including axis and axis labels)". So the labels hung out of the box
 * into the place PowerPoint gives the legend. c:overlay val="0" on the legend was there and did not help: it is
 * about what PowerPoint places by itself, and a plot area with a box of its own is not.
 *
 * With a legend or axis names, every part now gets a box and no two of them meet: title, legend and names are cut
 * off the chart one after the other, and what is left is the most the plot area can have, with layoutTarget "outer",
 * so that its labels are in there too, turned or wrapped as PowerPoint likes. Text widths are estimates on the wide
 * side; they decide how much room a part gets, never whether two parts overlap. */
import { pt2px } from "../model/constants";
import { seriesList } from "../model/chart";
import { degrees, fontPoints, settingNumber, TEXT_PT } from "../model/option-number";
import { isObj, text, type Rec } from "../model/util";
import { pieLabelTexts, sliceLabel } from "./chart-pie";
import type { Opts } from "./runs";

/** In shares of the chart, as in c:manualLayout. */
export interface Place {
	readonly x: number;
	readonly y: number;
	readonly w: number;
	readonly h: number;
}

export interface NamePlace {
	readonly x: number;
	readonly y: number;
	/** Degrees clockwise. */
	readonly turn: number;
}

export interface ChartLayout {
	readonly plot: Place;
	/** Whether the plot area's box holds its axis labels too. */
	readonly outer: boolean;
	readonly legend: Place | null;
	/** Names of the category (or x) and the value axis, in the order of the part. */
	readonly names: readonly [NamePlace | null, NamePlace | null];
}

/** What the layout reads: the chart element's size and option, and what nativeMap() made of it. */
export interface LayoutInput {
	readonly w: number;
	readonly h: number;
	readonly option: unknown;
	readonly type: string;
	readonly data: readonly { name: unknown; labels?: unknown[]; values: unknown[] }[];
	readonly opts: Opts;
}

const LINE = 1.2;
/* The insets DrawingML gives a text body that sets none: 0.1 inch at the sides, 0.05 above and below. */
const INSET_X = 9.6;
const INSET_Y = 4.8;
/** Between an axis and its labels: the tick marks and the distance after them. */
const LABEL_GAP = 8;
/** Between the legend and what is next to it, in a chart that is not tiny. */
const gap = (total: number): number => Math.min(4, total * 0.02);
/* No part takes more than this share: the most they can take together leaves something for the plot area in a chart
   of any size (title, legend and two names one above the other, or the legend and two names side by side). */
const MOST = { title: 0.3, legend: 0.25, legendWide: 0.4, name: 0.12, nameWide: 0.25, sliceLabel: 0.2, edge: 0.05 };

const rec = (v: unknown): Rec => (isObj(v) ? v : {});
/** A text size of the native chart in px, as everything is counted here; nativeMap() always gives one. */
const px = (pt: unknown): number => pt2px(Number(pt));
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(Math.max(lo, hi), v));

/** Width of one line of text in ems, on the wide side. */
function ems(line: string): number {
	let w = 0;
	for (const c of line) w += c >= "\u2e80" ? 1 : /[A-Z@%&mwMW]/.test(c) ? 0.9 : 0.6;
	return w;
}
const widthOf = (s: string, size: number): number => Math.max(...s.split(/\r?\n/).map(ems)) * size;
const linesOf = (s: string): number => s.split(/\r?\n/).length;

type Side = "t" | "b" | "l" | "r";

/** A position of the option (`top`, `left`, ...) in pixels: a number, or a percentage. Null for a word or nothing. */
function offset(v: unknown, total: number): number | null {
	const share = typeof v === "string" ? /^(.*)%\s*$/.exec(v) : null;
	const n = settingNumber(share ? share[1] : v);
	return n === undefined ? null : share ? (n * total) / 100 : n;
}

const given = (v: unknown): boolean => v !== undefined && v !== null && v !== "auto";
const middle = (v: unknown): boolean => v === "middle" || v === "center";

/** The legend of the option; a native chart has one, so of several it is the first. */
export const legendOf = (op: Rec): Rec => rec(Array.isArray(op.legend) ? (op.legend as unknown[])[0] : op.legend);

/** The side the legend is at. Not set at all it is at the top, which is where the canvas draws it. */
export function legendSide(lg: Rec): Side {
	const { left, right, top, bottom } = lg;
	const atSide: Side | null = left === "right" || (given(right) && !given(left)) ? "r" : given(left) && !middle(left) ? "l" : null;
	if (atSide && (lg.orient === "vertical" || middle(top) || (!given(top) && !given(bottom)))) return atSide;
	const down = typeof top === "string" && top.endsWith("%") && parseFloat(top) > 50;
	return top === "bottom" || down || (given(bottom) && !given(top)) ? "b" : "t";
}

/** In pixels. */
interface Box {
	x: number;
	y: number;
	w: number;
	h: number;
}

/** What is still free of the chart while its parts are placed. */
interface Free {
	readonly W: number;
	readonly H: number;
	l: number;
	t: number;
	r: number;
	b: number;
	/** Boxes at the top a name over the axis may stand beside. */
	readonly top: Box[];
}

const meetsAcross = (a: Box, x: number, w: number): boolean => a.x < x + w && x < a.x + a.w;

/** The title is placed by PowerPoint: centered at the top, wrapped when it is long. */
function takeTitle(f: Free, o: Opts): void {
	if (!o.showTitle) return;
	const size = px(o.titleFontSize);
	const s = text(o.title);
	const most = f.W * 0.8;
	const wide = widthOf(s, size);
	const lines = Math.max(linesOf(s), Math.ceil(wide / most));
	const h = Math.min(f.H * MOST.title, Math.max(7, f.H * 0.02) + lines * size * LINE + 2 * INSET_Y);
	const w = Math.min(f.W, Math.min(wide, most) + 2 * INSET_X);
	f.top.push({ x: (f.W - w) / 2, y: 0, w, h });
	f.t = h;
}

function legendSize(f: Free, side: Side, input: LayoutInput): { w: number; h: number } {
	const size = px(input.opts.legendFontSize);
	const pie = input.type === "pie" || input.type === "doughnut";
	const names = (pie ? (input.data[0]?.labels ?? []) : (input.type === "scatter" ? input.data.slice(1) : input.data).map((d) => d.name)).map(text);
	// The key of a line is a piece of the line, the others are a small square
	const key = size * (input.type === "line" ? 3.5 : 2);
	const widest = Math.max(...names.map((n) => widthOf(n, size))) + key;
	const row = size * 1.5;
	if (side === "l" || side === "r") {
		const w = Math.min(f.W * MOST.legendWide, widest + size / 2);
		const lines = names.reduce((a, n) => a + Math.max(1, Math.ceil(widthOf(n, size) / Math.max(size, w - key))), 0);
		return { w, h: Math.min(f.b - f.t, lines * row + size / 2) };
	}
	const cols = clamp(Math.floor((f.W * 0.94) / widest), 1, names.length);
	const most = f.H * (f.t ? MOST.legend : MOST.legendWide);
	return { w: Math.min(f.W, cols * widest + size / 2), h: Math.min(most, Math.ceil(names.length / cols) * row + size / 2) };
}

/** Places the legend at its side and takes that side from what is free. */
function takeLegend(f: Free, input: LayoutInput): Box | null {
	if (!input.opts.showLegend) return null;
	const lg = legendOf(rec(input.option));
	const side = input.opts.legendPos as Side;
	const { w, h } = legendSize(f, side, input);
	const { W, H } = f;
	const least = { l: offset(lg.left, W), r: offset(lg.right, W), t: offset(lg.top, H), b: offset(lg.bottom, H) };
	const edge = (v: number | null, total: number): number => clamp(v ?? 0, 0, total * MOST.edge);
	if (side === "t" || side === "b") {
		const x = least.l !== null ? least.l : lg.left === "left" ? 0 : least.r !== null ? W - w - least.r : lg.left === "right" || lg.right === "right" ? W - w : (W - w) / 2;
		const box = { x: clamp(x, 0, W - w), y: 0, w, h };
		if (side === "t") {
			const beside = f.top.every((k) => !meetsAcross(k, box.x, w));
			box.y = Math.max(beside ? 0 : f.t, edge(least.t, H));
			f.t = Math.max(f.t, box.y + h + gap(H));
			f.top.push(box);
		} else {
			box.y = H - h - edge(least.b, H);
			f.b = box.y - gap(H);
		}
		return box;
	}
	const y = least.t !== null ? least.t : least.b !== null ? H - h - least.b : (f.t + f.b - h) / 2;
	const at = edge(side === "l" ? least.l : least.r, W);
	const box = { x: side === "l" ? at : W - w - at, y: clamp(y, f.t, f.b - h), w, h };
	if (side === "l") f.l = box.x + w + gap(W);
	else f.r = box.x - gap(W);
	return box;
}

interface AxisName {
	/** 0 for the category (or x) axis, 1 for the value axis. */
	readonly index: 0 | 1;
	readonly upright: boolean;
	readonly at: "low" | "middle" | "high";
	readonly turn: number;
	readonly w: number;
	readonly h: number;
}

/** The name of an axis as the canvas has it; `upright` is an axis that runs up. */
function axisName(f: Free, ax: Rec, index: 0 | 1, upright: boolean, size: number): AxisName | null {
	const name = text(ax.name);
	if (!name) return null;
	const loc = ax.nameLocation;
	const at = middle(loc) ? "middle" : (loc === "start") === (ax.inverse === true) ? "high" : "low";
	const set = degrees(ax.nameRotate);
	// Degrees run the other way in the file. A name in the middle runs along its axis, one at an end does not
	const turn = -(set ?? (at === "middle" && upright ? 90 : 0)) || 0;
	const a = (Math.abs(turn) * Math.PI) / 180;
	const [sin, cos] = [Math.abs(Math.sin(a)), Math.abs(Math.cos(a))];
	const w = widthOf(name, size) + 2 * INSET_X;
	const h = linesOf(name) * size * LINE + 2 * INSET_Y;
	// Across the plot area a name takes room from it; along it only the chart is the limit
	const sides = upright === (at === "middle");
	const mostW = f.W * (sides ? (upright ? MOST.name : MOST.nameWide) : 1);
	return { index, upright, at, turn, w: Math.min(mostW, w * cos + h * sin), h: Math.min(sides ? f.H : f.H * MOST.name, w * sin + h * cos) };
}

/** Room the labels of the axes need outside the inner plot area. */
interface LabelRoom {
	readonly l: number;
	readonly t: number;
	readonly b: number;
	/** The value axis runs down, so the labels of the category axis are at the top. */
	readonly crossTop: boolean;
}

function labelRoom(input: LayoutInput, xAx: Rec, yAx: Rec, flat: boolean): LabelRoom {
	const { opts, data } = input;
	const shown = (ax: Rec): boolean => rec(ax.axisLabel).show !== false;
	const numbers = data.flatMap((d) => d.values).filter((v): v is number => typeof v === "number" && isFinite(v));
	const cats = (data[0]?.labels ?? []).map(text);
	const numeric = numbers.length ? [text(Math.round(Math.max(...numbers.map(Math.abs))))] : ["0"];
	const catSize = px(opts.catAxisLabelFontSize);
	const valSize = px(opts.valAxisLabelFontSize);
	const [below, belowSize, beside, besideSize] = flat ? [numeric, valSize, cats, catSize] : [cats, catSize, numeric, valSize];
	const wide = (list: string[], size: number): number => Math.max(0, ...list.map((s) => widthOf(s, size)));
	const turn = flat ? 0 : (Math.abs(Number(opts.catAxisLabelRotate) || 0) * Math.PI) / 180;
	const row = shown(xAx) ? wide(below, belowSize) * Math.sin(turn) + belowSize * LINE * Math.cos(turn) + LABEL_GAP : LABEL_GAP / 2;
	const half = shown(yAx) && !flat ? (besideSize * LINE) / 2 : 0;
	const crossTop = !flat && yAx.inverse === true;
	return { l: shown(yAx) ? wide(beside, besideSize) + LABEL_GAP : LABEL_GAP / 2, t: crossTop ? row : half, b: crossTop ? half : row, crossTop };
}

/** The plot area as the grid has it, in shares of the chart, without a thought for what else is there. ⚠ Fixed on
 *  purpose: left free, PowerPoint sizes it by the legend and the labels, the largest difference from the canvas.
 *  Without a grid the top leaves room for the title, which PowerPoint lays out itself; how much follows the title
 *  size, at least 0.14 for the padding of the title's own box. */
function gridArea({ w, h, option, opts }: LayoutInput): Place {
	const g = rec(rec(option).grid);
	const fr = (v: unknown, tot: number, d: number): number => {
		const n = settingNumber(v);
		return n === undefined ? d : Math.max(0, Math.min(0.4, n / tot));
	};
	const L = fr(g.left, w, 0.06);
	const R = fr(g.right, w, 0.04);
	const T = fr(g.top, h, opts.showTitle ? Math.min(0.35, Math.max(0.14, (px(opts.titleFontSize) * 2.4) / h)) : 0.08);
	const B = fr(g.bottom, h, opts.showLegend ? 0.16 : 0.08);
	return { x: L, y: T, w: Math.max(0.2, 1 - L - R), h: Math.max(0.2, 1 - T - B) };
}

/** Names that stand beside, above or below the plot area take that room; the places along it are filled in later. */
function takeNames(f: Free, names: readonly AxisName[], axisX: number, wantTop: number): Map<AxisName, { x: number; y: number }> {
	const at = new Map<AxisName, { x: number; y: number }>();
	const over = (n: AxisName): number => clamp(axisX - n.w / 2, f.l, f.r - n.w);
	// First what is left and right: how far a name over an axis may go depends on it
	for (const n of names) {
		if (n.upright !== (n.at === "middle")) continue;
		if (n.upright || n.at === "low") {
			at.set(n, { x: f.l, y: 0 });
			f.l += n.w;
		} else {
			f.r -= n.w;
			at.set(n, { x: f.r, y: 0 });
		}
	}
	for (const n of names) {
		if (at.has(n)) continue;
		if (n.upright && n.at === "high") {
			const x = over(n);
			const under = f.top.filter((k) => meetsAcross(k, x, n.w)).map((k) => k.y + k.h);
			f.t = Math.max(f.t, wantTop, n.h + Math.max(0, ...under));
			at.set(n, { x, y: f.t - n.h });
		} else {
			f.b -= n.h;
			at.set(n, { x: n.upright ? over(n) : 0, y: f.b });
		}
	}
	return at;
}

/** The largest label outside the slices of a pie. PowerPoint puts the labels of a doughnut on its ring. */
function sliceLabels(input: LayoutInput): { w: number; h: number } {
	const s = rec(seriesList(rec(input.option).series)[0]);
	const raw = Array.isArray(s.data) ? (s.data as unknown[]) : [];
	const most = { w: 0, h: 0 };
	pieLabelTexts(s, input.data[0]?.labels ?? []).forEach((said, i) => {
		const label = sliceLabel(s, raw[i]);
		if (!said || /^(?:inside|inner|center)/.test(text(label.position))) return;
		const size = px(fontPoints(label.fontSize) ?? TEXT_PT);
		const h = size * LINE;
		most.h = Math.max(most.h, input.type === "pie" ? linesOf(said) * h : h);
		most.w = Math.max(most.w, input.type === "pie" ? widthOf(said, size) : h);
	});
	return most;
}

/** A pie has no axis labels; the labels outside its slices get room beside the legend. The circle is as large as the
 *  shorter side of the plot area and in its middle, so at the sides there is often some already. */
function clearOfLegend(f: Free, input: LayoutInput, g: Place): Place {
	const { W, H } = f;
	const label = sliceLabels(input);
	const l = Math.max(g.x, f.l / W);
	const t = Math.max(g.y, f.t / H);
	const r = Math.min(g.x + g.w, f.r / W);
	const b = Math.min(g.y + g.h, f.b < H ? (f.b - Math.min(label.h, H * MOST.sliceLabel)) / H : 1);
	const h = Math.max(0.05, b - t);
	const want = Math.min(label.w, W * MOST.sliceLabel);
	const ends = (from: number, to: number): Place => ({ x: from, y: t, w: Math.max(0.05, to - from), h });
	if (!want || (!f.l && f.r === W)) return ends(l, r);
	// What is missing between the circle and the legend. Moving one end by d moves a circle bound by the height by d / 2
	const beside = (p: Place): number => (f.l ? p.x * W - f.l : f.r - (p.x + p.w) * W) + Math.max(0, (p.w * W - p.h * H) / 2);
	const missing = Math.max(0, want - beside(ends(l, r)));
	const spare = Math.max(0, (r - l) * W - h * H);
	const d = (missing * 2 <= spare ? missing * 2 : spare + (missing - spare / 2)) / W;
	return f.l ? ends(l + d, r) : ends(l, r - d);
}

/** Where everything stands in a native chart. */
export function chartLayout(input: LayoutInput): ChartLayout {
	const { w: W, h: H, opts, type } = input;
	const g = gridArea(input);
	const op = rec(input.option);
	const flat = opts.barDir === "bar";
	const pie = type === "pie" || type === "doughnut";
	const [xAx, yAx] = [rec(op.xAxis), rec(op.yAxis)];
	// Only bars can lie down in a native chart: a line over a category axis on the left comes out upright
	const [catAx, valAx] = type !== "scatter" && yAx.type === "category" && xAx.type !== "category" ? [yAx, xAx] : [xAx, yAx];
	const [below, beside] = flat ? [valAx, catAx] : [catAx, valAx];
	const f: Free = { W, H, l: 0, t: 0, r: W, b: H, top: [] };
	const names = pie
		? []
		: [axisName(f, catAx, 0, flat, px(opts.catAxisTitleFontSize)), axisName(f, valAx, 1, !flat, px(opts.valAxisTitleFontSize))].filter((n) => n !== null);
	if (!opts.showLegend && !names.length) return { plot: g, outer: false, legend: null, names: [null, null] };
	takeTitle(f, opts);
	const box = takeLegend(f, input);
	const share = (b: Box): Place => ({ x: b.x / W, y: b.y / H, w: b.w / W, h: b.h / H });
	const legend = box && share(box);
	if (pie) return { plot: clearOfLegend(f, input, g), outer: false, legend, names: [null, null] };

	const room = labelRoom(input, below, beside, flat);
	const at = takeNames(f, names, g.x * W, g.y * H - room.t);
	const l = Math.max(f.l, g.x * W - room.l);
	const t = Math.max(f.t, g.y * H - room.t);
	const plot = { x: l, y: t, w: Math.min(f.r, (g.x + g.w) * W) - l, h: Math.min(f.b, (g.y + g.h) * H + room.b) - t };
	// A grid that ends before the free space starts: what is free is all there is
	if (plot.w < W * 0.05) Object.assign(plot, { x: f.l, w: f.r - f.l });
	if (plot.h < H * 0.05) Object.assign(plot, { y: f.t, h: f.b - f.t });
	const lineY = room.crossTop ? plot.y + room.t : plot.y + plot.h - room.b;
	const placed: [NamePlace | null, NamePlace | null] = [null, null];
	for (const n of names) {
		const p = at.get(n) ?? { x: 0, y: 0 };
		if (n.at === "middle" && n.upright) p.y = clamp(plot.y + (plot.h - n.h) / 2, f.t, f.b - n.h);
		else if (n.at === "middle") p.x = clamp(plot.x + (plot.w - n.w) / 2, f.l, f.r - n.w);
		else if (!n.upright) p.y = clamp(lineY - n.h / 2, f.t, f.b - n.h);
		placed[n.index] = { x: clamp(p.x / W, 0, 1), y: clamp(p.y / H, 0, 1), turn: n.turn };
	}
	return { plot: share(plot), outer: true, legend, names: placed };
}

const n6 = (v: number): string => String(Number(v.toFixed(6)));
const manual = (p: { x: number; y: number; w?: number; h?: number }): string =>
	`<c:layout><c:manualLayout><c:xMode val="edge"/><c:yMode val="edge"/><c:x val="${n6(p.x)}"/><c:y val="${n6(p.y)}"/>` +
	(p.w === undefined || p.h === undefined ? "" : `<c:w val="${n6(p.w)}"/><c:h val="${n6(p.h)}"/>`) +
	"</c:manualLayout></c:layout>";

/** The chart part with the boxes the export library has no option for; the plot area's own it writes itself. */
export function patchChartLayout(xml: string, layout: ChartLayout): string {
	let out = layout.outer ? xml.replace(/(<c:layoutTarget val=")inner/, "$1outer") : xml;
	const lg = layout.legend;
	if (lg) out = out.replace(/(<c:legend><c:legendPos val="\w+"\/>)/, (head) => head + manual(lg));
	let i = 0;
	return out.replace(/<c:(catAx|valAx)>[\s\S]*?<\/c:\1>/g, (ax) => {
		const n = layout.names[i++];
		if (!n) return ax;
		return ax.replace(/(<c:title>[\s\S]*?)<a:bodyPr\/>([\s\S]*?)<c:layout\/>/, (_m, head: string, rest: string) => `${head}<a:bodyPr rot="${Math.round(n.turn * 60000)}" vert="horz"/>${rest}${manual(n)}`);
	});
}
