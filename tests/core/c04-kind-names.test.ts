/* C04: points with a name in a chart that gets categories. Either the chart window asks before the X (or a second name
 * at the same X) is gone, or it is there again on the way back. */
import { expect, it, describe } from "vitest";
import { chartKind, chartShape, setChartKind, type ChartKind } from "../../src/core/model/chart-edit";
import { askBeforeKind } from "../../src/core/model/chart-kind-losses";
import { fillText } from "../../src/core/model/chart-form";
import * as table from "../../src/core/model/chart-table";
import { setCell } from "../../src/core/model/chart-table-edit";
import { cloneJson as clone, type Rec } from "../../src/core/model/util";

const V = { type: "value" };
const xy = (...all: unknown[][]): Rec => ({ xAxis: { ...V }, yAxis: { ...V }, series: all.map((data) => ({ type: "scatter", data })) });
const points = (op: Rec): unknown[][] => (op.series as Rec[]).map((s) => (s.data as unknown[]).map((d) => (Array.isArray(d) ? d : (d as Rec | null)?.value)).filter((v) => Array.isArray(v) && v[1] !== null));
const names = (op: Rec): unknown[] => (op.series as Rec[]).flatMap((s) => (s.data as unknown[]).map((d) => (d as Rec | null)?.name)).filter(Boolean);

describe.each<[string, Rec]>([
	["散布圖", xy([{ name: "Australia", value: [28604, 77] }, { name: "Canada", value: [31163, 77.4] }])],
	["泡泡圖", xy([{ name: "Australia", value: [28604, 77, 170] }, { name: "Canada", value: [31163, 77.4, 276] }])],
])("C04 %s的點有名稱", (_w, op) => {
	it.each<ChartKind>(["bar", "barH", "line", "area", "radar", "pie", "doughnut"])("C04 換成 %s 再換回來", (k) => {
		if (askBeforeKind(op, k) !== null) return;
		const from = chartKind(op, chartShape(op)) as ChartKind;
		const now = clone(op);
		setChartKind(now, k, String, () => 60);
		setChartKind(now, from, String, () => 60);
		expect(points(now)).toEqual(points(op));
	});
});

it("C04 兩個系列在同一個 X 的點名稱不同：第二個名稱不能默默不見", () => {
	const op = xy([{ name: "Taiwan", value: [1, 10] }], [{ name: "Japan", value: [1, 20] }]);
	if (askBeforeKind(op, "bar") !== null) return;
	setChartKind(op, "bar", String, () => 60);
	expect(JSON.stringify(op)).toContain("Japan");
	setChartKind(op, "scatter", String, () => 60);
	expect(names(op)).toEqual(["Taiwan", "Japan"]);
});
it("C04 只用視窗：類別圖換成散布圖，在資料表改 X，再換成長條圖：改過的 X 不能默默不見", () => {
	const op: Rec = { xAxis: { type: "category", data: ["Mon", "Tue"] }, yAxis: { ...V }, series: [{ type: "bar", data: [10, 20] }] };
	setChartKind(op, "scatter", String, () => 60);
	const got = table.tableOf(op);
	if (!("table" in got)) throw new Error("no table");
	const t = got.table;
	expect([setCell(t, 1, 0, "5.5"), setCell(t, 2, 0, "7.25")]).toEqual(["ok", "ok"]);
	expect(points(op)).toEqual([[[5.5, 10], [7.25, 20]]]);
	if (askBeforeKind(op, "bar") !== null) return;
	setChartKind(op, "bar", String, () => 60);
	setChartKind(op, "scatter", String, () => 60);
	expect(points(op)).toEqual([[[5.5, 10], [7.25, 20]]]);
});
it("C04 對照組：點沒有名稱時 X 會回來", () => {
	const op = xy([[28604, 77], [31163, 77.4]]); const was = clone(op);
	setChartKind(op, "bar", String, () => 60); setChartKind(op, "scatter", String, () => 60);
	expect(points(op)).toEqual(points(was));
});

describe("C04 what the question says about points with a name", () => {
	const lines = (op: Rec, to: ChartKind): string[] => {
		const q = askBeforeKind(op, to);
		return q === null ? [] : fillText(q).split("\n").filter((l) => l.startsWith("・")).map((l) => l.slice(1));
	};
	const a = (name: string, x: unknown, y = 5): Rec => ({ name, value: [x, y] });
	const xs = (n: number): string => `${String(n)} 個點的 X 數值（改成只顯示點的名稱）`;
	const gone = (n: number): string => `${String(n)} 個點的名稱（同一個 X 只能留一個名稱）`;

	it("C04 how many lose their X and how many their name, each on its own line", () => {
		expect(lines(xy([a("Taiwan", 1), a("Korea", 7.5)], [a("Japan", 1)]), "bar")).toEqual([xs(1), gone(1)]);
		expect(lines(xy([a("Taiwan", 1)], [a("Taiwan", 1)]), "bar")).toEqual([]);
	});

	it("C04 a point without a name loses its X too when another series names the place", () => {
		expect(lines(xy([[40, 5]], [a("Japan", 40)]), "bar")).toEqual([xs(2)]);
	});

	it("C04 a pie speaks of the series it keeps only", () => {
		for (const to of ["pie", "doughnut"] as const) {
			expect(lines(xy([a("Taiwan", 40)]), to)).toEqual([xs(1)]);
			expect(lines(xy([a("Taiwan", 1)], [a("Japan", 1)]), to)).toEqual([]);
			expect(lines(xy([a("Taiwan", 40)], [a("Japan", 50)]), to)[1]).toBe(xs(1));
		}
	});

	it("C04 nothing when the name says the X, when there is no X, and from points to bubbles", () => {
		expect(lines(xy([a("40", 40), a("2,000", 2000)]), "bar")).toEqual([]);
		expect(lines(xy([a("Taiwan", null)]), "bar")).toEqual([]);
		expect(askBeforeKind(xy([a("Taiwan", 40)], [a("Japan", 40)]), "bubble")).toBeNull();
	});

	it("C04 names that the window gave come back without a question, with empty places too", () => {
		for (const k of ["scatter", "bubble"] as const) for (const to of ["bar", "barH", "line", "area", "radar", "pie", "doughnut"] as const) {
			const op: Rec = { xAxis: { type: "category", data: ["Mon", "2", "Wed"] }, yAxis: { ...V }, series: [{ type: "bar", data: [null, 20, 30] }, { type: "bar", data: [1, null] }] };
			setChartKind(op, k, String, () => 60);
			expect(lines(op, to).filter((l) => l.includes("個點")), `${k} ${to}`).toEqual([]);
		}
	});
});
