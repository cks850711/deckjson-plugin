/* C04: what the chart window asks before a chart changes its kind, and that the chart can be drawn afterwards whatever
 * axes and data it had. */
import { init } from "echarts";
import { describe, expect, it } from "vitest";
import { CHART_KINDS, chartKind, chartShape, setChartKind, type ChartKind } from "../../src/core/model/chart-edit";
import { fillText } from "../../src/core/model/chart-form";
import { askBeforeKind } from "../../src/core/model/chart-kind-losses";
import { newChart } from "../../src/core/model/insert";
import { cloneJson as clone, type Rec } from "../../src/core/model/util";
import { chartSafeOption } from "../../src/core/render/chart";

const V = { type: "value" };
const KINDS = CHART_KINDS.map(([k]) => k);
const kindOf = (op: Rec): ChartKind | null => chartKind(op, chartShape(op));
const go = (op: Rec, ...kinds: ChartKind[]): Rec => {
	for (const k of kinds) setChartKind(op, k, String, () => 60);
	return op;
};
const asked = (op: Rec, to: ChartKind): string | null => {
	const q = askBeforeKind(op, to);
	return q === null ? null : fillText(q);
};
const lines = (op: Rec, to: ChartKind): string[] => (asked(op, to) ?? "").split("\n").filter((l) => l.startsWith("・")).map((l) => l.slice(1));
const data = (op: Rec): unknown[] => (op.series as Rec[]).map((s) => s.data);
const cat = (...series: Rec[]): Rec => ({ xAxis: { type: "category", data: ["a", "b", "c"] }, yAxis: { ...V }, series });
const dots = (points: unknown[], more: Rec = {}): Rec => ({ xAxis: { ...V }, yAxis: { ...V }, series: [{ type: "scatter", name: "S", data: points }], ...more });
function error(op: Rec): string {
	const c = init(null, null, { renderer: "svg", ssr: true, width: 480, height: 320 });
	try {
		c.setOption(chartSafeOption(clone({ animation: false, ...op })) as never);
		c.renderToSVGString();
		return "";
	} catch (e) {
		return String(e);
	} finally {
		c.dispose();
	}
}

const twoY = (): Rec => ({ ...cat({ type: "bar", name: "A", data: [1, 2, 3] }, { type: "line", name: "B", yAxisIndex: 1, data: [3, 4, 5] }), yAxis: [{ ...V, name: "Sales" }, { ...V, name: "Rate", max: 100 }] });
/** The first series, the only one a pie keeps, is the one on the second axis. */
const firstOnSecond = (): Rec => ({ ...twoY(), series: (twoY().series as Rec[]).reverse() });
const lying = (): Rec => ({ yAxis: { type: "category", data: ["a", "b"] }, xAxis: [{ ...V }, { ...V, inverse: true }], series: [{ type: "bar", data: [1, 2] }, { type: "bar", xAxisIndex: 1, data: [3, 4] }] });
const twoX = (): Rec => ({ xAxis: [{ ...V, id: "one" }, { ...V, id: "two", name: "second" }], yAxis: [{ ...V }, { ...V }], series: [{ type: "scatter", data: [[1, 2]] }, { type: "scatter", xAxisId: "two", yAxisIndex: 1, data: [[3, 4]] }] });
const four = (): Rec => {
	const at = [0, 1, 2, 3];
	return { grid: at.map((i) => ({ left: i * 100, width: 80 })), xAxis: at.map((i) => ({ ...V, gridIndex: i })), yAxis: at.map((i) => ({ ...V, gridIndex: i })), series: at.map((i) => ({ type: "scatter", xAxisIndex: i, yAxisIndex: i, data: [[1, i], [2, 3]] })) };
};

describe("C04 no question when nothing gets lost", () => {
	it("C04 a chart made in the window goes to every kind and on from there without one", () => {
		for (const a of KINDS) for (const b of KINDS) for (const c of KINDS) {
			const op = (newChart("c", (s) => s) as unknown as { option: Rec }).option;
			for (const k of [a, b, c]) {
				expect(asked(op, k), [a, b, c].join(" ")).toBeNull();
				go(op, k);
			}
		}
	});

	it("C04 bubbles and points into each other, and an axis that starts at 0, which it does by itself", () => {
		const op = dots([[1, 10, 100], [2, 20, 200]]);
		expect([kindOf(op), asked(op, "scatter")]).toEqual(["bubble", null]);
		expect(asked(go(op, "scatter"), "bubble")).toBeNull();
		expect(asked({ ...cat({ type: "bar", data: [1] }), yAxis: { ...V, min: 0 } }, "radar")).toBeNull();
	});

	it("C04 the kind it has, bars that lie down, and a kind there is none of", () => {
		expect(KINDS.map((k) => asked(twoY(), k) === null)).toEqual(KINDS.map((k) => ["bar", "barH", "line", "area", "scatter", "bubble"].includes(k)));
		expect(askBeforeKind(twoY(), "heatmap")).toBeNull();
	});
});

describe("C04 what the question says", () => {
	it("C04 columns after the X and the Y, and a third number that can stay", () => {
		const op = dots([[1, 10, 100, "Taiwan"], [2, 20, 200, "Japan"]]);
		expect(asked(op, "bar")).toBe("換成直條圖後，這些會不見：\n・每個點第 4 欄起的資料，例如「Taiwan」\n要繼續嗎？");
		expect(data(go(clone(op), "bubble"))).toMatchObject([[{ value: [1, 10, 100] }, { value: [2, 20, 200] }]]);
		expect(data(go(clone(op), "line", "bubble"))).toMatchObject([[{ value: [1, 10, 100] }, { value: [2, 20, 200] }]]);
		expect(lines(dots([[1, 10, "Taiwan"], [2, 20, 5]]), "radar")).toEqual(["每個點第 3 欄起的資料，例如「Taiwan」"]);
		expect(data(go(dots([[1, 10, "x"], { name: "p", value: [2, 20, "y"] }]), "bubble", "scatter"))).toEqual([[[1, 10], { name: "p", value: [2, 20] }]]);
		expect(lines(dots([[1, 2, "x".repeat(200)]]), "bar")).toEqual([`每個點第 3 欄起的資料，例如「${"x".repeat(30)}…」`]);
	});

	it("C04 a dataset, also when only one series takes its numbers from it", () => {
		const op: Rec = { dataset: { source: [[1, 2]] }, xAxis: { ...V }, yAxis: { ...V }, series: [{ type: "scatter" }, { type: "scatter", data: [[1, 2]] }] };
		expect(lines(op, "bubble")).toEqual(["放在 dataset 裡的資料點（帶不過去，要重新輸入）"]);
		expect(asked(dots([[1, 2]], { dataset: { source: [[1, 2]] } }), "bubble")).toBeNull();
	});

	it("C04 axes and what was set for them", () => {
		expect(lines(twoY(), "radar")).toEqual(["多出來的 1 條座標軸（各系列改用同一條）", "座標軸的名稱：Sales / Rate", "座標軸的最小值、最大值"]);
		expect(lines(lying(), "radar")).toEqual(["多出來的 1 條座標軸（各系列改用同一條）", "座標軸的反轉"]);
		expect(lines(twoX(), "bar")).toEqual(["多出來的 1 條座標軸（各系列改用同一條）", "座標軸的名稱：second"]);
		expect(lines(four(), "bar")).toEqual(["多出來的 6 條座標軸（各系列改用同一條）"]);
		expect(lines(dots([[1, 2]], { xAxis: { type: "log", name: "stays", inverse: true, interval: 2 }, yAxis: { type: "log", max: 5 } }), "line")).toEqual(["座標軸的對數刻度", "座標軸的刻度間隔"]);
		for (const x of [{ min: 5 }, { max: 0 }, { scale: true }]) expect(lines(dots([[1, 2]], { xAxis: { ...V, ...x } }), "bar")).toEqual(["座標軸的最小值、最大值"]);
		expect(lines({ ...cat({ type: "bar", data: [1] }), xAxis: { type: "category", data: ["a"], name: "stays", max: 1 } }, "scatter")).toEqual(["座標軸的最小值、最大值"]);
	});

	it("C04 a pie: the series it has no room for stand in the same question, alone in the old words", () => {
		expect(asked(twoY(), "pie")).toBe("換成圓餅圖後，這些會不見：\n・其餘 1 個系列（圓餅圖只能畫一個，保留第一個系列「A」）\n・多出來的 1 條座標軸（各系列改用同一條）\n・座標軸的名稱：Sales / Rate\n・座標軸的最小值、最大值\n要繼續嗎？");
		expect(asked(cat({ type: "bar", data: [1] }, { type: "bar", data: [2] }), "doughnut")).toBe("圓餅圖只能畫一個系列。轉換後只保留第一個系列「數列 1」，其餘 1 個會被移除。要繼續嗎？");
	});

	it("C04 points that share a category, or have none", () => {
		const op = cat({ type: "line", data: [["a", 1], ["a", 2], ["z", 3], [2, 4], [9, 5]] });
		expect(lines(op, "radar")).toEqual(["3 個點（同一個類別有不只一個點，或類別不在軸上）"]);
		expect(data(go(op, "scatter", "line"))).toEqual([[1, null, 4]]);
	});
});

describe("C04 the chart can be drawn after every change, and back", () => {
	it.each<[string, () => Rec]>([["two Y axes", twoY], ["two Y axes, the first series on the second", firstOnSecond], ["bars lying down on two axes", lying], ["two X axes, one named by its id", twoX], ["four plot areas", four]])("C04 %s", (_what, make) => {
		expect(error(make())).toBe("");
		for (const a of KINDS) for (const b of KINDS) {
			expect(error(go(make(), a)), a).toBe("");
			expect(error(go(make(), a, b)), `${a} ${b}`).toBe("");
		}
	});

	it("C04 a series keeps its own value axis as long as there are two", () => {
		const refs = (op: Rec): unknown[] => (op.series as Rec[]).map((s) => [s.xAxisIndex, s.yAxisIndex]);
		expect(refs(go(twoY(), "barH"))).toEqual([[undefined, undefined], [1, undefined]]);
		expect(refs(go(twoY(), "barH", "bar"))).toEqual([[undefined, undefined], [undefined, 1]]);
		expect(refs(go(lying(), "scatter"))).toEqual([[undefined, undefined], [undefined, 1]]);
		const op = go(four(), "bar");
		expect([op.grid, op.xAxis, op.yAxis]).toEqual([undefined, { type: "category", data: ["1", "2"] }, V]);
	});
});

describe("C04 pairs of a category and a number", () => {
	const line = (): Rec => cat({ type: "line", data: [["c", 30], { value: ["a", 10], itemStyle: { color: "#FF0000" } }] });
	const lies = (): Rec => ({ yAxis: { type: "category", data: ["a", "b", "c"] }, xAxis: { ...V }, series: [{ type: "bar", data: [[30, "c"], [10, 0]] }] });

	it("C04 every kind has the numbers where they belong", () => {
		const red = { value: 10, itemStyle: { color: "#FF0000" } };
		expect(data(go(line(), "radar", "line"))).toEqual([[red, null, 30]]);
		expect(data(go(line(), "scatter", "line"))).toEqual([[red, null, 30]]);
		expect(data(go(lies(), "bubble", "barH"))).toEqual([[10, null, 30]]);
		for (const op of [line(), lies()]) expect(data(go(op, "pie"))).toEqual([[{ name: "a", value: 10 }, { name: "b", value: 0 }, { name: "c", value: 30 }]]);
	});

	it("C04 bars that lie down have them the other way round", () => {
		expect(data(go(line(), "barH"))).toEqual([[[30, "c"], { value: [10, "a"], itemStyle: { color: "#FF0000" } }]]);
		expect(data(go(lies(), "bar", "barH"))).toEqual(data(lies()));
	});
});
