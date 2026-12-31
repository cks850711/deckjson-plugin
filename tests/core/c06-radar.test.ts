/* C06: radar charts in the chart window: turning a chart into one and back, the ends of its items, and the settings of
 * each shape. */
import { describe, expect, it } from "vitest";
import { nativeChartOk } from "../../src/core/model/chart";
import { CHART_KINDS, chartKind, chartShape, setChartKind, type ChartKind } from "../../src/core/model/chart-edit";
import { buildChartForm, fillText, type ChartForm, type Field } from "../../src/core/model/chart-form";
import { niceScale } from "../../src/core/model/chart-radar";
import { tableFor, type ChartTable } from "../../src/core/model/chart-table";
import { addCol, addRow, cellText, dropCol, dropRow, setCell } from "../../src/core/model/chart-table-edit";
import { cloneJson as clone, type Rec } from "../../src/core/model/util";

const item = (n: number): string => `Item ${String(n)}`;
const name = (n: number): string => `Series ${String(n)}`;
const kindOf = (op: Rec): string | null => chartKind(op, chartShape(op));
const to = (op: Rec, ...kinds: ChartKind[]): Rec => {
	for (const k of kinds) setChartKind(op, k, item, () => 80);
	return op;
};
const series = (op: Rec): Rec[] => op.series as Rec[];
const shapes = (op: Rec): Rec[] => series(op)[0]?.data as Rec[];
const marks = (op: Rec): Rec[] => (op.radar as Rec).indicator as Rec[];
const maxes = (op: Rec): unknown[] => marks(op).map((m) => m.max);
const cat = (names: unknown[], ...lists: unknown[][]): Rec => ({ xAxis: { type: "category", data: names }, yAxis: { type: "value" }, series: lists.map((d, i) => ({ type: "bar", name: "AB"[i], data: d })) });
const ABC = ["a", "b", "c"];
/** A radar chart as someone would write it. */
const written = (max: number[] = [10, 10, 10], more: Rec = {}): Rec => ({
	radar: { indicator: ABC.map((name, i) => ({ name, max: max[i] })) },
	series: [{ type: "radar", data: [{ name: "A", value: [1, 2, 3] }, { name: "B", value: [4, 5, 6] }], ...more }],
});

function table(op: Rec): ChartTable {
	const found = tableFor(op, false);
	if ("reason" in found) throw new Error(fillText(found.reason));
	return found.table;
}
const cells = (t: ChartTable): string[][] => Array.from({ length: t.rows + 1 }, (_r, r) => Array.from({ length: t.cols + 1 }, (_c, c) => cellText(t, r, c)));

const form = (op: Rec, nat = false): ChartForm => buildChartForm(op, { nat, stack: "Total", item });
const section = (op: Rec, title: string, nat = false): Field[] => {
	const found = form(op, nat).sections.find((s) => fillText(s.title) === title);
	if (!found) throw new Error(`no section ${title}`);
	return found.rows.flat().filter((x): x is Field => "write" in x);
};
interface Loose {
	readonly value?: unknown;
	readonly shown?: string;
	readonly placeholder?: unknown;
	readonly ask?: (o: Rec, v: string) => unknown;
	readonly write: (o: Rec, v: unknown) => void;
}
const field = (op: Rec, title: string, label: string, n = 0): Loose => {
	const found = section(op, title).filter((f) => fillText(f.name) === label)[n] as Loose | undefined;
	if (!found) throw new Error(`no field ${label}`);
	return found;
};
/** Sets a field as the window does. */
const put = (op: Rec, title: string, label: string, value: unknown, n = 0): Rec => {
	field(op, title, label, n).write(op, value);
	return op;
};

describe("C06 which charts are radar charts", () => {
	it("C06 the kind is offered, and one written by hand is known", () => {
		expect(CHART_KINDS).toContainEqual(["radar", "雷達圖"]);
		expect(kindOf(written())).toBe("radar");
		expect(kindOf({ ...written(), series: [{ type: "radar", data: [[1, 2, 3]] }] })).toBe("radar");
	});

	it("C06 two radars, or a radar without items, are left to the JSON page", () => {
		const two = written();
		two.series = [...series(two), ...series(written())];
		expect(kindOf(two)).toBeNull();
		expect(kindOf({ series: [{ type: "radar", data: [[1]] }] })).toBeNull();
	});
});

describe("C06 changing the kind keeps the data", () => {
	it("C06 categories become the items, series the shapes, and all items share one round end", () => {
		const op = to(cat(ABC, [12, 27, 3], [5, null, 33]), "radar");
		expect(kindOf(op)).toBe("radar");
		expect([op.xAxis, op.yAxis]).toEqual([undefined, undefined]);
		expect(marks(op)).toEqual(ABC.map((name) => ({ name, max: 40 })));
		expect(shapes(op)).toEqual([{ name: "A", value: [12, 27, 3] }, { name: "B", value: [5, null, 33] }]);
		expect(nativeChartOk(op)).toBe(true);
	});

	it.each<ChartKind>(["bar", "barH", "line", "area"])("C06 from %s and back", (kind) => {
		const op = to(cat(ABC, [12, 27, 3], [5, null, 33]), kind);
		const before = clone(op);
		to(op, "radar", kind);
		expect(kindOf(op)).toBe(kind);
		expect(series(op).map((s) => [s.name, s.data])).toEqual(series(before).map((s) => [s.name, s.data]));
		expect(op.radar).toBeUndefined();
		const axis = kind === "barH" ? "yAxis" : "xAxis";
		expect((op[axis] as Rec).data).toEqual(ABC);
	});

	it("C06 an area chart becomes a filled one", () => {
		const op = to(cat(ABC, [1, 2, 3]), "area", "radar");
		expect(shapes(op)[0]?.areaStyle).toBeDefined();
		expect(shapes(to(cat(ABC, [1, 2, 3]), "line", "radar"))[0]?.areaStyle).toBeUndefined();
	});

	it("C06 a pie becomes one shape, and a radar chart the pie of its first shape", () => {
		const pie: Rec = { series: [{ type: "pie", name: "P", data: [{ name: "x", value: 3 }, { name: "y", value: 4 }, { name: "z", value: 5 }] }] };
		const op = to(pie, "radar");
		expect([marks(op).map((m) => m.name), shapes(op).map((x) => x.value)]).toEqual([["x", "y", "z"], [[3, 4, 5]]]);
		const back = to(written(), "pie");
		expect(series(back).map((s) => s.data)).toMatchObject([[{ name: "a", value: 1 }, { name: "b", value: 2 }, { name: "c", value: 3 }]]);
	});

	it("C06 it asks before a pie drops shapes, but not when there is only one", () => {
		const ask = field(written(), "圖種", "");
		expect(ask.ask?.(written(), "pie")).toBeTruthy();
		const one = written();
		shapes(one).pop();
		expect(ask.ask?.(one, "pie")).toBeNull();
		expect(ask.ask?.(written(), "line")).toBeNull();
	});

	it("C06 a scatter chart: the X values become the names of the items, as in PowerPoint", () => {
		const xy: Rec = { xAxis: { type: "value" }, yAxis: { type: "value" }, series: [{ type: "scatter", name: "S", data: [[1, 10], [2, 20], [3, 30]] }] };
		const op = to(xy, "radar");
		expect([marks(op).map((m) => m.name), shapes(op).map((x) => x.value)]).toEqual([["1", "2", "3"], [[10, 20, 30]]]);
	});

	it("C06 the sizes of bubbles come back", () => {
		const op: Rec = { xAxis: { type: "value" }, yAxis: { type: "value" }, series: [{ type: "scatter", name: "S", data: [[1, 10, 5], [2, 20, 7], [3, 30, 9]] }] };
		to(op, "radar", "bubble");
		expect((series(op)[0]?.data as Rec[]).map((d) => d.value)).toEqual([[1, 10, 5], [2, 20, 7], [3, 30, 9]]);
	});

	it("C06 a radar chart comes back as it was: ends, angle, shape and rings", () => {
		const op = written([10, 20, 30], { symbol: "diamond" });
		Object.assign(op.radar as Rec, { startAngle: 210, shape: "circle", splitNumber: 4, name: { color: "#112233" } });
		const before = clone(op);
		to(op, "bar", "radar");
		expect(op.radar).toEqual(before.radar);
		expect(shapes(op).map((x) => [x.name, x.value])).toEqual([["A", [1, 2, 3]], ["B", [4, 5, 6]]]);
		expect(series(op)[0]?.symbol).toBe("diamond");
	});

	it("C06 ends that no longer hold the numbers are not used again", () => {
		const op = to(written([10, 20, 30]), "bar");
		(series(op)[0]?.data as unknown[])[0] = 95;
		expect(maxes(to(op, "radar"))).toEqual([100, 100, 100]);
	});

	it("C06 to the same kind changes nothing", () => {
		const op = written([10, 20, 30]);
		expect(to(clone(op), "radar")).toEqual(op);
	});

	it("C06 a chart without data can be one too", () => {
		const op = to(cat([], []), "radar");
		expect([kindOf(op), marks(op).length]).toEqual(["radar", 1]);
	});

	it("C06 colors, labels and names of series go along", () => {
		const op = cat(ABC, [1, 2, 3]);
		Object.assign(series(op)[0] as Rec, { itemStyle: { color: "#112233" }, label: { show: true, fontSize: 9 } });
		to(op, "radar");
		expect([(shapes(op)[0]?.itemStyle as Rec).color, series(op)[0]?.label]).toEqual(["#112233", { show: true, fontSize: 9 }]);
		to(op, "bar");
		expect([(series(op)[0]?.itemStyle as Rec).color, series(op)[0]?.label]).toEqual(["#112233", { show: true, fontSize: 9 }]);
	});
});

describe("C06 a round end", () => {
	it.each([[[32, 12], 0, 40], [[7], 0, 10], [[10], 0, 10], [[101], 0, 125], [[0.4], 0, 0.4], [[0, 0], 0, 5], [[], 0, 5], [[1], 0, 1], [[1234], 0, 1250], [[-3, 8], -3, 12]])("C06 %j", (numbers, min, max) => {
		expect(niceScale(numbers)).toEqual({ min, max });
	});

	it("C06 it always holds the numbers, in five even steps, and has whole ends from 1 up", () => {
		for (const hi of [0.0003, 0.7, 1, 3, 9.99, 17, 49, 51, 99, 100, 333, 4001, 1e6 + 1]) {
			for (const lo of [0, -0.5, -hi]) {
				const { min, max } = niceScale([lo, hi]);
				expect([min <= lo, max >= hi]).toEqual([true, true]);
				expect((max - min) / (hi - Math.min(lo, 0))).toBeLessThan(5.1);
				if (hi >= 1) expect([Number.isInteger(min), Number.isInteger(max)]).toEqual([true, true]);
			}
		}
	});
});

describe("C06 the settings on the visual page", () => {
	it("C06 one end for all items", () => {
		const op = put(written([10, 20, 30]), "座標軸", "最大值", 50);
		expect(maxes(op)).toEqual([50, 50, 50]);
		// Emptied it follows the data
		expect(maxes(put(op, "座標軸", "最大值", undefined))).toEqual([6, 6, 6]);
		expect(marks(put(op, "座標軸", "最小值", -5)).map((m) => m.min)).toEqual([-5, -5, -5]);
	});

	it("C06 items with ends of their own: the shared field says so and is empty, each has a field", () => {
		const op = written([10, 20, 30]);
		expect([field(op, "座標軸", "最大值").shown, field(op, "座標軸", "最大值").placeholder]).toEqual(["", "各項不同"]);
		expect(field(written(), "座標軸", "最大值").shown).toBe("10");
		put(op, "座標軸", "", 77, 1);
		expect(maxes(op)).toEqual([10, 77, 30]);
	});

	it("C06 the shape and the shading of the rings", () => {
		const op = put(written(), "格線", "", "circle");
		expect((op.radar as Rec).shape).toBe("circle");
		put(op, "格線", "", "polygon");
		expect((op.radar as Rec).shape).toBeUndefined();
		expect(((put(op, "格線", "各圈底色", false).radar as Rec).splitArea as Rec).show).toBe(false);
	});

	it("C06 a fill of one shape and how solid it is", () => {
		const op = put(written(), "系列外觀", "填色", true, 1);
		expect(shapes(op).map((x) => x.areaStyle)).toEqual([undefined, { opacity: 0.3 }]);
		put(op, "系列外觀", "不透明度", 60);
		expect(shapes(op)[1]?.areaStyle).toEqual({ opacity: 0.6 });
		put(op, "系列外觀", "填色", false, 1);
		expect(shapes(op)[1]?.areaStyle).toBeUndefined();
	});

	it("C06 a fill set for all shapes: switched off for one, the others keep it", () => {
		const op = put(written([10, 10, 10], { areaStyle: { opacity: 0.5 } }), "系列外觀", "填色", false, 0);
		expect(series(op)[0]?.areaStyle).toBeUndefined();
		expect(shapes(op).map((x) => x.areaStyle)).toEqual([undefined, { opacity: 0.5 }]);
	});

	it("C06 the color takes the line and the fill along; width, dashes and points are those of one shape", () => {
		const op = written();
		Object.assign(shapes(op)[0] as Rec, { lineStyle: { color: "#000000" }, areaStyle: { color: "#000000" } });
		put(op, "系列外觀", "線與資料點的顏色", "112233");
		expect(shapes(op)[0]).toMatchObject({ itemStyle: { color: "#112233" }, lineStyle: { color: "#112233" }, areaStyle: { color: "#112233" } });
		put(put(op, "系列外觀", "線寬", 5, 1), "系列外觀", "端點", false, 1);
		expect(shapes(op)[1]).toMatchObject({ lineStyle: { width: 5 }, symbolSize: 0 });
		expect(shapes(op)[0]?.symbolSize).toBeUndefined();
	});

	it("C06 shapes written as bare lists can be styled", () => {
		const op: Rec = { ...written(), series: [{ type: "radar", data: [[1, 2, 3]] }] };
		put(op, "系列外觀", "填色", true);
		expect(shapes(op)).toEqual([{ value: [1, 2, 3], areaStyle: { opacity: 0.3 } }]);
	});

	it("C06 labels, also those only one shape has", () => {
		const op = put(written(), "資料標籤", "顯示", true);
		expect((series(op)[0]?.label as Rec).show).toBe(true);
		const own = written();
		(shapes(own)[1] as Rec).label = { show: true };
		expect(field(own, "資料標籤", "顯示").value).toBe(true);
		put(own, "資料標籤", "顯示", false);
		expect((shapes(own)[1]?.label as Rec | undefined)?.show).toBeFalsy();
	});

	it("C06 a new chart has no points; labels are seen all the same, and points can be switched on", () => {
		const op = to(cat(ABC, [1, 2, 3]), "radar");
		expect(field(op, "系列外觀", "端點").value).toBe(false);
		// The canvas has no labels at all for the symbol "none"
		expect([series(op)[0]?.symbol, series(op)[0]?.symbolSize]).toEqual([undefined, 0]);
		put(op, "系列外觀", "端點", true);
		expect([shapes(op)[0]?.symbolSize, field(op, "系列外觀", "端點").value]).toEqual([8, true]);
		const byHand = put(written([10, 10, 10], { symbol: "none" }), "資料標籤", "顯示", true);
		expect([series(byHand)[0]?.symbol, series(byHand)[0]?.symbolSize]).toEqual([undefined, 0]);
	});

	it("C06 a line chart keeps its points, or that it has none, over a visit to a radar chart", () => {
		for (const look of [{}, { symbol: "none" }, { symbol: "diamond", symbolSize: 12 }]) {
			const op = to(cat(ABC, [1, 2, 3]), "line");
			Object.assign(series(op)[0] as Rec, look);
			const [{ symbol, symbolSize }] = series(clone(op)) as [Rec];
			to(op, "radar", "line");
			expect([series(op)[0]?.symbol, series(op)[0]?.symbolSize]).toEqual([symbol, symbolSize]);
		}
	});

	it("C06 looking changes nothing", () => {
		const op = written([10, 20, 30], { areaStyle: {} });
		const before = clone(op);
		form(op);
		form(op, true);
		expect(op).toEqual(before);
	});
});

describe("C06 the data table", () => {
	it("C06 the items in the first column, a column for each shape", () => {
		expect(cells(table(written()))).toEqual([["", "A", "B"], ["a", "1", "4"], ["b", "2", "5"], ["c", "3", "6"]]);
	});

	it("C06 a new item takes the shared end, a new shape is empty, and both can go again", () => {
		const op = to(cat(ABC, [1, 2, 3]), "radar");
		addRow(table(op), 3);
		expect(marks(op)).toHaveLength(4);
		expect(new Set(maxes(op)).size).toBe(1);
		addCol(table(op), 1, name);
		expect(shapes(op)).toHaveLength(2);
		expect(nativeChartOk(op)).toBe(true);
		dropCol(table(op), 1);
		dropRow(table(op), 1);
		expect([marks(op).length, shapes(op).length]).toEqual([3, 1]);
	});

	it("C06 numbers beyond the ends are framed and counted", () => {
		const op = written();
		const t = table(op);
		expect(t.beyond).toBe(0);
		setCell(t, 2, 1, "12");
		const now = table(op);
		expect([now.beyond, now.isOff?.(1, 0), now.isOff?.(0, 0)]).toEqual([1, true, false]);
	});

	it("C06 what waits for the points of a bar chart follows the rows", () => {
		const op = cat(ABC, [1, { value: 2, itemStyle: { color: "#FF0000" } }, 3]);
		to(op, "radar");
		dropRow(table(op), 1);
		to(op, "bar");
		expect(series(op)[0]?.data).toEqual([{ value: 2, itemStyle: { color: "#FF0000" } }, 3]);
	});
});
