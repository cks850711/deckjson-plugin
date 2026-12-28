// @vitest-environment happy-dom
/* X23: with minor grid lines and no interval of its own, an axis of a native chart gets the interval of the canvas.
 * The answers come from ECharts itself: the ticks of the whole chart, not of the reduced one the export asks. */
import { init } from "echarts/dist/echarts.esm.min.mjs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { exportLabelsFor } from "../../src/core/export/labels";
import { nativeMap } from "../../src/core/export/native-chart";
import { chart, deckOf, exportZip, page, type Rec } from "./export-zip-helpers";

vi.mock("echarts/dist/echarts.esm.min.mjs", async (original) => {
	const real = await original<typeof import("echarts/dist/echarts.esm.min.mjs")>();
	return { ...real, init: vi.fn(real.init) };
});

const made = vi.mocked(init);
afterEach(() => {
	made.mockClear();
	vi.unstubAllGlobals();
});

interface Scale {
	getTicks(): { value: number }[];
	getMinorTicks(parts: number): number[][];
	getExtent(): [number, number];
}
type Key = "xAxis" | "yAxis";

/** What the canvas draws on a value axis: the distance of its lines, major and minor, and its range. */
function drawn(option: Rec, key: Key, parts = 5): { major: number; minor: number; span: number } {
	const inst = init(null, null, { renderer: "svg", ssr: true, width: 731, height: 417 });
	try {
		inst.setOption({ ...structuredClone(option), animation: false });
		const axis = (inst as unknown as { getModel(): { getComponent(k: string, i: number): { axis: { scale: Scale } } } }).getModel().getComponent(key, 0).axis;
		const at = axis.scale.getTicks().map((t) => t.value);
		// The ends of the axis can cut the first or the last step short
		const steps = at.slice(1).map((v, i) => v - (at[i] ?? 0));
		const longest = Math.max(...steps);
		const inside = axis.scale.getMinorTicks(parts)[steps.indexOf(longest)] ?? [];
		const minor = inside.length > 1 ? (inside[1] ?? 0) - (inside[0] ?? 0) : longest / parts;
		const [lo, hi] = axis.scale.getExtent();
		// With three lines at most both steps can be short, but not the distance of the minor lines
		return { major: at.length > 3 ? longest : minor * parts, minor, span: hi - lo };
	} finally {
		inst.dispose();
	}
}

interface Written {
	major: unknown;
	minor: unknown;
	lost: boolean;
	range: unknown[];
}
function written(option: Rec, key: Key): Written {
	const m = nativeMap(option, exportLabelsFor("en"));
	if (!m.ok) throw new Error(m.reason);
	const first = key === "xAxis" && m.type === "scatter";
	const [side, x] = first ? ["cat", m.extras.axes[0]] : ["val", m.extras.axes[1]];
	const o = m.opts;
	return { major: o[`${side}AxisMajorUnit`], minor: x?.minor?.unit, lost: m.drop.includes("minorGridInterval"), range: [o[`${side}AxisMinVal`], o[`${side}AxisMaxVal`]] };
}

const near = (got: unknown, want: number): boolean => typeof got === "number" && Math.abs(got - want) <= Math.abs(want) * 1e-9;

const MINOR: Rec = { minorSplitLine: { show: true } };
const names = ["a", "b", "c", "d"];
const cat: Rec = { type: "category", data: names };
const col = (valAx: unknown, data: unknown = [10, 20, 30, 37], s: Rec = {}): Rec => ({ xAxis: cat, yAxis: valAx, series: [{ type: "bar", data, ...s }] });
/** Asserts that both units are those of the canvas, and nothing is reported. */
function same(option: Rec, key: Key = "yAxis", parts = 5): void {
	const want = drawn(option, key, parts);
	const got = written(option, key);
	expect([near(got.major, want.major), near(got.minor, want.minor), got.lost], JSON.stringify({ got, want })).toEqual([true, true, false]);
}

describe("X23 the interval of the canvas", () => {
	it.each<[string, Rec, Key?, number?]>([
		["a column chart", col(MINOR)],
		["bars lying down", { xAxis: MINOR, yAxis: cat, series: [{ type: "bar", data: [10, 20, 30, 37] }] }, "xAxis"],
		["a line chart", col(MINOR, [3, 8, 1, 9], { type: "line" })],
		["an area chart", col(MINOR, [3, 8, 1, 9], { type: "line", areaStyle: {} })],
		["stacked columns", { xAxis: cat, yAxis: MINOR, series: [90, 80, 70].map((v) => ({ type: "bar", stack: "s", data: [v, v, v, v] })) }],
		["the x axis of a scatter chart", { xAxis: MINOR, yAxis: {}, series: [{ type: "scatter", data: [[1, 200], [44, 900]] }] }, "xAxis"],
		["the y axis of a scatter chart", { xAxis: {}, yAxis: MINOR, series: [{ type: "scatter", data: [[1, 200], [44, 900]] }] }],
		["values below 0", col(MINOR, [-120, 40, -7, 3])],
		["small numbers", col(MINOR, [2e-7, 9e-7, 4e-7])],
		["large numbers", col(MINOR, [2e15, 9e15, 4e15])],
		["equal values", col(MINOR, [7, 7, 7, 7])],
		["only zeros", col(MINOR, [0, 0, 0])],
		["empty points", col(MINOR, [null, "-", 12, ""])],
		["no value at all", col(MINOR, ["-", null])],
		["splitNumber", col({ ...MINOR, splitNumber: 10 })],
		["minInterval", col({ ...MINOR, minInterval: 25 })],
		["maxInterval", col({ ...MINOR, maxInterval: 4 })],
		["scale", col({ ...MINOR, scale: true }, [100, 120, 135], { type: "line" })],
		["a lower end", col({ ...MINOR, min: 5 })],
		["an upper end", col({ ...MINOR, max: 100 })],
		["room at the ends", col({ ...MINOR, boundaryGap: ["20%", "20%"] })],
		["four parts", col({ ...MINOR, minorTick: { splitNumber: 4 } }), "yAxis", 4],
		["a list with one axis", col([{ ...MINOR, splitNumber: 8 }])],
	])("X23 %s", (_what, option, key, parts) => same(option, key, parts));

	it("X23 is written into the file, and the ends of the axis are not", async () => {
		const { zip, problems } = await exportZip(deckOf([page("p1", [chart("c", col(MINOR), { native: true })])]));
		expect(problems).toEqual([]);
		const xml = (await zip.file(/^ppt\/charts\/chart\d+\.xml$/)[0]?.async("string")) ?? "";
		const [, v = ""] = /<c:valAx>([\s\S]*)<\/c:valAx>/.exec(xml) ?? [];
		expect(v).toMatch(/<c:majorUnit val="10"\/><c:minorUnit val="2"\/>$|<c:majorUnit val="10"\/>\s*<c:minorUnit val="2"\/>\s*$/);
		expect(v).not.toMatch(/<c:(min|max)\b/);
	});

	it("X23 an interval of the user stays the one that is written", () => {
		expect(written(col({ ...MINOR, interval: 7 }), "yAxis")).toMatchObject({ major: 7, minor: 1.4, lost: false });
		expect(made).not.toHaveBeenCalled();
	});

	it("X23 on a scatter chart only the axis with minor lines gets one", () => {
		const option = { xAxis: {}, yAxis: MINOR, series: [{ type: "scatter", data: [[1, 2], [3, 4]] }] };
		expect(written(option, "xAxis").major).toBeUndefined();
		expect(written(option, "yAxis").major).toBe(1);
	});
});

/** The same numbers in every run (mulberry32). */
function random(seed: number): () => number {
	let a = seed;
	return () => {
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

describe("X23 random charts", () => {
	const r = random(23);
	const one = <T,>(list: readonly T[]): T => list[Math.floor(r() * list.length)] as T;
	const maybe = (p: number, v: () => Rec): Rec => (r() < p ? v() : {});

	function values(n: number): unknown[] {
		const size = 10 ** one([-6, -2, 0, 1, 2, 3, 5, 9]);
		const [lo, hi] = one([[0, 1], [0.2, 1], [-1, 1], [-1, -0.1], [0.9, 1], [5, 7], [1, 1]] as const);
		return Array.from({ length: n }, () => (r() < 0.08 ? one([null, "-", ""]) : Number(((lo + (hi - lo) * r()) * size).toPrecision(one([1, 3, 8])))));
	}

	function axis(all: readonly unknown[]): Rec {
		const nums = all.filter((v) => typeof v === "number");
		const [lo, hi] = [Math.min(0, ...nums), Math.max(0, ...nums)];
		const span = hi - lo || 1;
		// Two digits: ECharts rounds its ticks, and a third of something would no longer be told apart from that
		const short = (v: number): number => Number(v.toPrecision(2));
		return {
			...MINOR,
			...maybe(0.5, () => ({ type: "value" })),
			...maybe(0.2, () => ({ splitNumber: one([2, 3, 7, 10]) })),
			...maybe(0.1, () => ({ minInterval: span > 3 ? 1 : short(span / 3) })),
			...maybe(0.1, () => ({ maxInterval: short(span / one([3, 8])) })),
			...maybe(0.2, () => ({ scale: true })),
			...maybe(0.15, () => ({ min: lo - span * r() })),
			...maybe(0.15, () => ({ max: hi + span * r() })),
			...maybe(0.1, () => ({ boundaryGap: one([["10%", "10%"], [0, "30%"]]) })),
			...maybe(0.1, () => ({ inverse: true })),
			...maybe(0.2, () => ({ minorTick: { show: true, splitNumber: one([2, 4, 5, 10]) } })),
		};
	}

	function build(): { option: Rec; keys: Key[] } {
		const kind = one(["column", "lying", "line", "area", "scatter", "stackedColumn", "stackedArea"]);
		const n = 2 + Math.floor(r() * 9);
		const rows = Array.from({ length: 1 + Math.floor(r() * 4) }, () => values(n));
		const rest: Rec = { title: { text: "T", subtext: "s" }, legend: { bottom: 0 }, tooltip: {}, grid: { left: 10, containLabel: true } };
		if (kind === "scatter") {
			const xs = values(n);
			const series = rows.map((row, i) => ({ type: "scatter", name: `s${i}`, data: row.map((v, k) => [xs[k], v]) }));
			// A point without one of its two numbers is not drawn, but the other one still counts for its axis
			return { option: { ...rest, xAxis: axis(xs), yAxis: axis(rows.flat()), series }, keys: ["xAxis", "yAxis"] };
		}
		const style: Rec = { ...(kind.includes("tacked") ? { stack: "s" } : {}), ...(kind.endsWith("rea") ? { type: "line", areaStyle: {} } : { type: kind === "line" ? "line" : "bar" }) };
		const series = rows.map((data, i) => ({ name: `s${i}`, data, ...style }));
		const c: Rec = { type: "category", data: Array.from({ length: n }, (_v, i) => `c${i}`) };
		const v = axis(rows.flat());
		return kind === "lying" ? { option: { ...rest, xAxis: v, yAxis: c, series }, keys: ["xAxis"] } : { option: { ...rest, xAxis: c, yAxis: v, series }, keys: ["yAxis"] };
	}

	// Takes 3 to 6 s, too close to the usual limit of 5 s
	it("X23 in 1,000 charts of all kinds the units are those of the canvas, or the list says they are not", () => {
		let [kept, left] = [0, 0];
		const wrong: string[] = [];
		for (let i = 0; i < 1000; i++) {
			const { option, keys } = build();
			const before = JSON.stringify(option);
			for (const key of keys) {
				const parts = ((option[key] as Rec).minorTick as Rec | undefined)?.splitNumber as number | undefined;
				const want = drawn(option, key, parts ?? 5);
				const got = written(option, key);
				const good = got.major === undefined ? got.minor === null && got.lost : near(got.major, want.major) && near(got.minor, want.minor);
				if (got.major === undefined) left++;
				else kept++;
				if (!good) wrong.push(`${key} ${JSON.stringify({ got, want })} ${before}`);
				const ax = option[key] as Rec;
				if (got.range[0] !== ax.min || got.range[1] !== ax.max) wrong.push(`ends ${before}`);
			}
			if (JSON.stringify(option) !== before) wrong.push(`changed ${before}`);
		}
		expect(wrong.slice(0, 3)).toEqual([]);
		expect(kept).toBeGreaterThan(1000);
		// Left to PowerPoint only where it would draw a great many lines
		expect(left / (kept + left)).toBeLessThan(0.05);
	}, 30_000);
});

describe("X23 left to PowerPoint, and on the list", () => {
	const big = [5000, 9000, 7000, 4000];
	it.each<[string, Rec, Key?]>([
		["two value axes", col([MINOR, {}])],
		["a logarithmic axis", col({ ...MINOR, type: "log" })],
		["a time axis", { xAxis: { ...MINOR, type: "time" }, yAxis: {}, series: [{ type: "scatter", data: [[1, 2], [3, 4]] }] }, "xAxis"],
		["an interval of 0", col({ ...MINOR, interval: 0 })],
		["ends that are swapped", col({ ...MINOR, min: 50, max: 10 })],
		["parts that are no whole number", col({ ...MINOR, minorTick: { splitNumber: 2.5 } })],
		["an interval longer than the axis, of which the canvas has only the two ends", col({ ...MINOR, minInterval: 1, max: 0.02 }, [0.01, 0.015])],
		["lines closer than anyone can see", col({ ...MINOR, maxInterval: 0.01 })],
		["a far larger series that the legend hides on the canvas", { legend: { selected: { b: false } }, xAxis: cat, yAxis: MINOR, series: [{ type: "bar", name: "a", data: [1, 2] }, { type: "bar", name: "b", data: big }] }],
		["stacked lines, which PowerPoint does not stack", { xAxis: cat, yAxis: MINOR, series: [1, 2, 3, 4].map(() => ({ type: "line", stack: "s", data: big })) }],
		["an option with several versions", { ...col(MINOR), media: [{ query: { minWidth: 10 }, option: { yAxis: { splitNumber: 20 } } }] }],
	])("X23 %s", (_what, option, key = "yAxis") => {
		const got = written(option, key);
		expect([got.major === undefined || got.major === 0, got.minor, got.lost]).toEqual([true, null, true]);
	});

	it("X23 what ECharts cannot draw is no error of the export", () => {
		const broken = col(MINOR, [1, 2], { type: "bar", encode: { y: { toString: 1 } }, coordinateSystem: "nowhere" });
		expect(written(broken, "yAxis")).toMatchObject({ minor: null, lost: true });
	});
});

describe("X23 side effects", () => {
	const kinds: Rec[] = [col({}), col({ scale: true }, [5, 6, 7], { type: "line" }), col({}, [1, 2], { type: "line", areaStyle: {}, stack: "s" }), { xAxis: {}, yAxis: {}, series: [{ type: "scatter", data: [[1, 2], [3, 4]] }] }];
	const withAxis = (op: Rec, more: Rec): Rec => ({ ...op, yAxis: { ...(op.yAxis as Rec), ...more } });
	async function part(option: Rec): Promise<string> {
		const { zip } = await exportZip(deckOf([page("p1", [chart("c", option, { native: true })])]));
		return (await zip.file(/^ppt\/charts\/chart\d+\.xml$/)[0]?.async("string")) ?? "";
	}

	it("X23 a chart without minor grid lines asks nothing and gets no interval", async () => {
		for (const op of kinds) {
			const plain = await part(op);
			expect(plain).not.toMatch(/<c:(major|minor)Unit/);
			for (const off of [{ minorSplitLine: { show: false } }, { minorTick: { show: true, splitNumber: 4 } }, { minorSplitLine: { show: true, lineStyle: { width: 0 } } }]) expect(await part(withAxis(op, off))).toBe(plain);
		}
		expect(made).not.toHaveBeenCalled();
	});

	it("X23 with minor grid lines nothing else of the chart changes", async () => {
		for (const op of kinds) {
			const got = await part(withAxis(op, MINOR));
			expect(got).toMatch(/<c:majorUnit/);
			expect(got.replace(/<c:minorGridlines>[\s\S]*?<\/c:minorGridlines>/, "").replace(/\s*<c:(major|minor)Unit val="[^"]*"\/>/g, "").replace(/\s+/g, "")).toBe((await part(op)).replace(/\s+/g, ""));
		}
	});

	it("X23 every chart made to ask is disposed, nothing is loaded and nothing is left on the page", () => {
		const load = vi.fn();
		vi.stubGlobal("fetch", load);
		vi.stubGlobal("Image", class { set src(v: string) { load(v); } });
		const nodes = document.querySelectorAll("*").length;
		const image = { symbol: "image://https://example.com/a.png", itemStyle: { color: { image: "https://example.com/b.png" } } };
		written({ ...col(MINOR, [1, 2], image), backgroundColor: { image: "https://example.com/c.png" }, graphic: [{ type: "image", style: { image: "https://example.com/d.png" } }] }, "yAxis");
		written(col({ ...MINOR, type: "log" }), "yAxis");
		written(col(MINOR, [1], { encode: { y: { toString: 1 } }, coordinateSystem: "nowhere" }), "yAxis");
		expect(made.mock.results.length).toBe(3);
		for (const m of made.mock.results) expect((m.value as { isDisposed(): boolean }).isDisposed()).toBe(true);
		expect(load).not.toHaveBeenCalled();
		expect(document.querySelectorAll("*").length).toBe(nodes);
	});
});
