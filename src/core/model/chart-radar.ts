/* Radar charts (C06): which of them the chart window edits, the scale of their spokes, and turning a chart with
 * categories into one and back. ECharts keeps the spokes in `radar.indicator`, each with an end of its own, and all
 * shapes in the data of one series. PowerPoint has one scale for all spokes and always one spoke straight up; what of
 * that a radar chart does not have is told by radarRefusal(). */
import { isScalar, scalarOf } from "./chart-number";
import { dataNumber, settingNumber } from "./option-number";
import { AXIS_REFS, labelsOf } from "./chart-places";
import { arr, cloneJson, isRec, text, type Rec } from "./util";

/** The parts of the option a radar chart is made of. */
export interface RadarParts {
	readonly radar: Rec;
	/** The spokes. */
	readonly marks: Rec[];
	readonly s: Rec;
	/** The shapes: each a list of values, or an object that has one. */
	readonly shapes: unknown[];
}

export interface RadarScale {
	readonly min: number;
	readonly max: number;
}

const isValues = (shape: unknown): boolean => Array.isArray(scalarOf(shape)) && (scalarOf(shape) as unknown[]).every(isScalar);

/** One radar with one series, whose shapes have a number for each spoke; null for anything else. */
export function radarParts(op: Rec, ss: readonly Rec[]): RadarParts | null {
	const [s] = ss;
	const all = Array.isArray(op.radar) ? (op.radar as unknown[]) : [op.radar];
	const [radar] = all;
	if (!s || ss.length > 1 || s.type !== "radar" || Number(s.radarIndex ?? 0) !== 0 || all.length > 1 || !isRec(radar)) return null;
	const [marks, shapes] = [arr(radar.indicator), arr(s.data)];
	return marks.length && marks.every(isRec) && shapes.length && shapes.every(isValues) ? { radar, marks, s, shapes } : null;
}

export const valuesOf = (shape: unknown): unknown[] => arr(scalarOf(shape));
/** `text` is what older options call the name. */
export const markName = (mark: Rec): string => text(mark.name ?? mark.text);

/** The ends of a spoke, or null when they depend on the numbers. With one end set ECharts puts the other at 0. */
export function scaleOf(mark: Rec): RadarScale | null {
	let [min, max] = [settingNumber(mark.min), settingNumber(mark.max)];
	if (max !== undefined && max > 0 && !min) min = 0;
	else if (min !== undefined && min < 0 && !max) max = 0;
	return min !== undefined && max !== undefined && max > min ? { min, max } : null;
}

/** The scale of all spokes, or null when they do not share one. */
export function sharedScale(marks: readonly Rec[]): RadarScale | null {
	const all = marks.map(scaleOf);
	const [first] = all;
	return first && all.every((x) => x?.min === first.min && x.max === first.max) ? first : null;
}

/** By how many spokes the first one is turned from straight up, against the clock; null when no spoke is up there. */
export function turnOf(radar: Rec, count: number): number | null {
	const steps = (((settingNumber(radar.startAngle) ?? 90) - 90) * count) / 360;
	const whole = Math.round(steps);
	return Math.abs(steps - whole) < 1e-6 ? ((whole % count) + count) % count : null;
}

/** Why a radar chart cannot be a native chart. */
export type RadarRefusal = "radarOther" | "radarScale" | "radarAngle" | "emptyData";

export function radarRefusal(op: Rec, ss: readonly Rec[]): RadarRefusal | null {
	const p = radarParts(op, ss);
	if (!p) return "radarOther";
	if (!p.shapes.some((x) => valuesOf(x).slice(0, p.marks.length).some((v) => dataNumber(v) !== null))) return "emptyData";
	if (!sharedScale(p.marks)) return "radarScale";
	return turnOf(p.radar, p.marks.length) === null ? "radarAngle" : null;
}

/* ---- the scale of a new chart ---- */

/** How many rings the canvas draws when the option does not say. */
const RINGS = 5;
/* Rings this far apart, times a power of ten. */
const STEPS = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8];
/** A scale is found within a few powers of ten, unless the numbers are at the limits of what a number can be. */
const POWERS = 10;
const exact = (n: number): number => Number(n.toPrecision(12));

/** The smallest round scale with five even rings that holds all numbers. It has whole ends unless all are below 1.
 *  At the limits of what a number can be there is none: then it ends where the numbers do. */
export function niceScale(numbers: readonly number[]): RadarScale {
	const lo = numbers.reduce((a, b) => Math.min(a, b), 0);
	const hi = numbers.reduce((a, b) => Math.max(a, b), 0);
	if (hi === lo) return { min: 0, max: RINGS };
	const whole = hi >= 1 || lo <= -1;
	const from = Math.floor(Math.log10((hi - lo) / RINGS)) - 1;
	for (let power = from; power < from + POWERS; power++) {
		for (const m of STEPS) {
			const step = exact(m * 10 ** power);
			const min = lo < 0 ? exact(Math.floor(exact(lo / step)) * step) : 0;
			const max = exact(min + RINGS * step);
			if (max >= hi && Number.isFinite(max) && (!whole || (Number.isInteger(min) && Number.isInteger(max)))) return { min, max };
		}
	}
	return { min: lo, max: hi };
}

const numbersOf = (shapes: readonly unknown[]): number[] => shapes.flatMap(valuesOf).map(dataNumber).filter((n) => n !== null);

/** Gives all spokes the same end; without a number the one that suits the data. */
export function setMax({ marks, shapes }: RadarParts, max: number | undefined): void {
	const nice = niceScale(numbersOf(shapes));
	for (const mark of marks) {
		mark.max = max ?? nice.max;
		if (max === undefined && nice.min < 0) mark.min = nice.min;
	}
}

/** Whether a number lies beyond the ends of its spoke. */
export function isBeyond(mark: Rec | undefined, value: unknown): boolean {
	const [n, scale] = [dataNumber(value), mark ? scaleOf(mark) : null];
	return n !== null && scale !== null && (n > scale.max || n < scale.min);
}

/* ---- from and to a chart with categories ---- */

const without = (o: Rec, ...keys: string[]): Rec => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
/** What the points of a chart with categories say besides their number waits here with each shape. */
const WAITING = "catPoints";
export const waitingOf = (shape: unknown): unknown[] | null => (isRec(shape) && Array.isArray(shape[WAITING]) ? (shape[WAITING] as unknown[]) : null);

function shapeOf(s: Rec, count: number): Rec {
	const data = arr(s.data);
	const value = Array.from({ length: count }, (_v, i) => dataNumber(scalarOf(data[i])));
	const rest = value.map((_v, i) => (isRec(data[i]) ? without(data[i], "value") : null));
	const hidden = s.showSymbol === false ? ["symbol"] : [];
	return { ...without(s, "type", "data", "id", "radarLook", ...hidden), value, ...(rest.some((r) => r && Object.keys(r).length) ? { [WAITING]: rest } : {}) };
}

/** The spokes and the look the chart had as a radar before. The ends are used again only when the names are still the
 *  same and the numbers still fit. */
function radarFor(names: readonly string[], shapes: readonly Rec[], before: unknown): Rec {
	const look = isRec(before) ? before : {};
	const old = arr(look.indicator).filter(isRec);
	const same = old.length === names.length && old.every((m, i) => markName(m) === names[i] && !shapes.some((x) => isBeyond(m, valuesOf(x)[i])));
	const { min, max } = niceScale(numbersOf(shapes));
	const fresh = names.map((name) => ({ name, max, ...(min < 0 ? { min } : {}) }));
	// PowerPoint has no shaded rings, and the names of ECharts are nearly too light to be read
	const usual = { radius: "65%", splitArea: { show: false }, axisName: { color: "#6E7079" } };
	return { ...(isRec(before) ? look : usual), indicator: same ? old : fresh };
}

/** A chart with categories becomes a radar chart: a spoke for each category, a shape for each series. The numbers are in
 *  the order of the categories. */
export function catToRadar(op: Rec, ss: readonly Rec[], catKey: "xAxis" | "yAxis"): void {
	const cats = labelsOf(op[catKey]);
	const count = ss.reduce((n, s) => Math.max(n, arr(s.data).length), cats.length);
	const names = Array.from({ length: Math.max(1, count) }, (_n, i) => cats[i] ?? "");
	const shapes = ss.map((s) => shapeOf(s, names.length));
	const before = ss.map((s) => s.radarLook).find(isRec);
	const { series, ...radar } = radarFor(names, shapes, before);
	for (const key of ["xAxis", "yAxis"]) Reflect.deleteProperty(op, key);
	op.radar = radar;
	const label = ss[0]?.label;
	// Labels that are alike are a setting of the whole chart
	const alike = isRec(label) && ss.every((s) => JSON.stringify(s.label) === JSON.stringify(label));
	op.series = [{ type: "radar", ...(isRec(series) ? series : { symbolSize: 0 }), ...(alike ? { label: cloneJson(label) } : {}), data: alike ? shapes.map((x) => without(x, "label")) : shapes }];
}

/** Whether the points of a shape are seen. A size of 0 leaves them out as "none" does, but for the canvas only a shape
 *  that has points at all has labels: so that is how they are left out here. */
export const hasPoints = (full: Rec): boolean => full.symbol !== "none" && settingNumber(full.symbolSize) !== 0;

/** Makes room for labels: points that are left out by name are left out by size. */
export function allowLabels({ s, shapes }: RadarParts): void {
	for (const x of [s, ...shapes]) {
		if (!isRec(x) || x.symbol !== "none") continue;
		x.symbolSize = 0;
		Reflect.deleteProperty(x, "symbol");
	}
}

/* What the shapes take from their series unless they say it themselves. */
const STYLES = ["itemStyle", "lineStyle", "areaStyle", "label"];

/** What a shape looks like, with all it takes from its series. */
export function fullShape(s: Rec, shape: unknown): Rec {
	const own = isRec(shape) ? shape : {};
	const styles = STYLES.filter((k) => isRec(s[k]) || isRec(own[k])).map((k) => [k, { ...(isRec(s[k]) ? s[k] : {}), ...(isRec(own[k]) ? own[k] : {}) }] as const);
	return { symbol: s.symbol, symbolSize: s.symbolSize, ...own, ...Object.fromEntries(styles) };
}

/** A radar chart becomes a chart with categories, still to be told which kind. */
export function radarToCat(op: Rec, { radar, marks, s, shapes }: RadarParts): void {
	const look = { ...radar, series: without(s, "type", "data", ...STYLES) };
	op.series = shapes.map((shape, n) => {
		const full = fullShape(s, shape);
		const [values, rest] = [valuesOf(shape), waitingOf(shape)];
		const data = marks.map((_m, i) => (isRec(rest?.[i]) && Object.keys(rest[i]).length ? { ...rest[i], value: values[i] ?? null } : (values[i] ?? null)));
		// That a radar chart has no points says nothing about another kind of chart, unless this shape says so itself
		const ownPoints = isRec(shape) ? shape : {};
		const unsaid = ["symbol", "symbolSize"].filter((k) => full[k] === undefined || (ownPoints[k] === undefined && !hasPoints(s)));
		const plain = without(full, "value", WAITING, ...AXIS_REFS, ...unsaid);
		return { ...plain, type: "line", data, ...(n === 0 ? { radarLook: look } : {}) };
	});
	Reflect.deleteProperty(op, "radar");
	op.xAxis = { type: "category", data: marks.map(markName) };
	op.yAxis = { type: "value" };
}
