/* C04: a chart that was written by hand or by an AI and changes its kind loses nothing in silence: either it is all
 * there after the way back, or the window asks before (`ask` of the kind list). The tests came with the review of the
 * new kinds; only the names are different. */
import { init } from "echarts";
import { describe, expect, it } from "vitest";
import { chartKind, chartShape, setChartKind, type ChartKind } from "../../src/core/model/chart-edit";
import { buildChartForm, type Field } from "../../src/core/model/chart-form";
import { chartSafeOption } from "../../src/core/render/chart";
import { cloneJson as clone, text, type Rec } from "../../src/core/model/util";

const V = { type: "value" };
const xy = (data: unknown[]): Rec => ({ xAxis: { ...V }, yAxis: { ...V }, series: [{ type: "scatter", name: "S", data }] });
const kindOf = (op: Rec): ChartKind | null => chartKind(op, chartShape(op));
const go = (op: Rec, ...kinds: ChartKind[]): Rec => {
	for (const k of kinds) setChartKind(op, k, String, () => 60);
	return op;
};
const asks = (op: Rec, to: ChartKind): boolean => {
	const field = buildChartForm(op, { nat: false, stack: "T", item: String }).sections[0]?.rows.flat().find((f) => "ask" in f && f.ask) as (Field & { ask?: (o: Rec, v: string) => unknown }) | undefined;
	return !!field?.ask?.(op, to);
};
/** All numbers and texts in the data. */
function said(v: unknown): string[] {
	if (Array.isArray(v)) return v.flatMap(said);
	if (v && typeof v === "object") return Object.values(v).flatMap(said);
	return v === null || v === undefined ? [] : [text(v)];
}
const dataOf = (op: Rec): string[] => (op.series as Rec[]).flatMap((s) => said(s.data));
function draw(op: Rec): { error: string; marks: number } {
	const c = init(null, null, { renderer: "svg", ssr: true, width: 480, height: 320 });
	try {
		c.setOption(chartSafeOption(clone({ animation: false, ...op })) as never);
		const list = (c as unknown as { getModel(): { getSeries(): { getData(): { count(): number } }[] } }).getModel().getSeries();
		return { error: "", marks: list.reduce((n, s) => n + s.getData().count(), 0) };
	} catch (e) {
		return { error: String(e), marks: 0 };
	} finally {
		c.dispose();
	}
}

describe("C04 points with two numbers and bubbles with three lose nothing", () => {
	it.each<ChartKind>(["bar", "line", "radar", "bubble"])("C04 to %s and back", (k) => {
		for (const op of [xy([[1, 10], [2, 20]]), xy([[1, 10, 100], [2, 20, 200]])]) {
			const from = kindOf(op) as ChartKind;
			expect(dataOf(go(clone(op), k, from))).toEqual(expect.arrayContaining(dataOf(op)));
		}
	});
});

describe("C04 points with more than an X and a Y", () => {
	it.each<[string, unknown[]]>([
		["C04 population and country", [[28604, 77, 17096869, "Australia"], [31163, 77.4, 27662440, "Canada"]]],
		["C04 a text in the third place", [[1, 10, "Taiwan"], [2, 20, "Japan"]]],
		["C04 four numbers", [[1, 10, 100, 7], [2, 20, 200, 8]]],
	])("%s", (_what, data) => {
		const op = xy(data);
		expect(kindOf(op)).toBe("scatter");
		for (const k of ["bar", "line", "radar", "bubble"] as const) {
			if (asks(op, k)) continue;
			expect(dataOf(go(clone(op), k, "scatter")), k).toEqual(expect.arrayContaining(dataOf(op)));
		}
	});

	it("C04 points in a dataset", () => {
		const op: Rec = { dataset: { source: [["x", "y"], [1, 2], [3, 4]] }, xAxis: { ...V }, yAxis: { ...V }, series: [{ type: "scatter" }] };
		expect([kindOf(op), draw(op).marks]).toEqual(["scatter", 2]);
		for (const k of ["bar", "bubble"] as const) if (!asks(op, k)) expect(draw(go(clone(op), k, "scatter")).marks, k).toBe(2);
	});
});

describe("C04 a chart with two X or two Y axes can still be drawn", () => {
	const twoY: Rec = { xAxis: { type: "category", data: ["a", "b"] }, yAxis: [{ ...V, name: "Sales" }, { ...V, name: "Rate" }], series: [{ type: "bar", name: "A", data: [1, 2] }, { type: "line", name: "B", yAxisIndex: 1, data: [3, 4] }] };
	const twoX: Rec = { xAxis: [{ ...V }, { ...V, name: "second" }], yAxis: { ...V }, series: [{ type: "scatter", data: [[1, 2]] }, { type: "scatter", xAxisIndex: 1, data: [[3, 4]] }] };

	it("C04 bars and a line on a Y axis each: to radar and back", () => {
		expect(draw(twoY).error).toBe("");
		expect(draw(go(clone(twoY), "bar")).error).toBe("");
		if (!asks(twoY, "radar")) expect(draw(go(clone(twoY), "radar", "bar")).error).toBe("");
	});
	it("C04 points on two X axes: to bars and back", () => {
		expect(draw(twoX).error).toBe("");
		if (asks(twoX, "bar")) return;
		expect(draw(go(clone(twoX), "bar")).error).toBe("");
		expect(draw(go(clone(twoX), "bar", "scatter")).error).toBe("");
	});
});

describe("C04 data written as pairs of a category and a number", () => {
	const line: Rec = { xAxis: { type: "category", data: ["Mon", "Tue", "Wed"] }, yAxis: { ...V }, series: [{ type: "line", name: "A", data: [["Mon", 150], ["Wed", 230]] }] };
	it("C04 the number of Wed stays with Wed", () => {
		const radar = go(clone(line), "radar");
		expect(((radar.series as Rec[])[0]?.data as Rec[])[0]?.value).toEqual([150, null, 230]);
	});
	it("C04 a number and its category, as horizontal bars have them", () => {
		const barH: Rec = { yAxis: { type: "category", data: ["a", "b"] }, xAxis: { ...V }, series: [{ type: "bar", data: [[50, "a"], [70, "b"]] }] };
		for (const k of ["radar", "scatter"] as const) expect(said((go(clone(barH), k).series as Rec[]).map((s) => s.data)), k).toEqual(expect.arrayContaining(["50", "70"]));
	});
});
