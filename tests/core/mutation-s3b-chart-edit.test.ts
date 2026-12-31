/* Tests added after the stage 3b mutation run: the rules the chart window edits an option by (C02). */
import { describe, expect, it } from "vitest";
import { CHART_KINDS, chartKind, chartShape, cvNum, cvSet, setChartKind } from "../../src/core/model/chart-edit";
import type { Rec } from "../../src/core/model/util";

const item = (n: number): string => `項目 ${String(n)}`;
const kindOf = (op: Rec): string | null => chartKind(op, chartShape(op));
const first = (op: Rec): Rec => (op.series as Rec[])[0] as Rec;

describe("the kinds the panel offers", () => {
	it("S3b-mut C02 the nine kinds are offered in this order with their names", () => {
		expect(CHART_KINDS).toEqual([
			["bar", "直條圖"],
			["barH", "橫條圖"],
			["line", "折線圖"],
			["area", "區域圖"],
			["pie", "圓餅圖"],
			["doughnut", "環圈圖"],
			["radar", "雷達圖"],
			["scatter", "散布圖"],
			["bubble", "泡泡圖"],
		]);
	});
});

describe("setting one cell", () => {
	it("S3b-mut C02 an undefined value takes the key away, it does not leave it holding undefined", () => {
		const op: Rec = { a: { b: 1, c: 2 } };
		cvSet(op, "a.b", undefined);
		expect(Object.keys(op.a as Rec)).toEqual(["c"]);
		const top: Rec = { x: 1 };
		cvSet(top, "x", undefined);
		expect("x" in top).toBe(false);
	});

	it("S3b-mut C02 only a key that is all digits makes a list: more than one digit does, a digit with a letter does not", () => {
		const long: Rec = {};
		cvSet(long, "s.12.v", 1);
		expect(Array.isArray(long.s)).toBe(true);
		expect((long.s as unknown[]).length).toBe(13);
		const trailing: Rec = {};
		cvSet(trailing, "s.a1.v", 1);
		expect(Array.isArray(trailing.s)).toBe(false);
		const leading: Rec = {};
		cvSet(leading, "s.1a.v", 1);
		expect(Array.isArray(leading.s)).toBe(false);
		expect(leading.s).toEqual({ "1a": { v: 1 } });
	});

	it("S3b-mut C02 a path of one key writes straight into the option", () => {
		const op: Rec = {};
		cvSet(op, "animation", false);
		expect(op).toEqual({ animation: false });
	});
});

describe("which options the panel covers", () => {
	it("S3b-mut C02 an axis counts as a category axis only when it says so and holds a list", () => {
		const sh = (xAxis: unknown, yAxis: unknown): string => chartShape({ xAxis, yAxis, series: [{ type: "bar", data: [1] }] }).kind;
		expect(sh({ type: "category", data: ["a"] }, { type: "value" })).toBe("cat");
		expect(sh({ type: "value" }, { type: "category", data: ["a"] })).toBe("cat");
		expect(sh({ type: "category" }, { type: "value" })).toBe("none");
		expect(sh({ type: "value", data: ["a"] }, { type: "value" })).toBe("none");
		expect(sh("category", 5)).toBe("none");
		expect(sh(undefined, undefined)).toBe("none");
		expect(sh(null, { type: "category", data: ["a"] })).toBe("cat");
	});

	it("S3b-mut C02 with no category axis the reason says where it looked", () => {
		const s = chartShape({ xAxis: { type: "value" }, yAxis: { type: "value" }, series: [{ type: "line", data: [1] }] });
		expect(s.kind === "none" && s.reason).toBe("找不到類別軸（xAxis.data 或 yAxis.data）");
	});

	it("S3b-mut C02 a series that is not an object is not counted, and the others decide", () => {
		const op: Rec = { xAxis: { type: "category", data: ["a"] }, yAxis: { type: "value" }, series: [null, 5, "x", { type: "bar", data: [1] }] };
		const s = chartShape(op);
		expect(s.kind).toBe("cat");
		if (s.kind === "cat") expect(s.ss).toHaveLength(1);
		expect(chartShape({ series: [null, 5] }).kind).toBe("none");
	});

	it("S3b-mut C02 one pie among other series is not a single pie: it is refused as several series", () => {
		const s = chartShape({ series: [{ type: "pie", data: [] }, { type: "bar", data: [1] }] });
		expect(s.kind === "none" && s.reason).toBe("多個圓餅 series 疊圖，請用 JSON 編輯");
		expect(chartShape({ series: [{ type: "bar", data: [] }, { type: "pie", data: [] }, { type: "line", data: [] }] }).kind).toBe("none");
	});

	it("S3b-mut C02 a chart with several uncovered types names all of them, in order, between slashes", () => {
		const s = chartShape({ series: [{ type: "scatter", data: [] }, { type: "radar", data: [] }, { type: "bar", data: [] }] });
		expect(s.kind === "none" && s.reason).toEqual(["{0} 的資料結構面板未涵蓋，請用 JSON 編輯", "scatter / radar / bar"]);
	});

	it("S3b-mut C02 a series that is a single object, not a list, is read too", () => {
		const s = chartShape({ xAxis: { type: "category", data: ["a"] }, yAxis: { type: "value" }, series: { type: "bar", data: [1] } });
		expect(s.kind).toBe("cat");
	});
});

describe("reading the kind", () => {
	it("S3b-mut C02 a pie is a doughnut only when its inner radius is above zero", () => {
		const withRadius = (radius: unknown): Rec => ({ series: [{ type: "pie", radius, data: [] }] });
		expect(kindOf(withRadius(["30%", "60%"]))).toBe("doughnut");
		expect(kindOf(withRadius(["0%", "60%"]))).toBe("pie");
		expect(kindOf(withRadius([0, 80]))).toBe("pie");
		expect(kindOf(withRadius("60%"))).toBe("pie");
		expect(kindOf(withRadius(undefined))).toBe("pie");
	});

	it("S3b-mut C02 lines are an area when any of the series has an area style", () => {
		const op: Rec = { xAxis: { type: "category", data: ["a"] }, yAxis: { type: "value" }, series: [{ type: "line", data: [1] }, { type: "line", data: [2], areaStyle: {} }] };
		expect(kindOf(op)).toBe("area");
		const none: Rec = { xAxis: { type: "category", data: ["a"] }, yAxis: { type: "value" }, series: [{ type: "line", data: [1] }, { type: "line", data: [2] }] };
		expect(kindOf(none)).toBe("line");
	});

	it("S3b-mut C02 a chart the panel does not cover has no kind, and a bar chart is not taken for a pie", () => {
		expect(kindOf({})).toBeNull();
		expect(kindOf({ series: [{ type: "scatter", data: [] }] })).toBeNull();
		expect(kindOf({ xAxis: { type: "category", data: ["a"] }, yAxis: { type: "value" }, series: [{ type: "bar", radius: ["10%", "20%"], data: [1] }] })).toBe("bar");
	});
});

describe("numbers out of data", () => {
	it("S3b-mut C02 a number is read from a plain value, a pair, an object or a text, and 0 when there is none", () => {
		expect(cvNum(5)).toBe(5);
		expect(cvNum("7.5")).toBe(7.5);
		expect(cvNum([1, 9])).toBe(9);
		expect(cvNum({ value: 4 })).toBe(4);
		expect(cvNum({ name: "x" })).toBe(0);
		expect(cvNum(null)).toBe(0);
		expect(cvNum("abc")).toBe(0);
	});
});

describe("turning a chart into another kind", () => {
	const cat = (data: unknown[], values: unknown[] = [1, 2, 3, 4, 5]): Rec => ({ xAxis: { type: "category", data }, yAxis: { type: "value" }, series: [{ type: "bar", data: values }] });

	it("S3b-mut C02 a label that is an object takes its value, a list or a number its own text, and a missing one is empty", () => {
		const op = cat([{ value: "Q1" }, { value: 7 }, { name: "no value" }, { value: null }, ["x", "y"]]);
		setChartKind(op, "pie", item);
		const names = (first(op).data as Rec[]).map((d) => d.name);
		expect(names).toEqual(["Q1", "7", "[object Object]", "[object Object]", "x,y"]);
		const plain = cat(["a", 2, null, undefined], [1, 2, 3, 4]);
		setChartKind(plain, "pie", item);
		expect((first(plain).data as Rec[]).map((d) => d.name)).toEqual(["a", "2", "", ""]);
	});

	it("S3b-mut C02 a chart with a series that has fewer numbers than labels gets 0 for the rest", () => {
		const op = cat(["a", "b", "c"], [4]);
		setChartKind(op, "pie", item);
		expect(first(op).data).toEqual([{ name: "a", value: 4 }, { name: "b", value: 0 }, { name: "c", value: 0 }]);
		const noData: Rec = { xAxis: { type: "category", data: ["a"] }, yAxis: { type: "value" }, series: [{ type: "bar" }] };
		setChartKind(noData, "pie", item);
		expect(first(noData).data).toEqual([{ name: "a", value: 0 }]);
	});

	it("S3b-mut C02 every pie-only and bar-only key is dropped when a chart becomes a pie", () => {
		const op = cat(["a"], [1]);
		Object.assign(first(op), { stack: "s", areaStyle: {}, smooth: true, barWidth: 9, lineStyle: { width: 2 }, symbol: "none", label: { show: true } });
		setChartKind(op, "pie", item);
		expect(Object.keys(first(op)).sort()).toEqual(["data", "label", "type"]);
	});

	it("S3b-mut C02 a pie that becomes a doughnut or a pie keeps its slices", () => {
		const op: Rec = { series: [{ type: "pie", data: [{ name: "A", value: 3 }, { name: "B", value: 5 }] }] };
		setChartKind(op, "doughnut", item);
		expect(first(op).data).toEqual([{ name: "A", value: 3 }, { name: "B", value: 5 }]);
		setChartKind(op, "pie", item);
		expect(first(op).data).toEqual([{ name: "A", value: 3 }, { name: "B", value: 5 }]);
		expect(first(op).type).toBe("pie");
	});

	it("S3b-mut C02 a doughnut keeps the radius it has, a pie with no inner radius gets the default one", () => {
		const own: Rec = { series: [{ type: "pie", radius: ["30%", "60%"], data: [] }] };
		setChartKind(own, "doughnut", item);
		expect(first(own).radius).toEqual(["30%", "60%"]);
		for (const radius of [["0%", "60%"], "60%", [0, 50], undefined]) {
			const op: Rec = { series: [{ type: "pie", radius, data: [] }] };
			setChartKind(op, "doughnut", item);
			expect(first(op).radius).toEqual(["45%", "70%"]);
		}
	});

	it("S3b-mut C02 a pie turned into a bar chart names its slices: the name it has, else the given one, and a missing datum is a slice too", () => {
		const op: Rec = { series: [{ type: "pie", data: [null, 5, { name: "A", value: 1 }, { value: 2 }, { name: "", value: 3 }, { name: 0, value: 4 }] }] };
		setChartKind(op, "bar", item);
		expect((op.xAxis as Rec).data).toEqual(["項目 1", "項目 2", "A", "項目 4", "項目 5", "項目 6"]);
		expect(first(op).data).toEqual([0, 5, 1, 2, 3, 4]);
		const empty: Rec = { series: [{ type: "pie" }] };
		setChartKind(empty, "bar", item);
		expect((empty.xAxis as Rec).data).toEqual([]);
		expect(first(empty).data).toEqual([]);
	});

	it("S3b-mut C02 a pie turned into a bar chart drops the pie-only keys", () => {
		const op: Rec = { series: [{ type: "pie", radius: ["45%", "70%"], roseType: "area", center: ["50%", "50%"], startAngle: 30, data: [{ name: "A", value: 1 }] }] };
		setChartKind(op, "bar", item);
		expect(Object.keys(first(op)).sort()).toEqual(["data", "type"]);
	});

	it("S3b-mut C02 changing to area keeps an area style that is already written", () => {
		const op: Rec = { xAxis: { type: "category", data: ["a"] }, yAxis: { type: "value" }, series: [{ type: "line", data: [1], areaStyle: { opacity: 0.3 } }, { type: "bar", data: [2] }] };
		setChartKind(op, "area", item);
		const [a, b] = op.series as Rec[];
		expect(a?.areaStyle).toEqual({ opacity: 0.3 });
		expect(b?.areaStyle).toEqual({});
		expect(b?.type).toBe("line");
	});

	it("S3b-mut C02 a bar chart that is already horizontal is not swapped again, and the other way round", () => {
		const horizontal: Rec = { xAxis: { type: "value", name: "v" }, yAxis: { type: "category", data: ["a"], name: "c" }, series: [{ type: "bar", data: [1] }] };
		setChartKind(horizontal, "barH", item);
		expect(horizontal.yAxis).toEqual({ type: "category", data: ["a"], name: "c" });
		expect(horizontal.xAxis).toEqual({ type: "value", name: "v" });
		setChartKind(horizontal, "bar", item);
		expect(horizontal.xAxis).toEqual({ type: "category", data: ["a"], name: "c" });
		expect(horizontal.yAxis).toEqual({ type: "value", name: "v" });
	});
});
