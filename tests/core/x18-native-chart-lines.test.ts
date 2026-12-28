// @vitest-environment happy-dom
/* X18: the lines of a native chart look like those on the canvas: grid lines, axis lines, how much shows through an
 * area, and the borders of bars and pie slices. A px on the canvas is 9525 EMU on the slide, as for every frame. */
import { describe, expect, it } from "vitest";
import { chart, deckOf, exportZip, page, type Rec } from "./export-zip-helpers";

const PX = 9525;

async function exported(option: Rec): Promise<Document> {
	const { zip, problems } = await exportZip(deckOf([page("p1", [chart("c", option, { native: true })])]));
	expect(problems).toEqual([]);
	return new DOMParser().parseFromString((await zip.file(/^ppt\/charts\/chart\d+\.xml$/)[0]?.async("string")) ?? "", "application/xml");
}
const kid = (el: Element | undefined, ...path: string[]): Element | undefined =>
	path.reduce<Element | undefined>((at, tag) => Array.from(at?.children ?? []).find((k) => k.tagName === tag), el);

/** `color width dash` of the line in this element, "none" without one. */
function line(el: Element | undefined): string {
	const ln = kid(el, "c:spPr", "a:ln");
	const color = kid(ln, "a:solidFill", "a:srgbClr")?.getAttribute("val");
	return ln && color ? `${color} ${Number((Number(ln.getAttribute("w")) / PX).toFixed(3))} ${kid(ln, "a:prstDash")?.getAttribute("val") ?? ""}` : "none";
}
const axesOf = (doc: Document): Element[] => Array.from(doc.getElementsByTagName("*")).filter((e) => e.tagName === "c:catAx" || e.tagName === "c:valAx");
const grids = async (op: Rec): Promise<string[]> => axesOf(await exported(op)).map((ax) => line(kid(ax, "c:majorGridlines")));
const axisLines = async (op: Rec): Promise<string[]> => axesOf(await exported(op)).map(line);
const series = async (op: Rec): Promise<Element[]> => Array.from((await exported(op)).getElementsByTagName("c:ser"));

const cat: Rec = { type: "category", data: ["a", "b", "c"] };
const col = (y: Rec, x: Rec = {}): Rec => ({ xAxis: { ...cat, ...x }, yAxis: y, series: [{ type: "bar", data: [1, 2, 3] }] });
const lying = (value: Rec): Rec => ({ xAxis: value, yAxis: cat, series: [{ type: "bar", data: [1, 2, 3] }] });
const scatter = (x: Rec, y: Rec): Rec => ({ xAxis: x, yAxis: y, series: [{ type: "scatter", data: [[1, 2], [3, 4]] }] });
const split = (lineStyle: Rec, more: Rec = {}): Rec => ({ splitLine: { lineStyle, ...more } });

/** What ECharts draws when nothing is set (coord/axisDefault.js of 5.5.1). */
const GRID = "E0E6F1 1 solid";
const AXIS = "6E7079 1 solid";

describe("X18 the major grid lines", () => {
	it("X18 without a setting they are the light, thin lines of the canvas", async () => {
		expect(await grids(col({}))).toEqual(["none", GRID]);
		expect(await grids(lying({}))).toEqual(["none", GRID]);
		expect(await grids(scatter({}, {}))).toEqual([GRID, GRID]);
		expect(await grids({ ...col({}), series: [{ type: "line", data: [1, 2, 3], areaStyle: {} }] })).toEqual(["none", GRID]);
	});

	it.each<[string, Rec, string]>([
		["a color", { color: "#DCE3EA" }, "DCE3EA 1 solid"],
		["a width", { width: 3 }, "E0E6F1 3 solid"],
		["a thin line", { width: 0.5, type: "dashed" }, "E0E6F1 0.5 dash"],
		["all of it", { color: "#CC2222", width: 2, type: "dotted" }, "CC2222 2 dot"],
		["the first of several colors", { color: ["#ABCDEF", "#111111"] }, "ABCDEF 1 solid"],
		["no width at all", { width: 0 }, "none"],
	])("X18 they follow the option, and keep the default for the rest: %s", async (_what, style, want) => {
		expect(await grids(col(split(style)))).toEqual(["none", want]);
		expect(await grids(scatter(split(style), {}))).toEqual([want, GRID]);
	});

	it("X18 those of the category axis are there only when they are switched on, and look the same", async () => {
		expect(await grids(col({}, { splitLine: { show: true } }))).toEqual([GRID, GRID]);
		expect(await grids(col({}, split({ color: "#CC2222", width: 2 }, { show: true })))).toEqual(["CC2222 2 solid", GRID]);
		expect(await grids(col({}, split({ color: "#CC2222" })))).toEqual(["none", GRID]);
		expect(await grids(col({ splitLine: { show: false } }))).toEqual(["none", "none"]);
	});
});

describe("X18 the lines of the axes", () => {
	it("X18 without a setting they have the color and width of the canvas", async () => {
		expect(await axisLines(col({}))).toEqual([AXIS, AXIS]);
		expect(await axisLines(scatter({}, {}))).toEqual([AXIS, AXIS]);
	});

	it("X18 they follow the option, each axis its own", async () => {
		const x = { axisLine: { lineStyle: { color: "#1144CC", width: 4 } } };
		expect(await axisLines(col({ axisLine: { lineStyle: { width: 2 } } }, x))).toEqual(["1144CC 4 solid", "6E7079 2 solid"]);
		expect(await axisLines(scatter(x, {}))).toEqual(["1144CC 4 solid", AXIS]);
	});

	it("X18 a width of 0 and a line switched off are no line", async () => {
		const none = { axisLine: { lineStyle: { width: 0 } } };
		expect(await axisLines(col(none, { axisLine: { show: false } }))).toEqual(["none", "none"]);
	});
});

describe("X18 how much shows through an area", () => {
	const alpha = (ser: Element | undefined): string => {
		const c = kid(ser, "c:spPr", "a:solidFill", "a:srgbClr");
		return `${c?.getAttribute("val") ?? ""} ${kid(c, "a:alpha")?.getAttribute("val") ?? "-"}`;
	};
	const area = (...styles: Rec[]): Rec => ({ xAxis: cat, yAxis: {}, series: styles.map((areaStyle, i) => ({ type: "line", data: [1, 2, 3], itemStyle: { color: ["#C00000", "#00C000", "#0000C0"][i] }, areaStyle })) });

	it("X18 each series its own, and 0.7 when it sets none", async () => {
		expect((await series(area({}, { opacity: 0.25 }, { opacity: 1 }))).map(alpha)).toEqual(["C00000 70000", "00C000 25000", "0000C0 -"]);
	});

	it("X18 0 is an area that is not seen", async () => {
		expect((await series(area({ opacity: 0 }))).map(alpha)).toEqual(["C00000 0"]);
	});

	it("X18 an area with a color of its own has that one", async () => {
		expect((await series(area({ color: "#123456" }))).map(alpha)).toEqual(["123456 70000"]);
	});

	it("X18 bars and lines are not touched", async () => {
		for (const type of ["bar", "line"]) expect((await series({ xAxis: cat, yAxis: {}, series: [{ type, data: [1, 2, 3], itemStyle: { color: "#C00000" } }] })).map(alpha)).toEqual(["C00000 -"]);
	});
});

describe("X18 the borders of bars and slices", () => {
	const bar = (...styles: Rec[]): Rec => ({ xAxis: cat, yAxis: {}, series: styles.map((itemStyle) => ({ type: "bar", data: [1, 2, 3], itemStyle })) });
	const pie = (itemStyle: Rec, items: Rec[] = [{}, {}], more: Rec = {}): Rec => ({ series: [{ type: "pie", itemStyle, data: items.map((it, i) => ({ name: `n${i}`, value: i + 1, itemStyle: it })), ...more }] });
	const slices = async (op: Rec): Promise<string[]> => ((await series(op))[0] ? Array.from((await exported(op)).getElementsByTagName("c:dPt")).map(line) : []);

	it("X18 each series of bars its own", async () => {
		const op = bar({ borderColor: "#CC2222", borderWidth: 4 }, {}, { borderColor: "#FFFFFF", borderWidth: 1, borderType: "dashed" });
		expect((await series(op)).map(line)).toEqual(["CC2222 4 solid", "none", "FFFFFF 1 dash"]);
	});

	it("X18 a border needs a color: the canvas draws none without, and 1 px when only the color is set", async () => {
		expect((await series(bar({ borderWidth: 3 }, { borderColor: "#112233" }, { borderColor: "#112233", borderWidth: 0 }))).map(line)).toEqual(["none", "112233 1 solid", "none"]);
	});

	it.each([["pie", {}], ["doughnut", { radius: ["40%", "70%"] }]])("X18 each slice of a %s its own, over what the series says", async (_what, more) => {
		expect(await slices(pie({ borderColor: "#FFFFFF", borderWidth: 6 }, [{}, { borderColor: "#CC2222" }, { borderWidth: 0 }], more))).toEqual(["FFFFFF 6 solid", "CC2222 6 solid", "none"]);
		expect(await slices(pie({}, [{}, { borderColor: "#CC2222", borderWidth: 2 }], more))).toEqual(["none", "CC2222 2 solid"]);
		expect(await slices(pie({ borderWidth: 3 }, [{}, {}], more))).toEqual(["none", "none"]);
	});

	it("X18 the line of a shape stands between its fill and its effects", async () => {
		const order = (el: Element | undefined): string[] => Array.from(kid(el, "c:spPr")?.children ?? []).map((k) => k.tagName);
		const [ser] = await series(bar({ borderColor: "#CC2222", borderWidth: 4 }));
		expect(order(ser).slice(0, 2)).toEqual(["a:solidFill", "a:ln"]);
		expect(new Set(order(ser)).size).toBe(order(ser).length);
	});
});
