import { describe, expect, it } from "vitest";
import { NO_TABLE, tableOf, type ChartTable } from "../../src/core/model/chart-table";
import { addCol, addRow, dropCol, dropRow, setCell } from "../../src/core/model/chart-table-edit";
import { readGrid } from "../../src/core/model/text-grid";
import type { Rec } from "../../src/core/model/util";

/* C03: what follows a series, a slice or a shape that gets another name or goes. Written from the
 * branches that mutation testing found without a test. */

const table = (op: Rec): ChartTable => {
	const r = tableOf(op);
	if (!("table" in r)) throw new Error(`no table: ${JSON.stringify(r.reason)}`);
	return r.table;
};
const lines = (names: string[], more: Rec = {}): Rec => ({
	legend: { data: [...names] },
	xAxis: { type: "category", data: ["Q1"] },
	yAxis: {},
	series: names.map((name) => ({ type: "line", name, data: [1] })),
	...more,
});
const legend = (op: Rec): unknown => (op.legend as Rec).data;
const radar = (): Rec => ({
	legend: { data: ["A", "B"] },
	radar: { indicator: [{ text: "Speed", max: 10, min: -5 }, { text: "Cost" }] },
	series: [{ type: "radar", data: [{ name: "A", value: [1, 2] }, { name: "B", value: [3, 4] }] }],
});

describe("C03 names in the legend", () => {
	it("C03 a series without a name leaves the legend, and is back in it with a name", () => {
		const op = lines(["North", "South"]);
		setCell(table(op), 0, 1, "");
		expect(legend(op)).toEqual(["South"]);
		expect((op.series as Rec[])[0]).toEqual({ type: "line", data: [1] });
		setCell(table(op), 0, 1, "West");
		expect(legend(op)).toEqual(["South", "West"]);
	});

	it("C03 when one of two series with the same name gets another, the legend has both", () => {
		const op = lines(["North", "South"]);
		(op.series as Rec[]).push({ type: "line", name: "North", data: [2] });
		setCell(table(op), 0, 3, "West");
		expect(legend(op)).toEqual(["North", "West", "South"]);
		setCell(table(op), 0, 1, "");
		expect(legend(op)).toEqual(["West", "South"]);
	});

	it("C03 clearing one of two names that are the same leaves the other in the legend", () => {
		const op = lines(["North", "South"]);
		(op.series as Rec[]).push({ type: "line", name: "North", data: [2] });
		setCell(table(op), 0, 3, "");
		expect(legend(op)).toEqual(["North", "South"]);
	});

	it("C03 the shapes of a radar chart: another name, a new one, one that goes", () => {
		const op = radar();
		setCell(table(op), 0, 1, "First");
		expect(legend(op)).toEqual(["First", "B"]);
		addCol(table(op), 1, () => "Mid");
		expect(legend(op)).toEqual(["First", "Mid", "B"]);
		dropCol(table(op), 1);
		expect(legend(op)).toEqual(["Mid", "B"]);
	});

	it("C03 a shape written as a bare list gets a name and keeps its values", () => {
		const op: Rec = { radar: { indicator: [{ name: "Speed" }] }, series: [{ type: "radar", data: [[7]] }] };
		setCell(table(op), 0, 1, "A");
		expect((op.series as Rec[])[0]?.data).toEqual([{ value: [7], name: "A" }]);
	});

	it("C03 one of two slices with the same name goes: the legend keeps the name", () => {
		const op: Rec = { legend: { data: ["Red"] }, series: [{ type: "pie", data: [{ name: "Red", value: 1 }, { name: "Red", value: 2 }] }] };
		dropRow(table(op), 1);
		expect(legend(op)).toEqual(["Red"]);
		addRow(table(op), 1);
		dropRow(table(op), 1);
		expect(legend(op)).toEqual([]);
	});
});

describe("C03 settings beside the data", () => {
	it("C03 a radar whose indicators say text instead of name keeps saying text, and a new one has the scale", () => {
		const op = radar();
		setCell(table(op), 1, 0, "Pace");
		addRow(table(op), 1);
		expect((op.radar as Rec).indicator).toEqual([{ text: "Pace", max: 10, min: -5 }, { name: "", max: 10, min: -5 }, { text: "Cost" }]);
		expect(((op.series as Rec[])[0]?.data as Rec[]).map((s) => s.value)).toEqual([[1, null, 2], [3, null, 4]]);
	});

	it("C03 the only colour map goes with the series it was for, and stays when another one goes", () => {
		const op = lines(["North", "South"], { visualMap: { seriesIndex: 1, min: 0 } });
		dropCol(table(op), 1);
		expect(op.visualMap).toEqual({ seriesIndex: 0, min: 0 });
		addCol(table(op), 1, () => "New");
		dropCol(table(op), 1);
		expect("visualMap" in op).toBe(false);
	});

	it("C03 a colour map for every series says nothing about one, and is left alone", () => {
		for (const seriesIndex of [undefined, null, "all"]) {
			const op = lines(["North", "South"], { visualMap: { seriesIndex, min: 0 } });
			dropCol(table(op), 1);
			expect(op.visualMap).toEqual({ seriesIndex, min: 0 });
		}
	});

	it("C03 series that name their axis by id, with two to choose from, are not guessed", () => {
		const op = lines(["North"], { xAxis: [{ id: "a", data: ["Q1"] }, { id: "b", data: ["Q2"] }] });
		expect("table" in tableOf(op)).toBe(true);
		(op.series as Rec[])[0]!.xAxisId = "b";
		expect(tableOf(op)).toEqual({ reason: NO_TABLE.twoAxes });
	});

	it("C03 bars need an axis with names, also when there are no bars yet", () => {
		expect(tableOf({ xAxis: {}, yAxis: {}, series: [{ type: "bar", data: [] }] })).toEqual({ reason: NO_TABLE.noAxis });
		expect("table" in tableOf({ xAxis: {}, yAxis: {}, series: [{ type: "scatter", data: [] }] })).toBe(true);
	});

	it("C03 a quoted cell can be the last of its line", () => {
		expect(readGrid('a\t"b\nc"\nd\te', 9)).toEqual([["a", "b c"], ["d", "e"]]);
	});
});
