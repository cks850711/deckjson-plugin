/* C04: scatter charts in the chart window: turning a chart into one and back, joining the points, and the data table
 * with one column of X values or one for each series. */
import { describe, expect, it } from "vitest";
import { nativeChartOk } from "../../src/core/model/chart";
import { CHART_KINDS, chartKind, chartShape, setChartKind, type ChartKind } from "../../src/core/model/chart-edit";
import { buildChartForm, fillText, type ChartForm, type Field, type Section } from "../../src/core/model/chart-form";
import { tableFor, type ChartTable } from "../../src/core/model/chart-table";
import { addCol, addRow, cellText, dropCol, dropRow, pasteGrid, setCell } from "../../src/core/model/chart-table-edit";
import { joinOf, setJoin } from "../../src/core/model/chart-xy";
import { cloneJson as clone, type Rec } from "../../src/core/model/util";

const item = (n: number): string => `Item ${String(n)}`;
const name = (n: number): string => `Series ${String(n)}`;
const kindOf = (op: Rec): string | null => chartKind(op, chartShape(op));
const series = (op: Rec): Rec[] => op.series as Rec[];
const data = (op: Rec): unknown[] => series(op).map((s) => s.data);
const to = (op: Rec, ...kinds: ChartKind[]): Rec => {
	for (const k of kinds) setChartKind(op, k, item);
	return op;
};

const num: Rec = { type: "value" };
const cat = (names: unknown[], ...lists: unknown[][]): Rec => ({ xAxis: { type: "category", data: names }, yAxis: { ...num }, series: lists.map((d, i) => ({ type: "bar", name: "AB"[i], data: d })) });
const dots = (...lists: unknown[][]): Rec => ({ xAxis: { ...num }, yAxis: { ...num }, series: lists.map((d, i) => ({ type: "scatter", name: "ABC"[i], data: d })) });
/** The numbers of the check with PowerPoint. */
const apart = (): Rec => dots([[0.7, 2.7], [1.8, 3.2], [2.6, 0.8]], [[1, 1.5], [2, -1]]);

describe("C04 which charts are scatter charts", () => {
	it("C04 the kind is offered, and read from points at an X and a Y, joined or not", () => {
		expect(CHART_KINDS).toContainEqual(["scatter", "散布圖"]);
		expect(kindOf(apart())).toBe("scatter");
		const mixed = apart();
		series(mixed)[1]!.type = "line";
		expect(kindOf(mixed)).toBe("scatter");
		expect(kindOf({ ...apart(), xAxis: { type: "log" } })).toBe("scatter");
	});

	it.each<[string, Rec]>([
		["bars among the points", { ...apart(), series: [{ type: "scatter", data: [[1, 2]] }, { type: "bar", data: [[1, 2]] }] }],
		["a category axis", { ...cat(["a"]), series: [{ type: "scatter", data: [1] }] }],
		["a time axis", { ...apart(), xAxis: { type: "time" } }],
		["another coordinate system", { ...apart(), series: [{ type: "scatter", coordinateSystem: "polar", data: [[1, 2]] }] }],
		["lines without an X", { xAxis: num, yAxis: num, series: [{ type: "line", data: [1, 2] }] }],
		["areas", { xAxis: num, yAxis: num, series: [{ type: "line", areaStyle: {}, data: [[1, 2]] }] }],
		["stacked lines", { xAxis: num, yAxis: num, series: [{ type: "line", stack: "s", data: [[1, 2]] }] }],
	])("C04 not covered: %s", (_what, op) => {
		const before = clone(op);
		expect(kindOf(op)).toBeNull();
		expect(to(op, "bar")).toEqual(before);
	});

	it.each<[string, Rec, string | null]>([
		["says nothing", {}, "scatter"],
		["has names", { data: ["a", "b"] }, null],
	])("C04 an axis without a type that %s, for X and for Y", (_what, axis, kind) => {
		expect(kindOf({ ...apart(), xAxis: clone(axis) })).toBe(kind);
		expect(kindOf({ ...apart(), yAxis: clone(axis) })).toBe(kind);
	});

	it("C04 joined points can be a native chart, a line without an X cannot", () => {
		const op = apart();
		for (const s of series(op)) setJoin(s, "straight");
		expect(nativeChartOk(op)).toBe(true);
		expect(nativeChartOk({ xAxis: num, yAxis: num, series: [{ type: "line", data: [1, 2] }] })).toBe(false);
		expect(nativeChartOk({ xAxis: num, yAxis: num, series: [{ type: "line", areaStyle: {}, data: [[1, 2]] }] })).toBe(false);
	});
});

describe("C04 changing the kind keeps the data", () => {
	it("C04 categories that are numbers become the X values", () => {
		const op = to(cat(["0.7", "1,800", 2.6], [2.7, 3.2, 0.8], [1.5, null, "2"]), "scatter");
		expect(kindOf(op)).toBe("scatter");
		expect(data(op)).toEqual([[[0.7, 2.7], { name: "1,800", value: [1800, 3.2] }, [2.6, 0.8]], [[0.7, 1.5], { name: "1,800", value: [1800, null] }, [2.6, "2"]]]);
		expect([op.xAxis, op.yAxis]).toEqual([num, num]);
	});

	it("C04 other categories get 1, 2, 3 and come back with the kind", () => {
		const start = cat(["Jan", "Feb", "Mar"], [5, 6, 7], [1, { value: 2, itemStyle: { color: "#FF0000" } }]);
		const op = to(clone(start), "scatter");
		expect(series(op)[1]?.data).toEqual([{ name: "Jan", value: [1, 1] }, { name: "Feb", value: [2, 2], itemStyle: { color: "#FF0000" } }, { name: "Mar", value: [3, null] }]);
		to(op, "bar");
		expect((op.xAxis as Rec).data).toEqual(["Jan", "Feb", "Mar"]);
		expect(data(op)).toEqual([[5, 6, 7], [1, { value: 2, itemStyle: { color: "#FF0000" } }, null]]);
	});

	it.each<ChartKind>(["bar", "barH", "line", "area"])("C04 %s to scatter and back is the same chart", (kind) => {
		const start = to(cat(["a", "b"], [1, 2], [3, null]), kind);
		expect(to(clone(start), "scatter", kind)).toEqual(start);
	});

	it("C04 a pie to scatter and back keeps names and values", () => {
		const pie: Rec = { series: [{ type: "pie", data: [{ name: "x", value: 3 }, { name: "y", value: 4 }] }] };
		const op = to(clone(pie), "scatter");
		expect(data(op)).toEqual([[{ name: "x", value: [1, 3] }, { name: "y", value: [2, 4] }]]);
		expect(to(op, "pie")).toEqual(pie);
	});

	it("C04 series with X values of their own share the sorted ones as categories, nothing is lost", () => {
		const op = to(dots([[3, 30], [1, 10], [1, 11]], [[2, 20], [1, 12]]), "line");
		expect((op.xAxis as Rec).data).toEqual(["1", "1", "2", "3"]);
		expect(data(op)).toEqual([[10, 11, null, 30], [12, null, 20, null]]);
		to(op, "scatter");
		expect(data(op)).toEqual([[[1, 10], [1, 11], [2, null], [3, 30]], [[1, 12], [1, null], [2, 20], [3, null]]]);
	});

	it("C04 X values all series share keep their order, and only the first series makes a pie", () => {
		const op = dots([[3, 1], [1, 2]], [[3, 5], [1, 6]]);
		expect((to(clone(op), "bar").xAxis as Rec).data).toEqual(["3", "1"]);
		expect(series(to(clone(op), "doughnut"))).toEqual([{ type: "pie", name: "A", radius: ["45%", "70%"], data: [{ name: "3", value: 1 }, { name: "1", value: 2 }] }]);
	});

	it("C04 what a bar or a line has and a point has not goes, colours stay", () => {
		const op = cat(["a"], [1], [2]);
		Object.assign(series(op)[0] as Rec, { barWidth: "40%", stack: "s", itemStyle: { color: "#112233", borderRadius: 4 } });
		Object.assign(series(op)[1] as Rec, { type: "line", smooth: true, symbol: "none", lineStyle: { color: "#445566" } });
		const [a, b] = series(to(op, "scatter"));
		expect(a).toEqual({ type: "scatter", name: "A", itemStyle: { color: "#112233" }, data: [{ name: "a", value: [1, 1] }] });
		expect(b).toEqual({ type: "scatter", name: "B", lineStyle: { color: "#445566" }, itemStyle: { color: "#445566" }, data: [{ name: "a", value: [1, 2] }] });
	});
});

describe("C04 joining the points", () => {
	it("C04 the points look the same with a line and without", () => {
		const s: Rec = { type: "scatter", data: [[1, 2]] };
		setJoin(s, "smooth");
		expect(s).toEqual({ type: "line", symbol: "circle", symbolSize: 10, smooth: true, data: [[1, 2]] });
		expect(joinOf(s)).toBe("smooth");
		setJoin(s, "straight");
		expect([joinOf(s), "smooth" in s]).toEqual(["straight", false]);
		setJoin(s, "none");
		expect(s).toEqual({ type: "scatter", symbol: "circle", symbolSize: 10, data: [[1, 2]] });
		const line: Rec = { type: "line", data: [[1, 2]] };
		setJoin(line, "none");
		expect(line).toEqual({ type: "scatter", symbol: "emptyCircle", symbolSize: 4, data: [[1, 2]] });
	});

	it("C04 a series that shows only its line has points again when the line goes", () => {
		for (const hidden of [{ symbol: "none" }, { showSymbol: false }]) {
			const s: Rec = { type: "line", ...hidden, data: [[1, 2]] };
			setJoin(s, "none");
			expect(s).toEqual({ type: "scatter", symbolSize: 10, data: [[1, 2]] });
		}
	});
});

function table(op: Rec, own = false): ChartTable {
	const found = tableFor(op, own);
	if ("reason" in found) throw new Error(fillText(found.reason));
	return found.table;
}
const all = (t: ChartTable): string[][] => Array.from({ length: t.rows + 1 }, (_r, r) => Array.from({ length: t.cols + 1 }, (_c, c) => cellText(t, r, c)));

describe("C04 the data table", () => {
	it("C04 with the same X values there is one column of X, also for joined points", () => {
		const op = dots([[1, 2], [3, 4]], [[1, 5], [3, 6]]);
		setJoin(series(op)[0] as Rec, "straight");
		expect(all(table(op))).toEqual([["", "A", "B"], ["1", "2", "5"], ["3", "4", "6"]]);
	});

	it("C04 series with X values of their own have two columns each, and can be of different length", () => {
		const t = table(apart());
		expect(t.kind).toBe("pairs");
		expect(all(t)).toEqual([["", "A", "", "B"], ["0.7", "2.7", "1", "1.5"], ["1.8", "3.2", "2", "-1"], ["2.6", "0.8", "", ""]]);
	});

	it("C04 a number written into one series leaves the others alone, and a point its colour and label", () => {
		const op = apart();
		const look = { itemStyle: { color: "#FF0000" }, label: { show: true } };
		(series(op)[1] as Rec).data = [{ value: [1, 1.5], ...look }, [2, -1]];
		const first = clone(series(op)[0]);
		const t = table(op);
		expect([setCell(t, 1, 2, "1.25"), setCell(t, 1, 3, "9"), setCell(t, 2, 3, ""), setCell(t, 1, 3, "x"), setCell(t, 0, 3, "New")]).toEqual(["ok", "ok", "ok", "bad", "ok"]);
		expect(series(op)).toEqual([first, { type: "scatter", name: "New", data: [{ value: [1.25, 9], ...look }, [2, null]] }]);
		// Below the end of the shorter series
		expect(setCell(t, 3, 3, "7")).toBe("ok");
		expect((series(op)[1]?.data as unknown[])[2]).toEqual([null, 7]);
		expect(series(op)[0]).toEqual(first);
	});

	it("C04 nothing is written above a column of X values", () => {
		const op = apart();
		const before = clone(op);
		expect([setCell(table(op), 0, 2, "X2"), setCell(table(op), 0, 0, "X")]).toEqual(["same", "same"]);
		expect(op).toEqual(before);
	});

	it("C04 rows go in and out of all series, columns by the pair", () => {
		const op = apart();
		addRow(table(op), 1);
		expect(data(op)).toEqual([[[0.7, 2.7], [null, null], [1.8, 3.2], [2.6, 0.8]], [[1, 1.5], [null, null], [2, -1]]]);
		dropRow(table(op), 2);
		expect(op).toEqual(apart());
		// Beside A: behind it and in front of B
		expect(addCol(table(op), 1, name)).toBe(true);
		expect(series(op).map((s) => [s.name, (s.data as unknown[]).length])).toEqual([["A", 3], ["Series 3", 0], ["B", 2]]);
		expect(all(table(op))[1]).toEqual(["0.7", "2.7", "", "", "1", "1.5"]);
		expect(dropCol(table(op), 2)).toBe(true);
		expect(op).toEqual(apart());
		expect(dropCol(table(op), 1)).toBe(true);
		expect(series(op).map((s) => s.name)).toEqual(["B"]);
	});

	it("C04 a range from a spreadsheet: X and one Y for each series", () => {
		const op = to(cat(["Jan"], [1]), "scatter");
		pasteGrid(table(op), 0, 0, [["X", "甲", "乙"], ["0.7", "2.7", "1.5"], ["1.8", "3.2", "-1"], ["2.6", "0.8", "2.2"]], name);
		expect(all(table(op))).toEqual([["", "甲", "乙"], ["0.7", "2.7", "1.5"], ["1.8", "3.2", "-1"], ["2.6", "0.8", "2.2"]]);
	});

	it("C04 a range from a spreadsheet: X and Y of each series, after asking for columns of their own", () => {
		const op = dots([[1, 1]]);
		pasteGrid(table(op, true), 0, 0, [["X", "甲", "X", "乙"], ["0.7", "2.7", "5", "1.5"], ["1.8", "3.2", "", ""]], name);
		expect(series(op).map((s) => s.name)).toEqual(["甲", "乙"]);
		expect(data(op)).toEqual([[[0.7, 2.7], [1.8, 3.2]], [[5, 1.5]]]);
		expect(table(op, true).kind).toBe("pairs");
	});

	it("C04 X values that are no numbers have no table when each series has its own", () => {
		const op = { ...dots([["a", 1]], [["b", 2]]) };
		const found = tableFor(op, false);
		expect("reason" in found && fillText(found.reason)).toBe("各系列的 X 不一樣");
	});
});

describe("C04 the visual page of a scatter chart", () => {
	const CTX = { nat: false, stack: "Total", item };
	const sectionOf = (f: ChartForm, title: string): Section => f.sections.find((s) => fillText(s.title) === title) as Section;
	const fields = (s: Section): Field[] => s.rows.flat().filter((x): x is Field => x.type !== "hint" && x.type !== "rowname");
	const set = (op: Rec, title: string, i: number, v: unknown): void => (fields(sectionOf(buildChartForm(op, CTX), title))[i] as unknown as { write(o: Rec, v: unknown): void }).write(op, v);
	const at = (op: Rec, title: string, label: string): number => fields(sectionOf(buildChartForm(op, CTX), title)).findIndex((f) => fillText(f.name) === label);

	it("C04 the range, the step and the direction of each axis go to that axis", () => {
		const op = apart();
		set(op, "座標軸", at(op, "座標軸", "X 軸最小"), -1);
		set(op, "座標軸", at(op, "座標軸", "Y 軸最小") + 1, 8);
		set(op, "座標軸", at(op, "座標軸", "Y 軸最小") + 2, 2);
		set(op, "座標軸", at(op, "座標軸", "Y 軸最小") + 3, true);
		expect([op.xAxis, op.yAxis]).toEqual([{ type: "value", min: -1 }, { type: "value", max: 8, interval: 2, inverse: true }]);
	});

	it("C04 the shape, the size, the colour and the line of one series leave the other alone", () => {
		const op = apart();
		const second = clone(series(op)[1]);
		const row = fields(sectionOf(buildChartForm(op, CTX), "系列外觀"));
		expect(row.slice(0, 4).map((f) => f.type)).toEqual(["color", "select", "number", "select"]);
		set(op, "系列外觀", 0, "112233");
		set(op, "系列外觀", 1, "emptyDiamond");
		set(op, "系列外觀", 2, 16);
		set(op, "系列外觀", 3, "smooth");
		expect(series(op)[0]).toEqual({ type: "line", smooth: true, name: "A", symbol: "emptyDiamond", symbolSize: 16, itemStyle: { color: "#112233" }, data: [[0.7, 2.7], [1.8, 3.2], [2.6, 0.8]] });
		expect(series(op)[1]).toEqual(second);
		// Joined, the points can go and the line has a width and a pattern
		set(op, "系列外觀", 1, "none");
		expect(fields(sectionOf(buildChartForm(op, CTX), "系列外觀")).slice(0, 5).map((f) => f.type)).toEqual(["color", "select", "select", "number", "select"]);
	});

	it("C04 one list joins all series, and says when they differ", () => {
		const op = apart();
		setJoin(series(op)[1] as Rec, "straight");
		const list = (): unknown => (fields(sectionOf(buildChartForm(op, CTX), "圖種"))[1] as unknown as Rec).value;
		expect(list()).toBe("");
		set(op, "圖種", 1, "smooth");
		expect(series(op).map(joinOf)).toEqual(["smooth", "smooth"]);
		expect(list()).toBe("smooth");
	});

	it("C04 a shape written by hand stays on the list until another one is picked", () => {
		const op = apart();
		(series(op)[0] as Rec).symbol = "pin";
		const shape = fields(sectionOf(buildChartForm(op, CTX), "系列外觀"))[1];
		expect(shape?.type === "select" && [shape.value, shape.options.at(-1)]).toEqual(["pin", ["pin", "自訂形狀"]]);
	});

	it("C04 to a pie with several series it asks first", () => {
		const f = fields(sectionOf(buildChartForm(apart(), CTX), "圖種"))[0];
		expect(f?.type === "select" && [f.value, !!f.ask?.(apart(), "pie"), f.ask?.(apart(), "bar")]).toEqual(["scatter", true, null]);
	});
});
