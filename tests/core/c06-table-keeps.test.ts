/* C06: what a radar chart keeps for its points and its scale while the data table changes. */
import { describe, expect, it } from "vitest";
import { setChartKind } from "../../src/core/model/chart-edit";
import { radarParts, setMax } from "../../src/core/model/chart-radar";
import { tableFor, type ChartTable } from "../../src/core/model/chart-table";
import { addCol, addRow } from "../../src/core/model/chart-table-edit";
import type { Rec } from "../../src/core/model/util";
const RED = { value: 2, itemStyle: { color: "#FF0000" } };
const table = (op: Rec): ChartTable => { const t = tableFor(op, false); if ("reason" in t) throw new Error("no table"); return t.table; };
const bars = (): Rec => ({ xAxis: { type: "category", data: ["a", "b", "c"] }, yAxis: { type: "value" }, series: [{ type: "bar", name: "A", data: [1, { ...RED }, 3] }] });

describe("C06 what waits with the points while rows and columns are added", () => {
	it("C06 a new item on top does not shift what waits for the points", () => {
		const op = bars(); setChartKind(op, "radar", String); addRow(table(op), 0); setChartKind(op, "bar", String);
		expect((op.series as Rec[])[0]?.data).toEqual([null, 1, RED, 3]);
	});
	it("C06 a new series does not take over what waits for the points of another", () => {
		const op = bars(); setChartKind(op, "radar", String); addCol(table(op), 1, String); setChartKind(op, "bar", String);
		expect((op.series as Rec[])[1]?.data).toEqual([null, null, null]);
	});
});

const radar = (min: number): Rec => ({ radar: { indicator: ["a", "b", "c"].map((name) => ({ name, min, max: 10 })) }, series: [{ type: "radar", data: [{ value: [-5, 2, 3] }] }] });

describe("C06 numbers below the least one", () => {
	it("C06 a number below the least one is framed too", () => expect([table(radar(0)).beyond, table(radar(-5)).beyond]).toEqual([1, 0]));
	it("C06 the largest value emptied: with numbers below 0 the least one follows too", () => {
		const op = radar(0); const p = radarParts(op, op.series as Rec[]); if (!p) throw new Error("none");
		setMax(p, undefined); expect(table(op).beyond).toBe(0);
	});
});
