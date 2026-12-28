// @vitest-environment happy-dom
/* X12: minor grid lines and hidden value axis labels go into the native chart. Read back from the exported file. */
import { describe, expect, it } from "vitest";
import { exportLabelsFor } from "../../src/core/export/labels";
import { nativeMap } from "../../src/core/export/native-chart";
import { chart, deckOf, exportZip, page, type Rec } from "./export-zip-helpers";

const PT = 12700;

async function chartXml(option: Rec, extra: Rec = {}): Promise<string> {
	const { zip, problems } = await exportZip(deckOf([page("p1", [chart("c", option, { native: true })])], extra));
	expect(problems).toEqual([]);
	return (await zip.file(/^ppt\/charts\/chart\d+\.xml$/)[0]?.async("string")) ?? "";
}

const parse = (xml: string): Document => new DOMParser().parseFromString(xml, "application/xml");
const kid = (el: Element | undefined, tag: string): Element | undefined => Array.from(el?.children ?? []).find((k) => k.tagName === tag);
const val = (el: Element | undefined, tag: string): string | null => kid(el, tag)?.getAttribute("val") ?? null;

interface Axis {
	kind: string;
	labels: string | null;
	deleted: string | null;
	line: string;
	major: boolean;
	minor: { color: string | null; width: number; dash: string | null } | null;
	majorUnit: string | null;
	minorUnit: string | null;
	order: string[];
}

function readAxis(ax: Element): Axis {
	const ln = kid(kid(kid(ax, "c:minorGridlines"), "c:spPr"), "a:ln");
	return {
		kind: ax.tagName,
		labels: val(ax, "c:tickLblPos"),
		deleted: val(ax, "c:delete"),
		line: kid(kid(kid(ax, "c:spPr"), "a:ln"), "a:solidFill") ? "drawn" : "none",
		major: !!kid(ax, "c:majorGridlines"),
		minor: ln ? { color: val(kid(ln, "a:solidFill"), "a:srgbClr"), width: Number(ln.getAttribute("w")) / PT, dash: val(ln, "a:prstDash") } : null,
		majorUnit: val(ax, "c:majorUnit"),
		minorUnit: val(ax, "c:minorUnit"),
		order: Array.from(ax.children).map((k) => k.tagName),
	};
}

/** The axes in the order of the file: the category (or x) axis, then the value (or y) axis. */
async function axes(option: Rec, extra: Rec = {}): Promise<[Axis, Axis]> {
	const plot = parse(await chartXml(option, extra)).getElementsByTagName("c:plotArea")[0];
	const all = Array.from(plot?.children ?? []).filter((k) => k.tagName === "c:catAx" || k.tagName === "c:valAx").map(readAxis);
	expect(all).toHaveLength(2);
	return all as [Axis, Axis];
}

const cat: Rec = { type: "category", data: ["a", "b", "c"] };
const MINOR: Rec = { show: true, lineStyle: { color: "#FF8800", width: 0.5, type: "dashed" } };
const DRAWN = { color: "FF8800", width: 0.5, dash: "dash" };
const col = (valAx: unknown, s: Rec = {}): Rec => ({ xAxis: cat, yAxis: valAx, series: [{ type: "bar", data: [10, 20, 30], ...s }] });
const lying = (valAx: unknown): Rec => ({ xAxis: valAx, yAxis: cat, series: [{ type: "bar", data: [10, 20, 30] }] });
const scatter = (x: Rec, y: Rec): Rec => ({ xAxis: x, yAxis: y, series: [{ type: "scatter", data: [[1, 2], [3, 4]] }] });
const dropped = (option: Rec): string[] => {
	const m = nativeMap(option, exportLabelsFor("en"));
	return m.ok ? m.drop : [m.reason];
};

describe("X12 minor grid lines in a native chart", () => {
	it.each<[string, Rec]>([
		["column", {}],
		["line", { type: "line" }],
		["area", { type: "line", areaStyle: {} }],
		["stacked column", { stack: "s" }],
	])("X12 a %s chart has them on the value axis, with their color, width and dash", async (_kind, s) => {
		const [c, v] = await axes(col({ type: "value", minorSplitLine: MINOR }, s));
		expect(v).toMatchObject({ kind: "c:valAx", major: true, minor: DRAWN });
		expect(c.minor).toBeNull();
	});

	it("X12 a bar chart lying down has them on the value axis too, which is the x axis there", async () => {
		const [c, v] = await axes(lying({ type: "value", minorSplitLine: MINOR }));
		expect(v).toMatchObject({ kind: "c:valAx", minor: DRAWN });
		expect(c).toMatchObject({ kind: "c:catAx", minor: null });
	});

	it("X12 without a style of their own they look as on the canvas", async () => {
		const [, v] = await axes(col({ minorSplitLine: { show: true } }));
		expect(v.minor).toEqual({ color: "F4F7FD", width: 1, dash: "solid" });
	});

	it.each([["solid", "solid"], ["dashed", "dash"], ["dotted", "dot"]])("X12 the line type %s is written as %s", async (type, dash) => {
		const [, v] = await axes(col({ minorSplitLine: { show: true, lineStyle: { type } } }));
		expect(v.minor?.dash).toBe(dash);
	});

	it("X12 they stay when the major grid lines are off", async () => {
		const [, v] = await axes(col({ splitLine: { show: false }, minorSplitLine: MINOR }));
		expect(v).toMatchObject({ major: false, minor: DRAWN });
	});

	it("X12 they stand where the format wants them: after the major ones, their unit after the major unit", async () => {
		const [, v] = await axes(col({ name: "n", interval: 10, minorSplitLine: MINOR }));
		const at = (tag: string): number => v.order.indexOf(tag);
		expect([at("c:axPos"), at("c:majorGridlines"), at("c:minorGridlines"), at("c:title")]).toEqual([3, 4, 5, 6]);
		expect(v.order.slice(-2)).toEqual(["c:majorUnit", "c:minorUnit"]);
		const bare = (await axes(col({ splitLine: { show: false }, minorSplitLine: MINOR })))[1];
		expect(bare.order.indexOf("c:minorGridlines")).toBe(bare.order.indexOf("c:axPos") + 1);
	});

	it("X12 the canvas divides a step by five: so does the unit when the step is set", async () => {
		expect((await axes(col({ interval: 10, minorSplitLine: MINOR })))[1]).toMatchObject({ majorUnit: "10", minorUnit: "2" });
		expect((await axes(lying({ interval: 0.5, minorSplitLine: MINOR })))[1]).toMatchObject({ majorUnit: "0.5", minorUnit: "0.1" });
	});

	it("X12 without a step set both are those of the canvas, also dividing by five (X23)", async () => {
		expect((await axes(col({ minorSplitLine: MINOR })))[1]).toMatchObject({ majorUnit: "5", minorUnit: "1" });
	});

	it("X12 another number of parts is kept with a step set and without one", async () => {
		const parts = (splitNumber: unknown, more: Rec = {}): Rec => col({ minorTick: { splitNumber }, minorSplitLine: MINOR, ...more });
		expect((await axes(parts(4, { interval: 10 })))[1].minorUnit).toBe("2.5");
		expect(dropped(parts(4, { interval: 10 }))).toEqual([]);
		expect((await axes(parts(4)))[1].minorUnit).toBe("1.25");
		expect(dropped(parts(4))).toEqual([]);
		// Out of range the canvas takes five
		for (const n of [0, -2, 100, "x"]) {
			expect((await axes(parts(n, { interval: 10 })))[1].minorUnit).toBe("2");
			expect(dropped(parts(n))).toEqual([]);
		}
	});

	it.each<[string, Rec]>([
		["not set", {}],
		["switched off", { minorSplitLine: { ...MINOR, show: false } }],
		["on an axis that is not drawn at all", { show: false, minorSplitLine: MINOR }],
		["0 wide", { minorSplitLine: { show: true, lineStyle: { width: 0 } } }],
	])("X12 %s: there are none, and no unit for them", async (_what, ax) => {
		expect((await axes(col({ interval: 10, ...ax })))[1]).toMatchObject({ minor: null, minorUnit: null });
	});

	it("X12 on a category axis the canvas draws none, so nothing is written and nothing is lost", async () => {
		const option: Rec = { ...col({}), xAxis: { ...cat, minorSplitLine: MINOR } };
		const [c, v] = await axes(option);
		expect([c.minor, v.minor]).toEqual([null, null]);
		expect(dropped(option)).toEqual([]);
	});
});

describe("X12 hidden value axis labels in a native chart", () => {
	const hidden: Rec = { axisLabel: { show: false } };

	it.each<[string, Rec]>([
		["column", col(hidden)],
		["line", col(hidden, { type: "line" })],
		["area", col(hidden, { type: "line", areaStyle: {} })],
		["bar lying down", lying(hidden)],
		["value axis on the right", col({ ...hidden, position: "right" })],
	])("X12 %s: the numbers are gone, the axis and its line stay", async (_kind, option) => {
		const [c, v] = await axes(option);
		expect(v).toMatchObject({ kind: "c:valAx", labels: "none", deleted: "0", line: "drawn", major: true });
		expect(c.labels).not.toBe("none");
	});

	it("X12 the axis line follows its own setting", async () => {
		expect((await axes(col({ ...hidden, axisLine: { show: false } })))[1]).toMatchObject({ labels: "none", line: "none" });
	});

	it("X12 labels that are shown stay where they were", async () => {
		expect((await axes(col({ axisLabel: { show: true } })))[1].labels).toBe("nextTo");
		expect((await axes(lying({})))[1].labels).toBe("low");
	});
});

describe("X12 charts with two value axes", () => {
	const off: Rec = { axisLabel: { show: false } };

	it("X12 a scatter chart: x and y each have their own", async () => {
		const [x, y] = await axes(scatter({ ...off, minorSplitLine: MINOR }, {}));
		expect([x.kind, x.labels, x.minor, x.line]).toEqual(["c:valAx", "none", DRAWN, "drawn"]);
		expect([y.labels, y.minor]).toEqual(["nextTo", null]);
		const [x2, y2] = await axes(scatter({}, { ...off, minorSplitLine: MINOR }));
		expect([x2.labels, x2.minor, y2.labels, y2.minor]).toEqual(["nextTo", null, "none", DRAWN]);
	});

	it("X12 two y axes become one in PowerPoint: the numbers go only when both hide them", async () => {
		expect((await axes(col([off, off])))[1].labels).toBe("none");
		expect(dropped(col([off, off]))).toEqual([]);
		for (const pair of [[off, {}], [{}, off]]) {
			expect((await axes(col(pair)))[1].labels).toBe("nextTo");
			expect(dropped(col(pair))).toEqual(["hiddenValueLabels"]);
		}
	});

	it("X12 two y axes: the minor grid lines of the first axis that has them, the other ones are reported", async () => {
		const m = { minorSplitLine: MINOR };
		expect((await axes(col([m, {}])))[1].minor).toEqual(DRAWN);
		expect((await axes(col([{}, m])))[1].minor).toEqual(DRAWN);
		expect(dropped(col([{}, m]))).toEqual(["minorGridInterval"]);
		expect((await axes(col([m, { minorSplitLine: { show: true } }])))[1].minor).toEqual(DRAWN);
		expect(dropped(col([m, { minorSplitLine: { show: true } }]))).toEqual(["minorGridInterval", "minorGrid"]);
	});
});

describe("X12 what the native chart keeps", () => {
	it("X12 neither setting counts as lost any more, rounded bar corners still do", () => {
		const option = col({ axisLabel: { show: false }, minorSplitLine: MINOR }, { itemStyle: { borderRadius: 6 } });
		expect(dropped(option)).toEqual(["barRadius"]);
		expect(dropped(scatter({ axisLabel: { show: false }, minorSplitLine: MINOR }, {}))).toEqual([]);
	});

	it("X12 several charts on a page and one on the master each get their own", async () => {
		const els = [chart("a", col({ minorSplitLine: MINOR }), { native: true }), chart("b", col({}), { native: true }), chart("d", col({ axisLabel: { show: false } }, { type: "line" }), { native: true })];
		const { zip } = await exportZip(deckOf([page("p1", els)], { master: { on: true, elements: [chart("m", lying({ axisLabel: { show: false } }), { native: true })] } }));
		const got: string[] = [];
		for (const f of zip.file(/^ppt\/charts\/chart\d+\.xml$/)) {
			const v = Array.from(parse(await f.async("string")).getElementsByTagName("c:valAx")).map(readAxis)[0];
			got.push(`${String(v?.labels)} ${v?.minor ? "minor" : "-"}`);
		}
		expect(got.sort()).toEqual(["nextTo -", "nextTo minor", "none -", "none -"]);
	});
});
