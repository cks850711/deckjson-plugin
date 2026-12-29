// @vitest-environment happy-dom
/* X24: axes that run the other way (`inverse`) come out of a native chart as they are on the canvas. The canvas is
 * read off the SVG ECharts makes of the same option, the native chart off the exported file by the rules of
 * ISO/IEC 29500-1 for c:orientation, c:tickLblPos and c:crosses. */
import { init } from "echarts/dist/echarts.esm.min.mjs";
import { describe, expect, it } from "vitest";
import { exportLabelsFor } from "../../src/core/export/labels";
import { nativeMap } from "../../src/core/export/native-chart";
import { chart, deckOf, exportZip, page, type Rec } from "./export-zip-helpers";

const [W, H] = [600, 400];
const GRID = { left: 90, right: 90, top: 70, bottom: 70 };
const COLORS = ["AA0000", "00AA00", "0000AA"];
const CATS = ["aa", "bb", "cc"];

type Side = "left" | "right" | "top" | "bottom";
/** What a reader of the chart sees; the lists run from left to right or from top to bottom. */
interface Seen {
	cats: string[];
	catSide: Side;
	valSide: Side;
	/** Whether the values grow to the right, or upwards. */
	grows: boolean;
	/** The bars of one category, by color; empty when there are none side by side. */
	bars: string[];
}

interface Spot {
	text: string;
	x: number;
	y: number;
}
interface Canvas extends Seen {
	spots: Spot[];
}

function onCanvas(option: Rec, flat: boolean): Canvas {
	const inst = init(null, null, { renderer: "svg", ssr: true, width: W, height: H });
	inst.setOption({ animation: false, ...(JSON.parse(JSON.stringify(option)) as Rec) } as Parameters<typeof inst.setOption>[0]);
	const svg = inst.renderToSVGString();
	inst.dispose();
	const spots = [...svg.matchAll(/<text ([^>]*)>([^<]*)<\/text>/g)].map(([, attrs = "", text = ""]): Spot => {
		// A text that runs upwards has a matrix
		const [, x = "0", y = "0"] = /(?:translate\(|matrix\((?:[-\d.e]+,){4})([-\d.]+)[ ,]([-\d.]+)\)/.exec(attrs) ?? [];
		return { text, x: Number(x), y: Number(y) };
	});
	const sideOf = (at: Spot[], across: boolean): Side => {
		const mean = (k: "x" | "y"): number => at.reduce((a, s) => a + s[k], 0) / at.length;
		return across ? (mean("y") < H / 2 ? "top" : "bottom") : mean("x") < W / 2 ? "left" : "right";
	};
	const along = flat ? "y" : "x";
	const cats = spots.filter((s) => CATS.includes(s.text)).sort((a, b) => a[along] - b[along]);
	const nums = spots.filter((s) => s.text !== "" && !isNaN(Number(s.text))).sort((a, b) => Number(a.text) - Number(b.text));
	const [first, last] = [nums[0] as Spot, nums[nums.length - 1] as Spot];
	const rects = [...svg.matchAll(/<path d="M([-\d.]+) ([-\d.]+)l[^"]*Z" fill="#(\w{6})"/g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]), fill: (m[3] ?? "").toUpperCase() })).filter((r) => COLORS.includes(r.fill));
	// The bars of the category at the start: one for each series
	const one = rects.sort((a, b) => a[along] - b[along]).slice(0, new Set(rects.map((r) => r.fill)).size);
	return { cats: cats.map((s) => s.text), catSide: sideOf(cats, !flat), valSide: sideOf(nums, flat), grows: flat ? last.x > first.x : last.y < first.y, bars: one.map((r) => r.fill), spots };
}

const kid = (el: Element | undefined, ...path: string[]): Element | undefined =>
	path.reduce<Element | undefined>((at, tag) => Array.from(at?.children ?? []).find((k) => k.tagName === tag), el);
const val = (el: Element | undefined, ...path: string[]): string | null => kid(el, ...path)?.getAttribute("val") ?? null;

async function plotArea(option: Rec, extra: Rec = {}): Promise<Element> {
	const { zip, problems } = await exportZip(deckOf([page("p1", [chart("c", option, { native: true, w: W, h: H, ...extra })])]));
	expect(problems).toEqual([]);
	const doc = new DOMParser().parseFromString((await zip.file(/^ppt\/charts\/chart\d+\.xml$/)[0]?.async("string")) ?? "", "application/xml");
	return doc.getElementsByTagName("c:plotArea")[0] as Element;
}
const axesOf = (area: Element): [Element, Element] => Array.from(area.children).filter((k) => k.tagName === "c:catAx" || k.tagName === "c:valAx") as [Element, Element];
const down = (ax: Element): boolean => val(ax, "c:scaling", "c:orientation") === "maxMin";

/** The end of the other axis the labels of `ax` stand at. */
function labelsAtHigh(ax: Element): boolean {
	const place = val(ax, "c:tickLblPos");
	// "nextTo" is where the line is
	return place === "high" || (place === "nextTo" && val(ax, "c:crosses") === "max");
}
const sideIn = (high: boolean, other: Element, across: boolean): Side => (high !== down(other) ? (across ? "top" : "right") : across ? "bottom" : "left");

function inFile(area: Element): Seen {
	const [cat, value] = axesOf(area);
	const bar = kid(area, "c:barChart");
	const flat = val(bar, "c:barDir") === "bar";
	const texts = (el: Element | undefined): string[] => Array.from(el?.getElementsByTagName("c:v") ?? []).map((v) => v.textContent ?? "");
	const sers = Array.from(area.getElementsByTagName("c:ser"));
	const cats = texts(kid(sers[0], "c:cat"));
	// Lying down the first category is at the bottom, which is the end of a list from top to bottom
	const turned = <T>(list: T[]): T[] => (down(cat) !== flat ? [...list].reverse() : list);
	const beside = val(bar, "c:grouping") === "clustered";
	const colors = sers.map((s) => s.getElementsByTagName("a:srgbClr")[0]?.getAttribute("val") ?? "");
	return { cats: turned(cats), catSide: sideIn(labelsAtHigh(cat), value, !flat), valSide: sideIn(labelsAtHigh(value), cat, flat), grows: !down(value), bars: beside ? turned(colors) : [] };
}

const DATA = { "above 0": [[1, 2, 3], [3, 1, 2], [2, 2, 1]], "on both sides of 0": [[1, -2, 3], [3, 1, -2], [-1, 2, 1]], "below 0": [[-1, -2, -3], [-3, -1, -2], [-2, -2, -1]] };
type Kind = "column" | "stacked column" | "single column" | "lying bar" | "stacked lying bar" | "single lying bar" | "line" | "area";
const KINDS: readonly Kind[] = ["column", "stacked column", "single column", "lying bar", "stacked lying bar", "single lying bar", "line", "area"];
const TURNS: readonly (readonly [string, Rec, Rec])[] = [["the category axis", { inverse: true }, {}], ["the value axis", {}, { inverse: true }], ["both axes", { inverse: true }, { inverse: true }]];
const isFlat = (kind: Kind): boolean => kind.includes("lying");

function plot(kind: Kind, cat: Rec, value: Rec, more: Rec = {}, data: number[][] = DATA["above 0"]): Rec {
	const rows = kind.startsWith("single") ? data.slice(0, 1) : data;
	const style = kind === "line" ? { type: "line" } : kind === "area" ? { type: "line", areaStyle: {} } : { type: "bar", ...(kind.startsWith("stacked") ? { stack: "s" } : {}) };
	const c = { type: "category", data: CATS, ...cat };
	return {
		grid: GRID,
		...(isFlat(kind) ? { xAxis: value, yAxis: c } : { xAxis: c, yAxis: value }),
		series: rows.map((d, i) => ({ name: `s${i}`, data: d, itemStyle: { color: `#${COLORS[i] ?? ""}` }, ...style })),
		...more,
	};
}
const dropped = (option: Rec): string[] => {
	const m = nativeMap(option, exportLabelsFor("en"));
	return m.ok ? m.drop : ["not native"];
};
/** Both views; the bars are compared only when there are some side by side. */
async function both(kind: Kind, option: Rec): Promise<[Seen, Seen]> {
	const { spots: _spots, ...canvas } = onCanvas(option, isFlat(kind));
	const file = inFile(await plotArea(option));
	return [file, { ...canvas, bars: file.bars.length ? canvas.bars : [] }];
}

describe("X24 axes that run the other way", () => {
	it.each(KINDS.flatMap((kind) => TURNS.map((t) => [kind, ...t] as const)))("X24 a %s chart with %s turned: directions, sides of the labels and order of the bars are those of the canvas", async (kind, _what, cat, value) => {
		for (const data of Object.values(DATA)) {
			const option = plot(kind, cat, value, {}, data);
			const [file, canvas] = await both(kind, option);
			expect(file).toEqual(canvas);
			expect(file.bars).toHaveLength(kind === "column" || kind === "lying bar" ? 3 : kind.startsWith("single") ? 1 : 0);
			expect(dropped(option)).toEqual([]);
		}
	});

	it.each(KINDS.flatMap((kind) => TURNS.map((t) => [kind, ...t] as const)))("X24 a %s chart with %s turned keeps an axis that is on the far side there", async (kind, _what, cat, value) => {
		const far = isFlat(kind) ? ["right", "top"] : ["top", "right"];
		for (const [c, v] of [[true, false], [false, true], [true, true]]) {
			const option = plot(kind, { ...cat, ...(c ? { position: far[0] } : {}) }, { ...value, ...(v ? { position: far[1] } : {}) });
			const [file, canvas] = await both(kind, option);
			expect(file).toEqual(canvas);
			expect(dropped(option)).toEqual([]);
		}
	});

	it("X24 the line of the category axis stays at 0, that of the value axis on its side", async () => {
		for (const [, cat, value] of TURNS) {
			const [c, v] = axesOf(await plotArea(plot("column", cat, value, {}, DATA["on both sides of 0"])));
			expect(val(c, "c:crosses")).toBe("autoZero");
			// At the left: the end of the category axis when that runs to the left
			expect(val(v, "c:crosses")).toBe(cat.inverse ? "max" : "autoZero");
		}
	});

	it("X24 without 0 on the value axis, or not wanted there, the line of the category axis is at the bottom", async () => {
		const crosses = async (kind: Kind, value: Rec, cat: Rec = {}): Promise<string | null> => val(axesOf(await plotArea(plot(kind, cat, { inverse: true, ...value })))[0], "c:crosses");
		expect(await crosses("line", { min: 0.5 })).toBe("max");
		expect(await crosses("line", { max: -1, min: -5 })).toBe("max");
		expect(await crosses("line", {}, { axisLine: { onZero: false } })).toBe("max");
		expect(await crosses("line", { min: 0.5 }, { position: "top" })).toBe("min");
		// Bars and areas start at that line, so it cannot leave the end they start from. The list says so
		for (const kind of ["column", "area", "lying bar"] as const) {
			expect(await crosses(kind, { min: 0.5 })).toBe("autoZero");
			expect(dropped(plot(kind, {}, { inverse: true, min: 0.5 }))).toEqual(["axisLineEdge"]);
			expect(dropped(plot(kind, { axisLine: { show: false } }, { inverse: true, min: 0.5 }))).toEqual([]);
			expect(dropped(plot(kind, {}, { inverse: true, max: -0.5, min: -5 }))).toEqual([]);
		}
		expect(dropped(plot("line", {}, { inverse: true, min: 0.5 }))).toEqual([]);
	});

	it("X24 labels that are hidden stay hidden", async () => {
		for (const kind of ["column", "lying bar", "line"] as const) {
			const axes = axesOf(await plotArea(plot(kind, { inverse: true, axisLabel: { show: false } }, { inverse: true, axisLabel: { show: false } })));
			expect(axes.map((ax) => val(ax, "c:tickLblPos"))).toEqual(["none", "none"]);
		}
	});

	it("X24 the bars of a turned category axis keep their colors, labels and columns of the sheet together", async () => {
		const option = plot("column", { inverse: true }, {});
		(option.series as Rec[])[0] = { ...(option.series as Rec[])[0], label: { show: true, fontSize: 20 } };
		const sers = Array.from((await plotArea(option)).getElementsByTagName("c:ser"));
		expect(sers.map((s) => kid(s, "c:tx")?.getElementsByTagName("c:v")[0]?.textContent)).toEqual(["s2", "s1", "s0"]);
		expect(sers.map((s) => val(kid(s, "c:dLbls"), "c:showVal"))).toEqual(["0", "0", "1"]);
		expect(sers.map((s) => Array.from(kid(s, "c:val")?.getElementsByTagName("c:v") ?? []).map((v) => Number(v.textContent)))).toEqual([...DATA["above 0"]].reverse());
	});

	it("X24 the axes hold their parts in the order of the format", async () => {
		const TAIL = ["axId", "scaling", "delete", "axPos", "majorGridlines", "minorGridlines", "title", "numFmt", "majorTickMark", "minorTickMark", "tickLblPos", "spPr", "txPr", "crossAx", "crosses", "crossesAt"];
		const ORDER: Readonly<Record<string, string[]>> = { "c:catAx": [...TAIL, "auto", "lblAlgn", "lblOffset", "tickLblSkip", "tickMarkSkip", "noMultiLvlLbl"], "c:valAx": [...TAIL, "crossBetween", "majorUnit", "minorUnit", "dispUnits"] };
		for (const kind of KINDS) for (const [, cat, value] of TURNS) {
			for (const ax of axesOf(await plotArea(plot(kind, { name: "C", ...cat }, { name: "V", interval: 1, minorSplitLine: { show: true }, ...value }, { legend: {} })))) {
				const at = Array.from(ax.children).map((k) => (ORDER[ax.tagName] ?? []).indexOf(k.tagName.replace("c:", "")));
				expect(at).not.toContain(-1);
				expect(at).toEqual([...at].sort((a, b) => a - b));
				expect(new Set(at).size).toBe(at.length);
			}
		}
	});

	it("X24 major and minor grid lines keep their step", async () => {
		for (const [, cat, value] of TURNS) {
			const at = async (c: Rec, v: Rec): Promise<(string | null)[]> => {
				const ax = axesOf(await plotArea(plot("column", c, { minorSplitLine: { show: true }, ...v })))[1];
				return [val(ax, "c:majorUnit"), val(ax, "c:minorUnit")];
			};
			expect(await at(cat, value)).toEqual(["0.5", "0.1"]);
			expect(await at(cat, { ...value, interval: 2, minorTick: { splitNumber: 4 } })).toEqual(["2", "0.5"]);
		}
	});
});

describe("X24 what stands around turned axes", () => {
	interface Box { l: number; t: number; r: number; b: number }
	const box = (owner: Element | undefined): Box => {
		const m = kid(owner, "c:layout", "c:manualLayout");
		const [x, y, w, h] = ["c:x", "c:y", "c:w", "c:h"].map((t) => Number(val(m, t) ?? 0)) as [number, number, number, number];
		return { l: x, t: y, r: x + w, b: y + h };
	};
	const apart = (a: Box, b: Box): boolean => a.r <= b.l + 1e-6 || b.r <= a.l + 1e-6 || a.b <= b.t + 1e-6 || b.b <= a.t + 1e-6;

	it.each(KINDS.flatMap((kind) => TURNS.map((t) => [kind, ...t] as const)))("X24 the axis names of a %s chart with %s turned are where the canvas has them", async (kind, _what, cat, value) => {
		for (const nameLocation of ["start", "middle", "end"]) {
			for (const [data, sides] of [[DATA["above 0"], {}], [DATA["below 0"], {}], [DATA["on both sides of 0"], {}], [DATA["above 0"], { far: true }]] as const) {
				const far = "far" in sides;
				const [cp, vp] = far ? (isFlat(kind) ? [{ position: "right" }, { position: "top" }] : [{ position: "top" }, { position: "right" }]) : [{}, {}];
				const option = plot(kind, { name: "CN", nameLocation, nameGap: 30, ...cat, ...cp }, { name: "VN", nameLocation, nameGap: 30, ...value, ...vp }, {}, data);
				const { spots } = onCanvas(option, isFlat(kind));
				const area = await plotArea(option);
				const titles = axesOf(area).map((ax) => box(kid(ax, "c:title")));
				for (const [i, name] of ["CN", "VN"].entries()) {
					const on = spots.find((s) => s.text === name) as Spot;
					const at = titles[i] as Box;
					// The file has the upper left corner. Two letters with their insets take about 41 by 24 px
					const [x, y] = [at.l * W + 20, at.t * H + 12];
					const where = `${name} ${nameLocation}${far ? " far" : ""} canvas ${on.x},${on.y} file ${Math.round(x)},${Math.round(y)}`;
					// Close to it, and on the same side of the plot area
					expect(Math.abs(x - on.x) < 90 && Math.abs(y - on.y) < 75, where).toBe(true);
					expect(apart(at, box(area)), where).toBe(true);
				}
				expect(apart({ ...(titles[0] as Box), r: (titles[0] as Box).l + 41 / W, b: (titles[0] as Box).t + 24 / H }, { ...(titles[1] as Box), r: (titles[1] as Box).l + 41 / W, b: (titles[1] as Box).t + 24 / H })).toBe(true);
			}
		}
	});

	it("X24 the legend keeps clear of the labels at every side", async () => {
		for (const kind of KINDS) for (const [, cat, value] of TURNS) for (const legend of [{ top: 5 }, { bottom: 0 }, { left: 5 }, { right: 5 }]) {
			for (const position of [undefined, isFlat(kind) ? "right" : "top"]) {
				const area = await plotArea(plot(kind, { ...cat, position, name: "CN" }, { ...value, name: "VN" }, { legend }));
				expect(val(area, "c:layout", "c:manualLayout", "c:layoutTarget")).toBe("outer");
				const [plotBox, lg] = [box(area), box(kid(area.parentElement as Element, "c:legend"))];
				expect(apart(plotBox, lg)).toBe(true);
				expect((plotBox.r - plotBox.l) * (plotBox.b - plotBox.t)).toBeGreaterThan(0.35);
			}
		}
	});

	it("X24 the labels stay where they were for the room they take: at the bottom, not at the top", async () => {
		const plain = box(await plotArea(plot("column", {}, {}, { legend: { right: 0 } })));
		const turned = box(await plotArea(plot("column", {}, { inverse: true }, { legend: { right: 0 } })));
		expect(turned).toEqual(plain);
	});
});

describe("X24 labels of bars on a value axis that runs the other way", () => {
	const labelled = (kind: Kind, position: string, value: Rec): Rec => {
		const option = plot(kind, {}, value);
		return { ...option, series: (option.series as Rec[]).map((s) => ({ ...s, label: { show: true, position } })) };
	};
	const place = async (option: Rec): Promise<string | null> => val(kid((await plotArea(option)).getElementsByTagName("c:ser")[0], "c:dLbls"), "c:dLblPos");

	it("X24 inside at the top is next to the axis then, inside at the bottom at the end of the bar", async () => {
		expect(await place(labelled("column", "insideTop", {}))).toBe("inEnd");
		expect(await place(labelled("column", "insideTop", { inverse: true }))).toBe("inBase");
		expect(await place(labelled("column", "insideBottom", { inverse: true }))).toBe("inEnd");
		// Outside is what the format does without a place
		expect(await place(labelled("column", "outside", { inverse: true }))).toBeNull();
	});

	it("X24 a label beyond the axis has no place in the format: it is on the list", () => {
		expect(dropped(labelled("column", "top", { inverse: true }))).toEqual(["labelPosition"]);
		expect(dropped(labelled("column", "bottom", { inverse: true }))).toEqual([]);
		expect(dropped(labelled("lying bar", "right", { inverse: true }))).toEqual(["labelPosition"]);
		expect(dropped(labelled("lying bar", "left", { inverse: true }))).toEqual([]);
		expect(dropped(labelled("line", "top", { inverse: true }))).toEqual([]);
		expect(dropped(labelled("column", "top", {}))).toEqual([]);
	});
});

describe("X24 scatter charts", () => {
	const dots = (x: Rec, y: Rec, data: number[][] = [[1, 2], [3, 4]]): Rec => ({ grid: GRID, xAxis: x, yAxis: y, series: [{ type: "scatter", data }] });
	/** Sides of the labels of both axes, by the text at the side of the grid. */
	it("X24 labels and lines of both axes are on the side of the canvas", async () => {
		for (const [, x, y] of TURNS) {
			const [xAx, yAx] = axesOf(await plotArea(dots(x, y)));
			expect([down(xAx), down(yAx)]).toEqual([!!x.inverse, !!y.inverse]);
			expect([sideIn(labelsAtHigh(xAx), yAx, true), sideIn(labelsAtHigh(yAx), xAx, false)]).toEqual(["bottom", "left"]);
			expect([val(xAx, "c:tickLblPos"), val(yAx, "c:tickLblPos")]).toEqual([y.inverse ? "high" : "low", x.inverse ? "high" : "low"]);
			expect([val(xAx, "c:crosses"), val(yAx, "c:crosses")]).toEqual(["autoZero", "autoZero"]);
		}
		// Neither axis has 0: both lines are at their side
		const [xAx, yAx] = axesOf(await plotArea(dots({ inverse: true, min: 0.5 }, { inverse: true, min: 0.5 })));
		expect([val(xAx, "c:crosses"), val(yAx, "c:crosses")]).toEqual(["max", "max"]);
		expect(dropped(dots({ inverse: true, position: "top" }, { min: 1 }))).toEqual([]);
	});
});

describe("X24 charts without a turned axis", () => {
	it("X24 are as before: an axis on the far side stays on the list", async () => {
		const option = plot("column", { position: "top" }, {});
		expect(dropped(option)).toEqual(["axisPosition"]);
		const [c, v] = axesOf(await plotArea(option));
		expect([c, v].map((ax) => [val(ax, "c:tickLblPos"), val(ax, "c:crosses"), val(ax, "c:scaling", "c:orientation")])).toEqual([["low", "autoZero", "minMax"], ["nextTo", "autoZero", "minMax"]]);
		expect(dropped(plot("column", {}, { inverse: false, position: "right" }))).toEqual(["axisPosition"]);
	});

	it("X24 an axis written as a list is turned by nobody and stays on the list", () => {
		expect(dropped({ ...plot("column", {}, {}), yAxis: [{ inverse: true }] })).toEqual(["axisList"]);
	});
});
