/* C05: bubble charts in the chart window: turning a chart into one and back, the data table with X, Y and size, and
 * circles whose area follows the size. */
import { describe, expect, it } from "vitest";
import { nativeChartOk } from "../../src/core/model/chart";
import { CHART_KINDS, chartKind, chartShape, setChartKind, type ChartKind } from "../../src/core/model/chart-edit";
import { buildChartForm, fillText, type ChartForm, type Field } from "../../src/core/model/chart-form";
import { tableFor, type ChartTable } from "../../src/core/model/chart-table";
import { addCol, addRow, cellText, dropCol, dropRow, isFixed, pasteGrid, setCell } from "../../src/core/model/chart-table-edit";
import { cloneJson as clone, type Rec } from "../../src/core/model/util";

const item = (n: number): string => `Item ${String(n)}`;
const name = (n: number): string => `Series ${String(n)}`;
const kindOf = (op: Rec): string | null => chartKind(op, chartShape(op));
const series = (op: Rec): Rec[] => op.series as Rec[];
const to = (op: Rec, ...kinds: ChartKind[]): Rec => {
	for (const k of kinds) setChartKind(op, k, item, () => 80);
	return op;
};
const num: Rec = { type: "value" };
const plot = (...lists: unknown[][]): Rec => ({ xAxis: { ...num }, yAxis: { ...num }, series: lists.map((data, i) => ({ type: "scatter", name: "ABC"[i], data })) });
const cat = (names: unknown[], ...lists: unknown[][]): Rec => ({ xAxis: { type: "category", data: names }, yAxis: { ...num }, series: lists.map((d, i) => ({ type: "bar", name: "AB"[i], data: d })) });
const values = (op: Rec): unknown[] => series(op).map((s) => (s.data as Rec[]).map((d) => (Array.isArray(d) ? d : d.value)));
/** The diameters on the canvas; null for a point that is not drawn. */
const circles = (op: Rec): unknown[] => series(op).map((s) => (s.data as Rec[]).map((d) => (d.symbol === "none" ? null : d.symbolSize)));

function table(op: Rec): ChartTable {
	const found = tableFor(op, false);
	if ("reason" in found) throw new Error(fillText(found.reason));
	return found.table;
}
const all = (t: ChartTable): string[][] => Array.from({ length: t.rows + 1 }, (_r, r) => Array.from({ length: t.cols + 1 }, (_c, c) => cellText(t, r, c)));

/** A chart as the window makes it: sizes 100, 25 and 4 with a largest circle of 80 px. */
function made(...lists: unknown[][]): Rec {
	const op = to(plot(...lists.map((l) => (l as number[][]).map((p) => p.slice(0, 2)))), "bubble");
	lists.forEach((l, i) => (l as number[][]).forEach((p, r) => setCell(table(op), r + 1, i * 3 + 2, String(p[2]))));
	return op;
}
const THREE = [[1, 10, 100], [2, 20, 25], [3, 30, 4]];

describe("C05 which charts are bubble charts", () => {
	it("C05 the kind is offered after the scatter chart", () => {
		expect(CHART_KINDS.slice(-2)).toEqual([["scatter", "散布圖"], ["bubble", "泡泡圖"]]);
	});

	it.each<[string, unknown[], string]>([
		["three numbers", [[1, 2, 3]], "bubble"],
		["as objects", [{ value: [1, 2, 3], symbolSize: 20 }], "bubble"],
		["an empty size", [[1, 2, null]], "bubble"],
		["some with a size", [[1, 2], [3, 4, 5]], "bubble"],
		["two numbers", [[1, 2]], "scatter"],
		["a word in the third place", [[1, 2, "north"]], "scatter"],
		["four numbers", [[1, 2, 3, 4]], "scatter"],
	])("C05 points with %s", (_what, data, kind) => {
		expect(kindOf(plot(data))).toBe(kind);
	});

	it("C05 a joined series among them is none of a bubble chart", () => {
		const op = plot([[1, 2, 3]], [[1, 2]]);
		series(op)[1]!.type = "line";
		expect(kindOf(op)).toBe("scatter");
	});
});

describe("C05 changing the kind keeps the data", () => {
	it("C05 a scatter chart keeps X and Y, and every bubble is as large as the others", () => {
		const op = to(plot([[1, 2], [3, 4]], [[5, 6]]), "bubble");
		expect(kindOf(op)).toBe("bubble");
		expect(values(op)).toEqual([[[1, 2, 1], [3, 4, 1]], [[5, 6, 1]]]);
		expect(circles(op)).toEqual([[80, 80], [80]]);
		expect(nativeChartOk(op)).toBe(true);
	});

	it.each<ChartKind>(["scatter", "bar", "line", "area", "barH", "pie", "doughnut"])("C05 the sizes and the scale are back after a visit to %s", (kind) => {
		const op = made(THREE);
		const before = clone(op);
		expect(circles(before)).toEqual([[80, 40, 16]]);
		to(op, kind);
		expect(kindOf(op)).toBe(kind);
		to(op, "bubble");
		expect([values(op), circles(op)]).toEqual([values(before), circles(before)]);
	});

	it("C05 a scatter chart made of bubbles has points of one size again", () => {
		const op = to(made(THREE), "scatter");
		for (const s of [series(op)[0], ...(series(op)[0]?.data as Rec[])]) expect([s?.symbolSize, s?.symbol]).toEqual([undefined, undefined]);
	});

	it("C05 bars and points without sizes come back as they were", () => {
		for (const [start, kind] of [[cat(["a", "b"], [1, 2], [3, null]), "bar"], [plot([[1, 2], [3, 4]]), "scatter"]] as const) expect(to(clone(start), "bubble", kind)).toEqual(start);
	});

	it("C05 joined points lose the line and keep its color", () => {
		const op = plot([[1, 2]]);
		Object.assign(series(op)[0] as Rec, { type: "line", smooth: true, symbol: "emptyDiamond", symbolSize: 9, lineStyle: { color: "#112233" } });
		const [s] = series(to(op, "bubble"));
		expect([s?.type, s?.smooth, s?.symbol, (s?.itemStyle as Rec).color]).toEqual(["scatter", undefined, undefined, "#112233"]);
	});

	it("C05 a chart without data can be one too", () => {
		expect(kindOf(to(cat([], []), "bubble"))).toBe("bubble");
	});
});

describe("C05 the area follows the size", () => {
	it("C05 one scale for all series", () => {
		expect(circles(made([[1, 1, 100]], [[2, 2, 400], [3, 3, 100]]))).toEqual([[40], [80, 40]]);
	});

	it("C05 a new largest size makes the others smaller, a deleted one makes them larger", () => {
		const op = made(THREE);
		setCell(table(op), 3, 2, "400");
		expect(circles(op)).toEqual([[40, 20, 80]]);
		dropRow(table(op), 3);
		expect(circles(op)).toEqual([[80, 40]]);
	});

	it("C05 a size that is empty, 0 or below 0 has no bubble, and the number stays", () => {
		const op = made([[1, 1, 100], [2, 2, 25], [3, 3, 9], [4, 4, 25]]);
		setCell(table(op), 1, 2, "");
		setCell(table(op), 2, 2, "0");
		setCell(table(op), 3, 2, "-900");
		expect(circles(op)).toEqual([[null, null, null, 80]]);
		expect(values(op)).toEqual([[[1, 1, null], [2, 2, 0], [3, 3, -900], [4, 4, 25]]]);
		const t = table(op);
		expect([t.undrawn, [1, 2, 3, 4].map((r) => t.isOff?.(r - 1, 1))]).toEqual([3, [true, true, true, false]]);
		setCell(t, 2, 2, "25");
		expect(circles(op)).toEqual([[null, 80, null, 80]]);
	});

	it("C05 with circles written by hand no size keeps a point from being drawn, and nothing says so", () => {
		const t = table(plot([[1, 1, -5], [2, 2, 25]]));
		expect([t.follows, t.undrawn, t.isOff?.(0, 1)]).toEqual([false, 0, false]);
	});

	it("C05 emptying the only size and typing another keeps the kind and the scale", () => {
		const op = made([[1, 1, 100]]);
		setCell(table(op), 1, 2, "");
		expect([kindOf(op), circles(op)]).toEqual(["bubble", [[null]]]);
		setCell(table(op), 1, 2, "7");
		expect(circles(op)).toEqual([[80]]);
	});

	it.each<[string, Rec]>([
		["one size for all", { symbolSize: 30 }],
		["nothing said", {}],
		["a width and a height", { symbolSize: [10, 20] }],
	])("C05 circles written by hand stay as they are while numbers change: %s", (_what, more) => {
		const op = plot([[1, 1, 100], [2, 2, 25]]);
		Object.assign(series(op)[0] as Rec, more);
		expect(table(op).follows).toBe(false);
		setCell(table(op), 1, 2, "400");
		expect(series(op)[0]).toEqual({ type: "scatter", name: "A", ...more, data: [[1, 1, 400], [2, 2, 25]] });
	});

	it("C05 diameters rounded to whole pixels follow their numbers", () => {
		const op = plot([{ value: [1, 1, 100], symbolSize: 50 }, { value: [2, 2, 30], symbolSize: 27 }]);
		expect(table(op).follows).toBe(true);
	});

	it("C05 sizes from a visual map are left to it", () => {
		const op: Rec = { ...plot([[1, 1, 100]]), visualMap: { dimension: 2, inRange: { symbolSize: [10, 70] } } };
		setCell(table(op), 1, 2, "9");
		expect(series(op)[0]?.data).toEqual([[1, 1, 9]]);
	});
});

describe("C05 the data table", () => {
	it("C05 X, Y and size for each series, with the names above the Y columns", () => {
		const op = made(THREE, [[7, 8, 9]]);
		const t = table(op);
		expect(all(t)).toEqual([["", "A", "", "", "B", ""], ["1", "10", "100", "7", "8", "9"], ["2", "20", "25", "", "", ""], ["3", "30", "4", "", "", ""]]);
		expect([0, 1, 2, 3, 4, 5].map((c) => isFixed(t, 0, c))).toEqual([true, false, true, true, false, true]);
		expect([t.kind, setCell(t, 0, 2, "x")]).toEqual(["bubble", "same"]);
	});

	it("C05 a range from a spreadsheet makes the rows and the series it needs", () => {
		const op = to(plot([[1, 2]]), "bubble");
		const grid = [["X", "甲", "大小", "X", "乙", "大小"], ["0.7", "2.7", "10", "5", "1.5", "40"], ["1.8", "3.2", "2.5", "6", "-1", ""]];
		expect(pasteGrid(table(op), 0, 0, grid, name)).toEqual({ changed: true, bad: 0, cut: 0 });
		expect(series(op).map((s) => s.name)).toEqual(["甲", "乙"]);
		expect(values(op)).toEqual([[[0.7, 2.7, 10], [1.8, 3.2, 2.5]], [[5, 1.5, 40], [6, -1, null]]]);
		expect(circles(op)).toEqual([[40, 20], [80, null]]);
	});

	it("C05 rows and series come and go whole", () => {
		const op = made(THREE, [[7, 8, 100]]);
		addRow(table(op), 1);
		expect(values(op)).toEqual([[[1, 10, 100], [null, null, null], [2, 20, 25], [3, 30, 4]], [[7, 8, 100], [null, null, null]]]);
		addCol(table(op), 2, name);
		expect(series(op).map((s) => s.name)).toEqual(["A", "Series 3", "B"]);
		expect(kindOf(op)).toBe("bubble");
		setCell(table(op), 1, 3, "4");
		setCell(table(op), 1, 4, "5");
		setCell(table(op), 1, 5, "25");
		expect([values(op)[1], circles(op)[1]]).toEqual([[[4, 5, 25]], [40]]);
		dropCol(table(op), 5);
		expect(series(op).map((s) => s.name)).toEqual(["A", "B"]);
		expect([dropCol(table(op), 1), dropCol(table(op), 2)]).toEqual([true, false]);
		expect(series(op).map((s) => s.name)).toEqual(["B"]);
	});

	it("C05 what a point says besides its numbers stays", () => {
		const op = made(THREE);
		((series(op)[0]?.data as Rec[])[1] as Rec).itemStyle = { color: "#FF0000" };
		setCell(table(op), 2, 1, "99");
		expect((series(op)[0]?.data as Rec[])[1]).toEqual({ value: [2, 99, 25], symbolSize: 40, itemStyle: { color: "#FF0000" } });
	});
});

describe("C05 the visual page", () => {
	const form = (op: Rec): ChartForm => buildChartForm(op, { nat: false, stack: "Total", item, bubble: () => 80 });
	const fields = (op: Rec, title: string): Field[] => form(op).sections.filter((s) => fillText(s.title) === title).flatMap((s) => s.rows.flat()).filter((i): i is Field => i.type !== "hint" && i.type !== "rowname");
	const field = (op: Rec, title: string, label: string): Extract<Field, { type: "number" }> => {
		const f = fields(op, title).find((x) => fillText(x.name) === label);
		if (f?.type !== "number") throw new Error(`no number ${label}`);
		return f;
	};
	const hints = (op: Rec): string[] => form(op).sections.flatMap((s) => s.rows.flat()).flatMap((i) => (i.type === "hint" ? [fillText(i.text)] : []));

	it("C05 the size of the bubbles is the diameter of the largest one", () => {
		const op = made(THREE);
		const size = field(op, "圖種", "泡泡大小");
		expect([size.shown, size.unit]).toEqual(["80", "px"]);
		size.write(op, 40);
		expect(circles(op)).toEqual([[40, 20, 8]]);
		field(op, "圖種", "泡泡大小").write(op, undefined);
		expect(circles(op)).toEqual([[80, 40, 16]]);
	});

	it("C05 with circles written by hand it says so, and setting it makes them follow", () => {
		const op = plot([[1, 1, 100], [2, 2, 25]]);
		expect([field(op, "圖種", "泡泡大小").shown, hints(op).some((t) => t.includes("手寫"))]).toEqual(["", true]);
		field(op, "圖種", "泡泡大小").write(op, 60);
		expect(circles(op)).toEqual([[60, 30]]);
		expect(hints(op).some((t) => t.includes("手寫"))).toBe(false);
	});

	it("C05 it says how many bubbles are not drawn", () => {
		const op = made(THREE);
		setCell(table(op), 1, 2, "-5");
		expect(hints(op).filter((t) => t.includes("沒有畫"))).toEqual(["（有 1 顆沒有畫出來：大小要大於 0）"]);
	});

	it("C05 each series has its colour, how solid it is and a border, and no shapes or lines", () => {
		const op = made(THREE);
		expect(fields(op, "系列外觀").map((f) => fillText(f.name))).toEqual(["系列顏色", "不透明度", "邊框"]);
		const solid = field(op, "系列外觀", "不透明度");
		expect(solid.shown).toBe("80");
		solid.write(op, 50);
		expect((series(op)[0]?.itemStyle as Rec).opacity).toBe(0.5);
	});
});
