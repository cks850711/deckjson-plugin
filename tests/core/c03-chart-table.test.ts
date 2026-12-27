import { describe, expect, it } from "vitest";
import { nativeMap } from "../../src/core/export/native-chart";
import { exportLabelsFor } from "../../src/core/export/labels";
import { cvSet } from "../../src/core/model/chart-edit";
import { tableOf, type ChartTable } from "../../src/core/model/chart-table";
import { addCol, addRow, cellText, dropCol, dropRow, setCell } from "../../src/core/model/chart-table-edit";
import type { Rec } from "../../src/core/model/util";

/* C03: which charts fit a table, what the table shows, and that a change touches one cell of the option. */

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const table = (op: Rec): ChartTable => {
	const r = tableOf(op);
	if (!("table" in r)) throw new Error(`no table: ${JSON.stringify(r.reason)}`);
	return r.table;
};
const reason = (op: Rec): string => {
	const r = tableOf(op);
	return "table" in r ? "table" : typeof r.reason === "string" ? r.reason : r.reason[0];
};
/** The whole table as text, the names on top and the first column at the left. */
const all = (t: ChartTable): string[][] => Array.from({ length: t.rows + 1 }, (_, r) => Array.from({ length: t.cols + 1 }, (_c, c) => cellText(t, r, c)));

const bar = (): Rec => ({
	legend: { data: ["North", { name: "South", icon: "circle" }], selected: { South: false } },
	xAxis: { type: "category", data: ["Q1", { value: "Q2", textStyle: { color: "#f00" } }, "Q3"], axisLabel: { rotate: 30 } },
	yAxis: { type: "value" },
	series: [
		{ type: "bar", name: "North", data: [5, { value: 8, itemStyle: { color: "#4D9DE0" }, label: { show: true } }, null], barWidth: "40%" },
		{ type: "bar", name: "South", data: [1, "-", 3], itemStyle: { color: "#E15554", borderRadius: 6 }, markLine: { data: [{ yAxis: 2 }] } },
	],
});
const pie = (): Rec => ({ legend: { data: ["Red", "Blue"] }, series: [{ type: "pie", name: "Share", radius: ["40%", "70%"], data: [{ name: "Red", value: 3, itemStyle: { color: "#f00" } }, { name: "Blue", value: 7 }, 4] }] });
const radar = (): Rec => ({ radar: { indicator: [{ name: "Speed", max: 10 }, { name: "Cost", max: 5 }] }, series: [{ type: "radar", data: [{ name: "A", value: [1, 2], lineStyle: { color: "#123456", width: 3 } }, { name: "B", value: [3, 4] }] }] });
const dots = (): Rec => ({ xAxis: {}, yAxis: {}, series: [{ type: "scatter", name: "S", data: [[1, 2], { value: [3, 4], symbolSize: 20 }] }, { type: "scatter", name: "T", data: [[1, 5], [3, 6]] }] });

describe("C03 what the table shows", () => {
	it("C03 a category chart: categories down, series across, empty points empty", () => {
		expect(all(table(bar()))).toEqual([["", "North", "South"], ["Q1", "5", "1"], ["Q2", "8", ""], ["Q3", "", "3"]]);
	});

	it("C03 a horizontal bar chart has its categories on the other axis", () => {
		const op = bar();
		[op.xAxis, op.yAxis] = [op.yAxis, op.xAxis];
		expect(all(table(op))[1]).toEqual(["Q1", "5", "1"]);
	});

	it("C03 bars and lines on two value axes, and an axis that names no type, are still one table", () => {
		const op: Rec = { xAxis: [{ data: ["a", "b"] }], yAxis: [{}, {}], series: [{ type: "bar", data: [1, 2] }, { type: "line", yAxisIndex: 1, data: [0.1, 0.2] }] };
		expect(all(table(op))).toEqual([["", "", ""], ["a", "1", "0.1"], ["b", "2", "0.2"]]);
	});

	it("C03 more values than categories show as rows without a category", () => {
		const op: Rec = { xAxis: { type: "category", data: ["a"] }, yAxis: {}, series: [{ type: "line", data: [1, 2] }, { type: "line" }] };
		expect(all(table(op))).toEqual([["", "", ""], ["a", "1", ""], ["", "2", ""]]);
	});

	it("C03 a pie, a funnel and a gauge: names and one column of values", () => {
		expect(all(table(pie()))).toEqual([["", "Share"], ["Red", "3"], ["Blue", "7"], ["", "4"]]);
		for (const type of ["funnel", "gauge"]) expect(all(table({ series: [{ type, data: [{ name: "x", value: 1 }] }] }))).toEqual([["", ""], ["x", "1"]]);
	});

	it("C03 a radar chart: indicators down, one column for each shape", () => {
		expect(all(table(radar()))).toEqual([["", "A", "B"], ["Speed", "1", "3"], ["Cost", "2", "4"]]);
	});

	it("C03 a scatter chart: X down, one column of Y for each series that has the same X", () => {
		const t = table(dots());
		expect(all(t)).toEqual([["", "S", "T"], ["1", "2", "5"], ["3", "4", "6"]]);
		expect(t.numericFirst).toBe(true);
		expect(table({ xAxis: { type: "time" }, yAxis: {}, series: [{ type: "line", data: [["2026-01-01", 2]] }] }).numericFirst).toBe(false);
	});
});

describe("C03 charts that do not fit a table are told apart, never drawn wrong", () => {
	const cat = (series: Rec[], more: Rec = {}): Rec => ({ xAxis: { type: "category", data: ["a", "b"] }, yAxis: {}, series, ...more });
	it.each<[string, Rec, string]>([
		["no series", {}, "這張圖還沒有系列"],
		["only things that are no series", { series: [1, null] }, "這張圖還沒有系列"],
		["a map", { series: [{ type: "map", map: "x", data: [{ name: "A", value: 1 }] }] }, "「{0}」的資料不是一格一個數字"],
		["a tree map", { series: [{ type: "treemap", data: [{ name: "A", value: 1, children: [] }] }] }, "「{0}」的資料不是一格一個數字"],
		["a heat map", cat([{ type: "heatmap", data: [[0, 0, 1]] }]), "「{0}」的資料不是一格一個數字"],
		["a kind nobody knows", cat([{ type: "constructor", data: [1] }]), "「{0}」的資料不是一格一個數字"],
		["no kind at all", cat([{ data: [1] }]), "「{0}」的資料不是一格一個數字"],
		["a dataset", { dataset: { source: [["a", 1]] }, xAxis: { type: "category" }, yAxis: {}, series: [{ type: "bar" }] }, "資料集中寫在 dataset 裡，不在各系列裡"],
		["a timeline", { baseOption: cat([{ type: "bar", data: [1] }]), options: [] }, "設定分成好幾份（時間軸，或依大小切換）"],
		["data that is a text, as a function written down", cat([{ type: "bar", data: "function () { return [1]; }" }]), "資料不是一份清單"],
		["points of several numbers", cat([{ type: "bar", data: [[0, 1], [1, 2]] }]), "一個點有好幾個數字"],
		["bubbles", { xAxis: {}, yAxis: {}, series: [{ type: "scatter", data: [[1, 2, 3]] }] }, "一個點有好幾個數字"],
		["values that are words", cat([{ type: "bar", data: [1, "many"] }]), "有的數值不是數字"],
		["a value that is an object", cat([{ type: "bar", data: [{ value: { a: 1 } }] }]), "有的數值不是數字"],
		["values without a category axis", { xAxis: {}, yAxis: {}, series: [{ type: "bar", data: [1, 2] }] }, "找不到寫著類別名稱的座標軸"],
		["categories on both axes", cat([{ type: "bar", data: [1] }], { yAxis: { type: "category", data: ["x"] } }), "各系列用的類別不是同一組"],
		["two category axes", { xAxis: [{ type: "category", data: ["a"] }, { type: "category", data: ["b"] }], yAxis: {}, series: [{ type: "bar", data: [1] }, { type: "bar", xAxisIndex: 1, data: [2] }] }, "各系列用的類別不是同一組"],
		["a polar chart", cat([{ type: "bar", coordinateSystem: "polar", data: [1] }]), "用的不是一般的直角座標"],
		["columns named by encode", cat([{ type: "bar", encode: { x: 0 }, data: [1] }]), "資料用 encode 指定欄位"],
		["two pies", { series: [{ type: "pie", data: [1] }, { type: "pie", data: [2] }] }, "這種圖有兩個以上的系列，名稱各自不同"],
		["a pie among bars", cat([{ type: "bar", data: [1] }, { type: "pie", data: [2] }]), "不同種類的圖疊在一起"],
		["scatter series with their own X", { xAxis: {}, yAxis: {}, series: [{ type: "scatter", data: [[1, 2]] }, { type: "scatter", data: [[2, 2]] }] }, "各系列的 X 不一樣"],
		["a radar without indicators", { series: [{ type: "radar", data: [{ value: [1] }] }] }, "找不到雷達圖的指標"],
	])("C03 %s", (_name, op, want) => {
		expect(reason(op)).toBe(want);
	});

	it("C03 a dataset that no series uses is no hindrance", () => {
		expect(reason(cat([{ type: "bar", data: [1] }], { dataset: {} }))).toBe("table");
	});

	it("C03 looking changes nothing", () => {
		for (const op of [bar(), pie(), radar(), dots()]) {
			const before = clone(op);
			all(table(op));
			expect(op).toEqual(before);
		}
	});
});

describe("C03 one cell is one change", () => {
	/** `op` after the text went into the cell, and what the same option would be after `change`. */
	const typed = (make: () => Rec, r: number, c: number, text: string, change: Readonly<Record<string, unknown>>): void => {
		const op = make();
		const want = make();
		for (const [path, value] of Object.entries(change)) cvSet(want, path, value);
		expect(setCell(table(op), r, c, text)).toBe("ok");
		expect(op).toEqual(want);
	};

	it("C03 a plain value, and one with its own colour and label, keep all else", () => {
		typed(bar, 1, 1, "6", { "series.0.data.0": 6 });
		typed(bar, 2, 1, "9.5", { "series.0.data.1.value": 9.5 });
		typed(pie, 1, 1, "4", { "series.0.data.0.value": 4 });
		typed(pie, 3, 1, "5", { "series.0.data.2": 5 });
		typed(radar, 2, 2, "5", { "series.0.data.1.value.1": 5 });
		typed(dots, 2, 1, "9", { "series.0.data.1.value.1": 9 });
	});

	it("C03 an emptied number is an empty point, not a zero", () => {
		typed(bar, 1, 1, "", { "series.0.data.0": null });
		typed(bar, 2, 1, "  ", { "series.0.data.1.value": null });
		const op = bar();
		expect([setCell(table(op), 3, 1, ""), setCell(table(op), 2, 2, "")]).toEqual(["same", "same"]);
		expect(op).toEqual(bar());
	});

	it("C03 what is no number is not written", () => {
		const op = bar();
		expect(setCell(table(op), 1, 1, "abc")).toBe("bad");
		expect(op).toEqual(bar());
	});

	it("C03 the same number, however it is written, is no change", () => {
		const op = bar();
		expect(setCell(table(op), 1, 1, "5.0")).toBe("same");
		expect(op).toEqual(bar());
	});

	it("C03 a category stays an object, and a number stays a number", () => {
		typed(bar, 1, 0, "Jan", { "xAxis.data.0": "Jan" });
		typed(bar, 2, 0, "Feb", { "xAxis.data.1.value": "Feb" });
		const years = (): Rec => ({ xAxis: { type: "category", data: [2024] }, yAxis: {}, series: [{ type: "bar", data: [1] }] });
		typed(years, 1, 0, "2025", { "xAxis.data.0": 2025 });
		typed(years, 1, 0, "2025 H1", { "xAxis.data.0": "2025 H1" });
	});

	it("C03 a slice without a name becomes one with a name", () => {
		typed(pie, 3, 0, "Green", { "series.0.data.2": { value: 4, name: "Green" }, "legend.data.2": "Green" });
	});

	it("C03 an indicator and an X are written where they are", () => {
		typed(radar, 1, 0, "Pace", { "radar.indicator.0.name": "Pace" });
		typed(dots, 2, 0, "7", { "series.0.data.1.value.0": 7, "series.1.data.1.0": 7 });
		expect(setCell(table(dots()), 1, 0, "x")).toBe("bad");
	});

	it("C03 a new name reaches the legend, and what the legend hides stays hidden", () => {
		typed(bar, 0, 2, "West", { "series.1.name": "West", "legend.data.1.name": "West", "legend.selected": { West: false } });
		typed(pie, 1, 0, "Pink", { "series.0.data.0.name": "Pink", "legend.data.0": "Pink" });
	});

	it("C03 a value below the end of a series fills the gap with empty points", () => {
		const op: Rec = { xAxis: { type: "category", data: ["a", "b", "c"] }, yAxis: {}, series: [{ type: "bar", data: [1] }] };
		expect(setCell(table(op), 3, 1, "3")).toBe("ok");
		expect((op.series as Rec[])[0]?.data).toEqual([1, null, 3]);
	});

	it("C03 a cell that is not there, and the corner, take nothing", () => {
		const op = bar();
		for (const [r, c] of [[0, 0], [9, 1], [1, 9], [-1, 1]] as const) expect(setCell(table(op), r, c, "7")).toBe("same");
		expect(op).toEqual(bar());
	});

	it("C03 names such as __proto__ stay plain text", () => {
		const op = bar();
		setCell(table(op), 0, 1, "__proto__");
		expect((op.series as Rec[])[0]?.name).toBe("__proto__");
		expect(({} as Rec).South).toBeUndefined();
	});
});

describe("C03 rows and columns", () => {
	it("C03 a new row goes below the one named, in every series, without touching the others", () => {
		const op = bar();
		const t = table(op);
		addRow(t, 1);
		expect(all(t)).toEqual([["", "North", "South"], ["Q1", "5", "1"], ["", "", ""], ["Q2", "8", ""], ["Q3", "", "3"]]);
		addRow(t, 4);
		expect(t.rows).toBe(5);
		expect((op.series as Rec[])[0]?.data).toEqual([5, null, { value: 8, itemStyle: { color: "#4D9DE0" }, label: { show: true } }, null, null]);
	});

	it("C03 a deleted row leaves with its category and its points; the last one stays", () => {
		const op = bar();
		const t = table(op);
		expect(dropRow(t, 2)).toBe(true);
		expect(all(t).slice(1)).toEqual([["Q1", "5", "1"], ["Q3", "", "3"]]);
		dropRow(t, 1);
		expect(dropRow(t, 1)).toBe(false);
		expect(t.rows).toBe(1);
	});

	it("C03 a new series has the kind and look of the one before it, but its own colour, name and no points", () => {
		const op = bar();
		const t = table(op);
		expect(addCol(t, 2, (n) => `Series ${String(n)}`)).toBe(true);
		const ss = op.series as Rec[];
		expect(ss[2]).toEqual({ type: "bar", name: "Series 3", data: [null, null, null], itemStyle: { borderRadius: 6 } });
		expect((op.legend as Rec).data).toEqual(["North", { name: "South", icon: "circle" }, "Series 3"]);
	});

	it("C03 a series put between two others is between them in the legend too", () => {
		const op = bar();
		addCol(table(op), 1, () => "Mid");
		expect((op.legend as Rec).data).toEqual(["North", "Mid", { name: "South", icon: "circle" }]);
		expect((op.series as Rec[]).map((s) => s.name)).toEqual(["North", "Mid", "South"]);
	});

	it("C03 an area stays an area, whatever colour it had", () => {
		const op: Rec = { xAxis: { type: "category", data: ["a"] }, yAxis: {}, series: [{ type: "line", id: "x", data: [1], areaStyle: { color: "#123" }, lineStyle: { width: 3, color: "#123" }, emphasis: { itemStyle: { color: "#123" } } }] };
		addCol(table(op), 1, () => "N");
		expect((op.series as Rec[])[1]).toEqual({ type: "line", name: "N", data: [null], areaStyle: {}, lineStyle: { width: 3 }, emphasis: { itemStyle: {} } });
	});

	it("C03 the name of a new series is one that is not taken", () => {
		const op: Rec = { xAxis: { type: "category", data: ["a"] }, yAxis: {}, series: [{ type: "bar", name: "Series 3", data: [1] }, { type: "bar", name: "Series 2", data: [1] }] };
		addCol(table(op), 1, (n) => `Series ${String(n)}`);
		expect((op.series as Rec[]).map((s) => s.name)).toEqual(["Series 3", "Series 4", "Series 2"]);
	});

	it("C03 a deleted series leaves the legend and the settings that point at a series by number", () => {
		const op = bar();
		(op.series as Rec[]).push({ type: "line", name: "Sum", data: [6, 8, 3] });
		op.visualMap = [{ seriesIndex: 0 }, { seriesIndex: [1, 2] }, { seriesIndex: 1 }, { show: false }];
		const t = table(op);
		expect(dropCol(t, 2)).toBe(true);
		expect(op.legend).toEqual({ data: ["North"], selected: {} });
		expect((op.series as Rec[]).map((s) => s.name)).toEqual(["North", "Sum"]);
		expect(op.visualMap).toEqual([{ seriesIndex: 0 }, { seriesIndex: [1] }, { show: false }]);
		dropCol(t, 1);
		expect(dropCol(t, 1)).toBe(false);
	});

	it("C03 a name two series share stays in the legend while one of them has it", () => {
		const op = bar();
		(op.series as Rec[])[1]!.name = "North";
		op.legend = { data: ["North"] };
		dropCol(table(op), 2);
		expect(op.legend).toEqual({ data: ["North"] });
	});

	it("C03 a pie has one column: none is added, none taken; its slices come and go", () => {
		const op = pie();
		const t = table(op);
		expect([addCol(t, 1, () => "x"), dropCol(t, 1)]).toEqual([false, false]);
		dropRow(t, 1);
		expect(op).toEqual({ legend: { data: ["Blue"] }, series: [{ type: "pie", name: "Share", radius: ["40%", "70%"], data: [{ name: "Blue", value: 7 }, 4] }] });
		addRow(t, 2);
		expect((op.series as Rec[])[0]?.data).toEqual([{ name: "Blue", value: 7 }, 4, { name: "", value: null }]);
	});

	it("C03 a radar gets indicators with a scale, and shapes; a scatter chart gets points in every series", () => {
		const op = radar();
		const t = table(op);
		addRow(t, 2);
		addCol(t, 1, () => "C");
		expect(op.radar).toEqual({ indicator: [{ name: "Speed", max: 10 }, { name: "Cost", max: 5 }, { name: "", max: 5 }] });
		expect(((op.series as Rec[])[0]?.data as Rec[])[1]).toEqual({ name: "C", value: [null, null, null], lineStyle: { width: 3 } });
		dropCol(t, 1);
		dropRow(t, 1);
		expect(all(t)).toEqual([["", "C", "B"], ["Cost", "", "4"], ["", "", ""]]);
		const xy = dots();
		const d = table(xy);
		addRow(d, 2);
		addCol(d, 2, () => "U");
		expect((xy.series as Rec[]).map((s) => (s.data as unknown[]).length)).toEqual([3, 3, 3]);
		expect((xy.series as Rec[])[2]?.data).toEqual([[1, null], [3, null], [null, null]]);
		dropRow(d, 1);
		expect(all(d)[1]).toEqual(["3", "4", "6", ""]);
	});

	it("C03 the first row and column of a chart that has none yet", () => {
		const op: Rec = { xAxis: { type: "category", data: [] }, yAxis: {}, series: [{ type: "bar", data: [] }] };
		const t = table(op);
		expect(t.rows).toBe(0);
		addRow(t, 0);
		setCell(t, 1, 0, "a");
		setCell(t, 1, 1, "2");
		expect([op.xAxis, op.series]).toEqual([{ type: "category", data: ["a"] }, [{ type: "bar", data: [2] }]]);
	});

	it("C03 what the table made still exports as a native chart, an empty point as a gap", () => {
		const op = bar();
		const t = table(op);
		addRow(t, 3);
		addCol(t, 2, () => "New");
		setCell(t, 1, 3, "12%");
		setCell(t, 2, 2, "4");
		const m = nativeMap(op, exportLabelsFor("en"));
		expect(m.ok && m.data.map((d) => [d.name, d.values])).toEqual([["North", [5, 8, null, null]], ["South", [1, 4, 3, null]], ["New", [12, null, null, null]]]);
	});
});
