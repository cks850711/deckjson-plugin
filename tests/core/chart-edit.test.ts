import { describe, expect, it } from "vitest";
import { chartKind, chartShape, cvSet, setChartKind } from "../../src/core/model/chart-edit";
import type { Rec } from "../../src/core/model/util";

/* C02: the rules the chart window's visual page edits an option by. Every one changes only the cell it
   is for; what was written by hand stays. */

const item = (n: number): string => `項目 ${String(n)}`;
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

const bar = (): Rec => ({
	grid: { left: 44, right: 16, top: 30, bottom: 30 },
	xAxis: { type: "category", data: ["Q1", "Q2", "Q3"] },
	yAxis: { type: "value" },
	series: [{ type: "bar", data: [5, 8, 6], itemStyle: { color: "#4D9DE0", borderRadius: 6 }, barWidth: "40%" }],
});

const line = (): Rec => ({
	title: { subtext: "by region" },
	tooltip: { trigger: "axis" },
	xAxis: { type: "category", data: ["a", "b"] },
	yAxis: { type: "value" },
	series: [
		{ name: "A", type: "line", data: [1, 2], smooth: true, symbol: "none", lineStyle: { width: 3 }, markLine: { data: [{ yAxis: 1 }] }, itemStyle: { color: "#E63946" } },
		{ name: "B", type: "line", data: [2, 3], lineStyle: { width: 3, color: "#2D6A4F" } },
	],
});

const pie = (): Rec => ({ series: [{ type: "pie", radius: ["45%", "70%"], startAngle: 30, data: [{ name: "Red", value: 3 }, { name: "Pear", value: 5, itemStyle: { color: "#2D6A4F" } }] }] });

describe("C02 setting one cell of an option", () => {
	it("C02 a path creates the objects on the way and leaves the neighbours alone", () => {
		const op: Rec = { title: { subtext: "s" } };
		cvSet(op, "title.textStyle.fontSize", 30);
		expect(op).toEqual({ title: { subtext: "s", textStyle: { fontSize: 30 } } });
	});

	it("C02 a number in the path makes a list, and an undefined value removes only that key", () => {
		const op: Rec = {};
		cvSet(op, "series.1.label.show", true);
		expect(op).toEqual({ series: [undefined, { label: { show: true } }] });
		const other: Rec = { a: { b: 1, c: 2 } };
		cvSet(other, "a.b", undefined);
		expect(other).toEqual({ a: { c: 2 } });
	});

	it("C02 a path that goes through a key that holds a number replaces that number with an object", () => {
		const op: Rec = { title: 5 };
		cvSet(op, "title.text", "x");
		expect(op).toEqual({ title: { text: "x" } });
	});

	it("C02 a path cannot reach the prototype", () => {
		const op: Rec = {};
		cvSet(op, "__proto__.polluted", true);
		expect(({} as Rec).polluted).toBeUndefined();
	});
});

describe("C02 what the panel can edit of an option", () => {
	it("C02 a bar chart with a category axis is covered, and which axis is which is told", () => {
		const sh = chartShape(bar());
		expect(sh.kind).toBe("cat");
		if (sh.kind === "cat") expect([sh.catKey, sh.valKey]).toEqual(["xAxis", "yAxis"]);
	});

	it("C02 an option with no series, a scatter chart and several pies are not covered, each with its own reason", () => {
		const none = chartShape({});
		const scatter = chartShape({ series: [{ type: "scatter", data: [[1, 2]] }] });
		const pies = chartShape({ series: [{ type: "pie", data: [] }, { type: "pie", data: [] }] });
		expect([none.kind, scatter.kind, pies.kind]).toEqual(["none", "none", "none"]);
		expect(none.kind === "none" && none.reason).toEqual("option 內沒有 series");
		expect(scatter.kind === "none" && scatter.reason).toEqual(["{0} 的資料結構面板未涵蓋，請用 JSON 編輯", "scatter"]);
		expect(pies.kind === "none" && pies.reason).toEqual("多個圓餅 series 疊圖，請用 JSON 編輯");
	});

	it("C02 the kind is read from the series and the axes", () => {
		const k = (op: Rec): string | null => chartKind(op, chartShape(op));
		expect(k(bar())).toBe("bar");
		expect(k(line())).toBe("line");
		expect(k(pie())).toBe("doughnut");
		const area = line();
		(area.series as Rec[]).forEach((s) => void (s.areaStyle = {}));
		expect(k(area)).toBe("area");
		const horizontal = bar();
		horizontal.xAxis = { type: "value" };
		horizontal.yAxis = { type: "category", data: ["Q1", "Q2", "Q3"] };
		expect(k(horizontal)).toBe("barH");
	});
});

describe("C02 changing the kind of a chart", () => {
	it("C02 bar to line keeps the data and the colour, and drops the bar-only keys", () => {
		const op = bar();
		setChartKind(op, "line", item);
		const s = (op.series as Rec[])[0] as Rec;
		expect(s.type).toBe("line");
		expect(s.data).toEqual([5, 8, 6]);
		expect(s.barWidth).toBeUndefined();
		expect(s.itemStyle).toEqual({ color: "#4D9DE0" });
		expect(op.grid).toEqual({ left: 44, right: 16, top: 30, bottom: 30 });
	});

	it("C02 line to bar drops the line-only keys and keeps the hand-written ones", () => {
		const op = line();
		setChartKind(op, "bar", item);
		const a = (op.series as Rec[])[0] as Rec;
		expect(a.type).toBe("bar");
		expect([a.smooth, a.symbol, a.lineStyle]).toEqual([undefined, undefined, undefined]);
		expect(a.markLine).toEqual({ data: [{ yAxis: 1 }] });
		expect(op.tooltip).toEqual({ trigger: "axis" });
		expect(op.title).toEqual({ subtext: "by region" });
	});

	it("C02 line to area adds an empty area style and area back to line removes it", () => {
		const op = line();
		setChartKind(op, "area", item);
		expect(((op.series as Rec[])[1] as Rec).areaStyle).toEqual({});
		setChartKind(op, "line", item);
		expect(((op.series as Rec[])[1] as Rec).areaStyle).toBeUndefined();
	});

	it("C02 bar to horizontal bar swaps the two axes whole and back again gives the same option", () => {
		const op = bar();
		const first = clone(op);
		setChartKind(op, "barH", item);
		expect(op.yAxis).toEqual({ type: "category", data: ["Q1", "Q2", "Q3"] });
		expect(op.xAxis).toEqual({ type: "value" });
		setChartKind(op, "bar", item);
		expect(op).toEqual(first);
	});

	it("C02 bar to pie pairs each label with its number, drops the axes and the bar-only keys", () => {
		const op = bar();
		setChartKind(op, "pie", item);
		const s = (op.series as Rec[])[0] as Rec;
		expect(s.type).toBe("pie");
		expect(s.data).toEqual([{ name: "Q1", value: 5 }, { name: "Q2", value: 8 }, { name: "Q3", value: 6 }]);
		expect([op.xAxis, op.yAxis, s.barWidth]).toEqual([undefined, undefined, undefined]);
		expect(s.itemStyle).toEqual({ color: "#4D9DE0" });
		expect(s.radius).toBeUndefined();
	});

	it("C02 bar to doughnut gives the default radius and doughnut to pie takes it away", () => {
		const op = bar();
		setChartKind(op, "doughnut", item);
		expect(((op.series as Rec[])[0] as Rec).radius).toEqual(["45%", "70%"]);
		setChartKind(op, "pie", item);
		expect(((op.series as Rec[])[0] as Rec).radius).toBeUndefined();
	});

	it.each([["bar", "bar"], ["line", "line"], ["area", "line"], ["barH", "bar"]] as const)("C02 pie to %s turns the series into a %s series, not a pie one", (kind, type) => {
		const op = pie();
		setChartKind(op, kind, item);
		expect(((op.series as Rec[])[0] as Rec).type).toBe(type);
		expect(chartShape(op).kind).toBe("cat");
	});

	it("C02 pie to bar rebuilds a category axis and a value axis, naming an unnamed slice with the given name", () => {
		const op = pie();
		(((op.series as Rec[])[0] as Rec).data as Rec[])[1] = { value: 9 };
		setChartKind(op, "bar", item);
		expect(op.xAxis).toEqual({ type: "category", data: ["Red", "項目 2"] });
		expect(op.yAxis).toEqual({ type: "value" });
		const s = (op.series as Rec[])[0] as Rec;
		expect(s.data).toEqual([3, 9]);
		expect([s.radius, s.startAngle]).toEqual([undefined, undefined]);
	});

	it("C02 several series to pie keep only the first", () => {
		const op = line();
		setChartKind(op, "pie", item);
		expect((op.series as Rec[]).length).toBe(1);
		expect(((op.series as Rec[])[0] as Rec).name).toBe("A");
	});

	it("C02 a chart the panel does not cover is left as it was", () => {
		const op: Rec = { series: [{ type: "scatter", data: [[1, 2]] }] };
		const before = clone(op);
		setChartKind(op, "bar", item);
		expect(op).toEqual(before);
	});
});
