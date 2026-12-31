/* The interval ECharts picks for a value axis that has none of its own (X23). PowerPoint would pick another one, and
 * the minor grid lines with it. The answer comes from ECharts: a chart in its server mode, which has no element on
 * the page and draws nothing on screen, is given the parts of the option that can move the scale, asked, and disposed.
 * Working it out here would mean copying the rules for stacks, splitNumber, minInterval, scale, boundaryGap and more. */
import { init } from "echarts/dist/echarts.esm.min.mjs";
import { axisStep } from "../model/option-number";
import { cloneJson, isObj, type Rec } from "../model/util";
import { chartSafeOption } from "../render/chart";

/** What PowerPoint will have on the axis. */
export interface Plotted {
	/** The exported values of each series. */
	readonly values: readonly (readonly unknown[])[];
	/** Whether PowerPoint puts the series on top of each other. */
	readonly stacked: boolean;
	/** Whether the canvas does so and PowerPoint does not: stacked lines. */
	readonly unstacked: boolean;
	/** An area always starts at 0 there, other charts only when their values are not close together. */
	readonly area: boolean;
	readonly min: number | undefined;
	readonly max: number | undefined;
}

type Key = "xAxis" | "yAxis";
type Range = readonly [number, number];

interface Scale {
	readonly type: string;
	getInterval(): number;
	getExtent(): [number, number];
	getTicks(): { value: number }[];
	isBlank(): boolean;
}
interface Rect {
	readonly x: number;
	readonly y: number;
	readonly width: number;
	readonly height: number;
}
interface Model {
	getComponent(key: string, index: number): { axis?: { scale: Scale; grid?: { getRect(): Rect } } } | undefined;
}

/* Everything else of an option leaves the scale of an axis alone: titles, tooltips, colors, pictures. */
const KEYS = ["xAxis", "yAxis", "grid", "legend", "series", "dataset", "dataZoom"];
/* Options that hold several versions of the chart: which one is drawn depends on the size, or changes. */
const VERSIONS = ["baseOption", "options", "media", "timeline"];

/** Disposes a chart. One that ECharts could not finish drawing can fail at that too, before its timer is stopped:
 *  the drawing surface below it is disposed then. Nothing of this is an error of the export. */
function discard(inst: ReturnType<typeof init>): void {
	for (const end of [() => inst.dispose(), () => inst.getZr().dispose()]) {
		try {
			return end();
		} catch {
			// The next one
		}
	}
}

/** Reads something from the canvas: a chart with the parts of the option that can move its scales, or null when it is
 *  not known which version of the option is drawn, or when ECharts rejects it. The scales do not depend on the size. */
function onCanvas<T>(op: Rec, read: (model: Model) => T, { w, h } = { w: 480, h: 320 }): T | null {
	if (VERSIONS.some((k) => op[k] !== undefined && op[k] !== null)) return null;
	const part: Rec = { animation: false };
	for (const k of KEYS) if (op[k] !== undefined) part[k] = op[k];
	// Undisposed, a chart in this mode keeps a timer
	let inst: ReturnType<typeof init> | undefined;
	try {
		inst = init(null, null, { renderer: "svg", ssr: true, width: w, height: h });
		inst.setOption(chartSafeOption(cloneJson(part)) as Parameters<typeof inst.setOption>[0]);
		return read((inst as unknown as { getModel(): Model }).getModel());
	} catch {
		return null;
	} finally {
		if (inst) discard(inst);
	}
}

/** The interval and the range of the axis on the canvas, or null when it has no fixed interval there (a logarithmic
 *  or time axis). */
const ask = (op: Rec, key: Key): { step: number; range: Range } | null =>
	onCanvas(op, (model) => {
		const scale = model.getComponent(key, 0)?.axis?.scale;
		const step = scale?.type === "interval" ? axisStep(Number(scale.getInterval().toPrecision(12))) : undefined;
		return scale && step !== undefined ? { step, range: scale.getExtent() } : null;
	});

/** What all axes of this kind have on the canvas, to be compared with those of another option: the ends, the ticks
 *  (from -10 to 30 they can be 5 or 10 apart), and whether there is any value, as an axis without one is not drawn. */
export const valueRanges = (op: Rec, key: Key): string | null =>
	onCanvas(op, (model) =>
		JSON.stringify((Array.isArray(op[key]) ? (op[key] as unknown[]) : [0]).map((_ax, i) => {
			const scale = model.getComponent(key, i)?.axis?.scale;
			return scale && [scale.getExtent(), scale.getTicks().map((t) => t.value), scale.isBlank()];
		})),
	);

/** The ends of the first x and the first y axis on the canvas, each null when it has none; null when the canvas is not
 *  known. */
export const axisRanges = (op: Rec): Readonly<Record<Key, Range | null>> | null =>
	onCanvas(op, (model) => {
		const ends = (key: Key): Range | null => {
			const range = model.getComponent(key, 0)?.axis?.scale.getExtent();
			return range?.every(isFinite) ? range : null;
		};
		return { xAxis: ends("xAxis"), yAxis: ends("yAxis") };
	});

/** The ends of an axis and the distance of its major lines. */
export interface AxisEnds {
	readonly min: number;
	readonly max: number;
	readonly interval: number | undefined;
}

/** Where the plot area is on the canvas, in shares of the chart, and how its two axes run. One that does not count in
 *  equal steps has no ends here: a native chart has it another way. */
export interface CanvasPlot {
	readonly area: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
	readonly x: AxisEnds | null;
	readonly y: AxisEnds | null;
}

const exact = (n: number): number => Number(n.toPrecision(12));

function endsOf(scale: Scale): AxisEnds | null {
	const [min, max] = scale.getExtent();
	return scale.type === "interval" && isFinite(min) && isFinite(max) ? { min: exact(min), max: exact(max), interval: axisStep(exact(scale.getInterval())) } : null;
}

/** The plot area of a chart of this size whose axes both have numbers; null for any other, and when it is not known. */
export const canvasPlot = (op: Rec, size: { readonly w: number; readonly h: number }): CanvasPlot | null =>
	onCanvas(op, (model): CanvasPlot | null => {
		const [x, y] = [model.getComponent("xAxis", 0)?.axis, model.getComponent("yAxis", 0)?.axis];
		const rect = x?.grid?.getRect();
		if (!x || !y || !rect || ![x, y].every((a) => ["interval", "log"].includes(a.scale.type))) return null;
		return { area: { x: rect.x / size.w, y: rect.y / size.h, w: rect.width / size.w, h: rect.height / size.h }, x: endsOf(x.scale), y: endsOf(y.scale) };
	}, size);

const numbers = (list: readonly unknown[]): number[] => list.filter((v) => typeof v === "number");

/** Lowest and highest value; of a stack, the totals above and below 0. */
function rangeOf(values: Plotted["values"], stacked: boolean): Range {
	let [lo, hi] = [Infinity, -Infinity];
	const add = (v: number): void => {
		lo = Math.min(lo, v);
		hi = Math.max(hi, v);
	};
	if (!stacked) for (const row of values) numbers(row).forEach(add);
	else {
		for (let i = 0; i < Math.max(...values.map((row) => row.length)); i++) {
			const here = numbers(values.map((row) => row[i]));
			add(here.reduce((sum, v) => sum + Math.max(0, v), 0));
			add(here.reduce((sum, v) => sum + Math.min(0, v), 0));
		}
	}
	return lo <= hi ? [lo, hi] : [0, 0];
}

const from0 = ([lo, hi]: Range): number => Math.max(hi, 0) - Math.min(lo, 0);

/** The length of the axis in PowerPoint. Ends that are not set are its own choice: 0 is on the axis, unless the
 *  values differ by less than a sixth of the largest one. Microsoft documents that rule for all but area charts. */
function spanThere(p: Plotted): number {
	const [lo, hi] = rangeOf(p.values, p.stacked);
	const close = !p.area && lo * hi > 0 && hi - lo <= Math.max(Math.abs(lo), Math.abs(hi)) / 6;
	return (p.max ?? (close ? hi : Math.max(hi, 0))) - (p.min ?? (close ? lo : Math.min(lo, 0)));
}

/* PowerPoint may have more on the axis than the canvas: series the legend hides, 0 where scale leaves it out. An
   interval made for the canvas can then be far too small. It is kept up to this many minor lines, sixteen steps of
   five parts, or twice as many as on the canvas; above MOST there is less than a pixel or two for each. */
const FINE = 80;
const MOST = 300;

function readable(line: number, range: Range, p: Plotted): boolean {
	const there = spanThere(p);
	if (!isFinite(there) || there < 0 || (there === 0 && (p.min !== undefined || p.max !== undefined))) return false;
	// Stacked lines lie flat there: with the interval of the stack they would have hardly a line left
	if (p.unstacked && from0(rangeOf(p.values, true)) > 2 * from0(rangeOf(p.values, false))) return false;
	const here = (range[1] - range[0]) / line;
	return Math.max(here, there / line) <= MOST && there / line <= Math.max(FINE, 2 * here);
}

/** The interval of the canvas for the native chart, or null to leave it to PowerPoint. `parts` is into how many the
 *  minor lines divide it. With two value axes there is no one answer: they share one axis in the native chart. */
export function canvasStep(op: Rec, key: Key, parts: number, p: Plotted): number | null {
	const axis = op[key];
	if (Array.isArray(axis) && axis.filter(isObj).length !== 1) return null;
	// Of a part that is no whole number the canvas starts anew at every major line, PowerPoint does not
	if (!Number.isInteger(parts)) return null;
	const got = ask(op, key);
	// A step longer than the axis is nowhere on the canvas; in PowerPoint it would take the numbers off the axis
	if (!got || got.step > (got.range[1] - got.range[0]) * (1 + 1e-9)) return null;
	return readable(got.step / parts, got.range, p) ? got.step : null;
}
