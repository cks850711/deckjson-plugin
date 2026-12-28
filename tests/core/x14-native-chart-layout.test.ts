// @vitest-environment happy-dom
/* X14: the legend of a native chart keeps clear of the axis labels, and axis names stand where and how the canvas
 * draws them. Read back from the exported file: the boxes in it are manual layouts, so whether two of them meet
 * does not depend on what PowerPoint makes of the chart. */
import { describe, expect, it } from "vitest";
import { chart, deckOf, exportZip, page, type Rec } from "./export-zip-helpers";

const W = 574;
const H = 390;

async function chartDoc(option: Rec, extra: Rec = {}): Promise<Document> {
	const { zip, problems } = await exportZip(deckOf([page("p1", [chart("c", option, { native: true, w: W, h: H, ...extra })])]));
	expect(problems).toEqual([]);
	return new DOMParser().parseFromString((await zip.file(/^ppt\/charts\/chart\d+\.xml$/)[0]?.async("string")) ?? "", "application/xml");
}

const kid = (el: Element | undefined, ...path: string[]): Element | undefined =>
	path.reduce<Element | undefined>((at, tag) => Array.from(at?.children ?? []).find((k) => k.tagName === tag), el);
const val = (el: Element | undefined, ...path: string[]): string | null => kid(el, ...path)?.getAttribute("val") ?? null;
const order = (el: Element | undefined): string[] => Array.from(el?.children ?? []).map((k) => k.tagName.replace("c:", ""));

/** Edges as shares of the chart. */
interface Box {
	l: number;
	t: number;
	r: number;
	b: number;
}
interface Name {
	x: number;
	y: number;
	/** Degrees, clockwise as in the file; null when the file leaves it to PowerPoint. */
	turn: number | null;
	size: number;
	order: string[];
}
interface Layout {
	target: string | null;
	plot: Box;
	side: string | null;
	legend: Box | null;
	legendSize: number;
	legendOrder: string[];
	/** Category (or x) axis first. */
	names: [Name | null, Name | null];
	flat: boolean;
}

function boxOf(owner: Element | undefined): Box | null {
	const m = kid(owner, "c:layout", "c:manualLayout");
	if (!m) return null;
	expect([val(m, "c:xMode"), val(m, "c:yMode")]).toEqual(["edge", "edge"]);
	const [x, y, w, h] = ["c:x", "c:y", "c:w", "c:h"].map((t) => Number(val(m, t) ?? 0)) as [number, number, number, number];
	return { l: x, t: y, r: x + w, b: y + h };
}

function nameOf(axis: Element | undefined): Name | null {
	const title = kid(axis, "c:title");
	if (!title) return null;
	const at = boxOf(title);
	const rot = kid(title, "c:tx", "c:rich", "a:bodyPr")?.getAttribute("rot");
	const size = Number(title.getElementsByTagName("a:rPr")[0]?.getAttribute("sz") ?? 0) / 100;
	expect(at).not.toBeNull();
	return { x: at?.l ?? -1, y: at?.t ?? -1, turn: rot === null || rot === undefined ? null : Number(rot) / 60000, size, order: order(title) };
}

async function layout(option: Rec, extra: Rec = {}): Promise<Layout> {
	const root = (await chartDoc(option, extra)).getElementsByTagName("c:chart")[0];
	const plotArea = kid(root, "c:plotArea");
	const axes = Array.from(plotArea?.children ?? []).filter((k) => k.tagName === "c:catAx" || k.tagName === "c:valAx");
	const legend = kid(root, "c:legend");
	const plot = boxOf(plotArea);
	expect(plot).not.toBeNull();
	return {
		target: val(plotArea, "c:layout", "c:manualLayout", "c:layoutTarget"),
		plot: plot as Box,
		side: val(legend, "c:legendPos"),
		legend: boxOf(legend),
		legendSize: Number(legend?.getElementsByTagName("a:defRPr")[0]?.getAttribute("sz") ?? 0) / 100,
		legendOrder: order(legend),
		names: [nameOf(axes[0]), nameOf(axes[1])],
		flat: val(plotArea, "c:barChart", "c:barDir") === "bar",
	};
}

const apart = (a: Box, b: Box): boolean => a.r <= b.l + 1e-6 || b.r <= a.l + 1e-6 || a.b <= b.t + 1e-6 || b.b <= a.t + 1e-6;
const inside = (b: Box): boolean => b.l >= 0 && b.t >= 0 && b.r <= 1 + 1e-6 && b.b <= 1 + 1e-6 && b.r > b.l && b.b > b.t;

/** The least room a text needs, whatever the font: an em for each Chinese character, less than half for others. */
function least(text: string, n: Name): Box {
	const em = (n.size * 96) / 72;
	const long = [...text].reduce((a, c) => a + (c > "\u2e80" ? 1 : 0.4), 0) * em;
	const [w, h] = Math.abs(n.turn ?? 0) === 90 ? [em, long] : [long, em];
	return { l: n.x, t: n.y, r: n.x + w / W, b: n.y + h / H };
}

const cat = (more: Rec = {}): Rec => ({ type: "category", data: ["一月", "二月", "三月"], ...more });
const two = (type: string, more: Rec = {}): Rec[] => ["成長", "目標"].map((name, i) => ({ type, name, data: [10 + i, 20, 30], ...more }));
const grid = { left: 52, right: 20, top: 46, bottom: 44 };
const KINDS: Readonly<Record<string, (legend: unknown, names?: { cat?: Rec; val?: Rec }) => Rec>> = {
	column: (legend, n = {}) => ({ grid, legend, xAxis: cat(n.cat), yAxis: { ...n.val }, series: two("bar") }),
	"lying bar": (legend, n = {}) => ({ grid, legend, xAxis: { ...n.val }, yAxis: cat(n.cat), series: two("bar") }),
	line: (legend, n = {}) => ({ grid, legend, xAxis: cat(n.cat), yAxis: { ...n.val }, series: two("line") }),
	area: (legend, n = {}) => ({ grid, legend, xAxis: cat(n.cat), yAxis: { ...n.val }, series: two("line", { areaStyle: {} }) }),
	scatter: (legend, n = {}) => ({ grid, legend, xAxis: { ...n.cat }, yAxis: { ...n.val }, series: two("scatter", { data: [[1, 2], [3, 4]] }) }),
};
const SIDES: readonly [string, Rec][] = [["t", { top: 5 }], ["b", { bottom: 0 }], ["l", { left: 5 }], ["r", { right: 5 }]];

describe("X14 the legend of a native chart", () => {
	it.each(Object.keys(KINDS).flatMap((kind) => SIDES.map(([side, legend]) => [kind, side, legend] as const)))(
		"X14 a %s chart with the legend at %s: the plot area is laid out with its axis labels, beside the legend",
		async (kind, side, legend) => {
			const got = await layout(KINDS[kind]?.(legend) ?? {});
			expect(got.side).toBe(side);
			// "outer" is the plot area with its axis labels: only then do the labels stay in the box as well
			expect(got.target).toBe("outer");
			const box = got.legend as Box;
			expect(inside(box) && inside(got.plot)).toBe(true);
			expect(apart(box, got.plot)).toBe(true);
			if (side === "t") expect(box.b).toBeLessThanOrEqual(got.plot.t + 1e-6);
			if (side === "b") expect(box.t).toBeGreaterThanOrEqual(got.plot.b - 1e-6);
			if (side === "l") expect(box.r).toBeLessThanOrEqual(got.plot.l + 1e-6);
			if (side === "r") expect(box.l).toBeGreaterThanOrEqual(got.plot.r - 1e-6);
			// The plot area keeps most of the chart
			expect((got.plot.r - got.plot.l) * (got.plot.b - got.plot.t)).toBeGreaterThan(0.5);
		},
	);

	it.each(["pie", "doughnut"])("X14 a %s keeps clear of the legend on every side", async (kind) => {
		for (const [side, legend] of SIDES) {
			const data = ["刮傷", "氣泡", "厚度"].map((name, i) => ({ name, value: i + 1 }));
			const got = await layout({ legend, series: [{ type: "pie", radius: kind === "pie" ? "70%" : ["40%", "70%"], data }] }, { w: 200, h: 200 });
			expect(got.side).toBe(side);
			expect(inside(got.legend as Box) && inside(got.plot) && apart(got.legend as Box, got.plot)).toBe(true);
		}
	});

	it("X14 a chart without a legend or axis names is laid out by its grid, as before", async () => {
		for (const legend of [undefined, { show: false, bottom: 0 }]) {
			const got = await layout(KINDS.column?.(legend) ?? {});
			expect(got).toMatchObject({ target: "inner", side: null, legend: null, names: [null, null] });
			expect(got.plot.l).toBeCloseTo(52 / W, 6);
			expect(got.plot.b).toBeCloseTo(1 - 44 / H, 6);
		}
	});

	it("X14 the plot area stays near the grid of the canvas, also when that leaves more room than needed", async () => {
		const near = await layout(KINDS.column?.({ bottom: 0 }) ?? {});
		expect(near.plot.r).toBeCloseTo(1 - 20 / W, 6);
		expect(near.plot.b).toBeGreaterThan(1 - 60 / H);
		const roomy = await layout({ ...KINDS.column?.({ bottom: 0 }), grid: { left: 150, right: 100, top: 120, bottom: 130 } });
		expect(roomy.plot.l * W).toBeGreaterThan(90);
		expect(roomy.plot.r).toBeCloseTo(1 - 100 / W, 6);
		expect(roomy.plot.t * H).toBeGreaterThan(100);
		expect((1 - roomy.plot.b) * H).toBeGreaterThan(90);
	});

	it("X14 the legend has room for all its entries, in as many lines as they need", async () => {
		const names = Array.from({ length: 12 }, (_x, i) => `很長的系列名稱第${String(i)}號`);
		const option = { ...KINDS.line?.({ bottom: 0, textStyle: { fontSize: 14 } }), series: names.map((name) => ({ type: "line", name, data: [1, 2, 3] })) };
		const got = await layout(option);
		const box = got.legend as Box;
		const em = (14 * 96) / 72;
		const perLine = Math.floor(((box.r - box.l) * W) / (10 * em));
		expect((box.b - box.t) * H).toBeGreaterThanOrEqual(Math.ceil(names.length / perLine) * em * 1.2);
		expect(apart(box, got.plot)).toBe(true);
	});

	it("X14 the size of the legend is written, since the room for it is computed from it", async () => {
		expect((await layout(KINDS.line?.({ bottom: 0 }) ?? {})).legendSize).toBe(12);
		expect((await layout(KINDS.line?.({ bottom: 0, textStyle: { fontSize: 20 } }) ?? {})).legendSize).toBe(20);
	});

	it("X14 the layout comes where the format wants it", async () => {
		const got = await layout(KINDS.line?.({ bottom: 0 }, { val: { name: "%" } }) ?? {});
		expect(got.legendOrder).toEqual(["legendPos", "layout", "overlay", "txPr"]);
		expect(got.names[1]?.order).toEqual(["tx", "layout", "overlay"]);
	});

	it.each<[string, Rec, string]>([
		["nothing set is the top, as on the canvas", {}, "t"],
		["only centered is the top as well", { left: "center" }, "t"],
		["top written as bottom", { top: "bottom" }, "b"],
		["a list of entries at the right", { orient: "vertical", right: 10, top: 20 }, "r"],
		["a list of entries at the left", { orient: "vertical", left: "left", top: "center" }, "l"],
		["a list of entries placed left at 'right'", { orient: "vertical", left: "right" }, "r"],
		["at the right, half way down", { right: 0, top: "middle" }, "r"],
		["in a corner, in one line", { top: 0, right: 10 }, "t"],
	])("X14 the side of the legend: %s", async (_name, legend, side) => {
		expect((await layout(KINDS.column?.(legend) ?? {})).side).toBe(side);
	});

	it("X14 the legend stands left, centered or right as set", async () => {
		const at = async (legend: Rec): Promise<Box> => (await layout(KINDS.column?.(legend) ?? {})).legend as Box;
		const mid = (b: Box): number => (b.l + b.r) / 2;
		expect((await at({ bottom: 0, left: 12 })).l).toBeCloseTo(12 / W, 6);
		expect((await at({ bottom: 0, right: 12 })).r).toBeCloseTo(1 - 12 / W, 6);
		expect(mid(await at({ bottom: 0 }))).toBeCloseTo(0.5, 6);
	});

	it("X14 a value axis that runs down has its category labels at the top: the legend there keeps clear too", async () => {
		const got = await layout(KINDS.column?.({ top: 0 }, { val: { inverse: true } }) ?? {});
		expect(got.target).toBe("outer");
		expect(got.legend?.b).toBeLessThanOrEqual(got.plot.t + 1e-6);
	});

	it.each([[120, 60], [90, 300], [60, 60]])("X14 in a chart of %i by %i the boxes still do not meet", async (w, h) => {
		for (const [, legend] of SIDES) {
			const got = await layout({ ...KINDS.column?.(legend, { cat: { name: "月份" }, val: { name: "數量" } }), title: { text: "標題" } }, { w, h });
			expect(inside(got.legend as Box) && inside(got.plot) && apart(got.legend as Box, got.plot)).toBe(true);
		}
	});
});

describe("X14 axis names of a native chart", () => {
	const named = (kind: string, c: Rec, v: Rec, legend: unknown = undefined): Rec => KINDS[kind]?.(legend, { cat: { name: "月份", ...c }, val: { name: "成長", ...v } }) ?? {};
	/** The names by the axis they stand at on the slide. */
	const across = (g: Layout): [Name, Name] => (g.flat ? [g.names[1], g.names[0]] : g.names) as [Name, Name];

	it.each(Object.keys(KINDS))("X14 the names of a %s chart are upright at the ends of their axes, as on the canvas by default", async (kind) => {
		const got = await layout(named(kind, {}, {}));
		const [x, y] = across(got);
		const [xText, yText] = got.flat ? ["成長", "月份"] : ["月份", "成長"];
		expect([x.turn, y.turn]).toEqual([0, 0]);
		// Above the vertical axis and right of the horizontal one, both clear of the plot area and its labels
		expect(least(yText, y).b).toBeLessThanOrEqual(got.plot.t);
		expect(y.x * W).toBeLessThan(52);
		expect(least(yText, y).r * W).toBeGreaterThan(52);
		expect(x.x).toBeGreaterThanOrEqual(got.plot.r - 1e-6);
		expect(least(xText, x).r).toBeLessThanOrEqual(1);
		expect(x.y).toBeGreaterThan(0.7);
		expect(got.target).toBe("outer");
	});

	it.each(Object.keys(KINDS))("X14 names in the middle of the axes of a %s chart: across below the labels, upwards left of them", async (kind) => {
		for (const place of ["middle", "center"]) {
			const got = await layout(named(kind, { nameLocation: place }, { nameLocation: place }));
			const [x, y] = across(got);
			const [xText, yText] = got.flat ? ["成長", "月份"] : ["月份", "成長"];
			expect([x.turn, y.turn]).toEqual([0, -90]);
			expect(x.y).toBeGreaterThanOrEqual(got.plot.b - 1e-6);
			expect(least(xText, x).b).toBeLessThanOrEqual(1);
			expect(least(yText, y).r).toBeLessThanOrEqual(got.plot.l + 1e-6);
			const center = (from: number, to: number): number => (from + to) / 2;
			expect(Math.abs(center(x.x, least(xText, x).r) - 0.5)).toBeLessThan(0.1);
			expect(Math.abs(center(y.y, least(yText, y).b) - 0.5)).toBeLessThan(0.12);
		}
	});

	it("X14 names at the start stand below the vertical axis and left of the horizontal one", async () => {
		const got = await layout(named("column", { nameLocation: "start" }, { nameLocation: "start" }));
		const [x, y] = across(got);
		expect(least("月份", x).r).toBeLessThanOrEqual(got.plot.l + 1e-6);
		expect(y.y).toBeGreaterThanOrEqual(got.plot.b - 1e-6);
	});

	it("X14 the end of an axis that runs down is at the bottom", async () => {
		const got = await layout(named("column", {}, { inverse: true }));
		expect(across(got)[1].y).toBeGreaterThanOrEqual(got.plot.b - 1e-6);
	});

	it.each([[0, 0], [90, -90], [-90, 90], [45, -45]])("X14 a name turned by %i keeps its turn", async (nameRotate, turn) => {
		const got = await layout(named("column", {}, { nameLocation: "middle", nameRotate }));
		expect(across(got)[1].turn).toBe(turn);
	});

	it("X14 the size of a name is written, 12 when the option has none", async () => {
		const got = await layout(named("column", { nameTextStyle: { fontSize: 18 } }, {}));
		expect(got.names.map((n) => n?.size)).toEqual([18, 12]);
	});

	it.each(SIDES)("X14 with the legend at %s the names keep clear of it and of the title", async (_side, legend) => {
		for (const place of ["start", "middle", "end"]) {
			for (const title of ["標題", "一個占滿整張圖表寬度而且會一路寫到軸名上方的很長的圖表標題"]) {
				const got = await layout({ ...named("column", { nameLocation: place }, { nameLocation: place }, legend), title: { text: title, textStyle: { fontSize: 14 } } });
				const [x, y] = across(got);
				const em = (14 * 96) / 72;
				const half = Math.min(0.5, (title.length * em) / W / 2);
				const head: Box = { l: 0.5 - half, t: 0, r: 0.5 + half, b: (em * 1.2) / H };
				for (const n of [least("月份", x), least("成長", y)]) {
					expect(inside(n)).toBe(true);
					expect([apart(n, got.legend as Box), apart(n, got.plot), apart(n, head)]).toEqual([true, true, true]);
				}
				expect(apart(least("月份", x), least("成長", y))).toBe(true);
			}
		}
	});
});
