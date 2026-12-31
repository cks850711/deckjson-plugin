/* X27: PowerPoint cuts off the part of a circle that is outside the plot area. A bubble chart made in the window gets
 * axes that go on far enough; an axis with ends somebody has set does not, and a circle that is cut off then is on the
 * list of what a native chart does not keep. */
import { describe, expect, it } from "vitest";
import { fitBubbleRoom } from "../../src/core/export/chart-bubble-room";
import { canvasPlot } from "../../src/core/export/chart-steps";
import { exportLabelsFor } from "../../src/core/export/labels";
import { nativeMap } from "../../src/core/export/native-chart";
import { setLargest } from "../../src/core/model/chart-bubble";
import { setChartKind, type ChartKind } from "../../src/core/model/chart-edit";
import { cloneJson as clone, type Rec } from "../../src/core/model/util";

const SIZE = { w: 560, h: 320 };
const num: Rec = { type: "value" };
const scatter = (data: unknown[], x: Rec = {}, y: Rec = {}): Rec => ({ xAxis: { ...num, ...x }, yAxis: { ...num, ...y }, series: [{ type: "scatter", name: "A", data }] });
const axis = (op: Rec, key: "xAxis" | "yAxis"): Rec => op[key] as Rec;
/** What the window does when a kind is picked. */
function pick(op: Rec, kind: ChartKind, px = 70): Rec {
	setChartKind(op, kind, (n) => String(n), () => px);
	fitBubbleRoom(op, SIZE);
	return op;
}
const lost = (op: Rec): string[] => {
	const m = nativeMap(op, exportLabelsFor("en"), SIZE);
	return m.ok ? m.drop : [m.reason];
};
/** How far the circles reach out of the plot area at the left, right, bottom and top, worked out from the ends of the axes. */
function out(op: Rec): number[] {
	const plot = canvasPlot(op, SIZE);
	const ends = (["x", "y"] as const).map((k) => ({ ...(plot?.[k] ?? { min: NaN, max: NaN }), length: (plot?.area[k === "x" ? "w" : "h"] ?? 0) * SIZE[k === "x" ? "w" : "h"], i: k === "x" ? 0 : 1 }));
	const dots = (op.series as Rec[]).flatMap((s) => s.data as { value: number[]; symbolSize: number }[]).filter((d) => d.symbolSize > 0);
	return ends.flatMap(({ min, max, length, i }) => {
		const at = dots.map((d) => ({ px: (((d.value[i] ?? 0) - min) / (max - min)) * length, r: d.symbolSize / 2 }));
		return [Math.max(...at.map((p) => p.r - p.px)), Math.max(...at.map((p) => p.px + p.r - length))];
	});
}
const fits = (op: Rec): boolean => out(op).every((n) => n <= 0.5);

describe("X27 a new bubble chart has room for whole circles", () => {
	it.each<[string, unknown[]]>([
		["ends that are round numbers", [[1, 10], [2, 20], [3, 30]]],
		["points at 0", [[0, 0], [10, 10]]],
		["negative numbers", [[-5, -50], [-1, 20]]],
		["numbers far from 0", [[1001, 5000], [1009, 5300]]],
		["one point", [[4, 4]]],
		["small numbers", [[0.001, 0.02], [0.004, 0.05]]],
	])("X27 %s", (_what, data) => {
		const op = pick(scatter(data), "bubble");
		expect(out(op).map((n) => n <= 0.5)).toEqual([true, true, true, true]);
		expect(lost(op)).toEqual([]);
	});

	it("X27 no more than is needed: an end with enough room stays", () => {
		const op = pick(scatter([[30, 30], [58, 58]]), "bubble", 20);
		expect([axis(op, "xAxis").boundaryGap, axis(op, "yAxis").boundaryGap]).toEqual([undefined, ["0%", "10%"]]);
		expect(canvasPlot(op, SIZE)?.x).toMatchObject({ min: 0, max: 60 });
	});

	it("X27 it follows the size of the bubbles and the numbers, up and down", () => {
		const op = pick(scatter([[1, 10], [2, 20], [3, 30]]), "bubble");
		const before = clone(op);
		setLargest(op.series as Rec[], 120);
		expect(fits(op)).toBe(false);
		fitBubbleRoom(op, SIZE);
		expect([fits(op), lost(op)]).toEqual([true, []]);
		setLargest(op.series as Rec[], 70);
		fitBubbleRoom(op, SIZE);
		expect(op).toEqual(before);
	});

	it("X27 it goes with the kind: bars and points come back as they were", () => {
		for (const start of [scatter([[1, 10], [3, 30]]), { xAxis: { type: "category", data: ["a", "b"] }, yAxis: { ...num }, series: [{ type: "bar", name: "A", data: [1, 2] }] }]) {
			const op = pick(clone(start), "bubble");
			expect(axis(op, "yAxis").boundaryGap).toBeDefined();
			expect(pick(op, start.series === undefined ? "bar" : ((start.series as Rec[])[0]?.type as ChartKind))).toEqual(start);
		}
	});

	it("X27 circles larger than the plot area get no room, as nothing would help", () => {
		const op = pick(scatter([[1, 10], [3, 30]]), "bubble", 400);
		expect([axis(op, "xAxis").boundaryGap, axis(op, "yAxis").boundaryGap]).toEqual([undefined, undefined]);
		expect(lost(op)).toContain("bubbleCut");
	});
});

describe("X27 axes that belong to somebody", () => {
	it.each<[string, Rec]>([["both ends", { min: 0, max: 3 }], ["one end", { max: 3 }], ["a boundaryGap", { boundaryGap: ["0%", "0%"] }]])("X27 with %s set stay as they are, and the cut is on the list", (_what, own) => {
		const op = pick(scatter([[1, 10], [3, 30]], own), "bubble");
		expect(axis(op, "xAxis")).toEqual({ ...num, ...own });
		expect(axis(op, "yAxis").boundaryGap).toBeDefined();
		expect(lost(op)).toEqual(["bubbleCut"]);
	});

	it("X27 ends set later take the room away; without them it is back", () => {
		const op = pick(scatter([[1, 10], [3, 30]]), "bubble");
		const before = clone(op);
		axis(op, "xAxis").max = 3;
		fitBubbleRoom(op, SIZE);
		expect([axis(op, "xAxis").boundaryGap, lost(op)]).toEqual([undefined, ["bubbleCut"]]);
		Reflect.deleteProperty(axis(op, "xAxis"), "max");
		fitBubbleRoom(op, SIZE);
		expect(op).toEqual(before);
	});

	it("X27 a boundaryGap changed by hand stays", () => {
		const op = pick(scatter([[1, 10], [3, 30]]), "bubble");
		axis(op, "xAxis").boundaryGap = ["50%", "50%"];
		fitBubbleRoom(op, SIZE);
		expect(axis(op, "xAxis").boundaryGap).toEqual(["50%", "50%"]);
		expect(axis(pick(op, "scatter"), "xAxis")).toEqual({ ...num, boundaryGap: ["50%", "50%"] });
	});

	it("X27 a bubble chart that was not made in the window is left alone", () => {
		const op = scatter([{ value: [1, 10, 100], symbolSize: 60 }, { value: [3, 30, 25], symbolSize: 30 }]);
		const before = clone(op);
		fitBubbleRoom(op, SIZE);
		expect(op).toEqual(before);
		expect(lost(op)).toEqual(["bubbleCut"]);
	});

	it("X27 a circle whose middle is outside is on neither side, so it is not cut off", () => {
		const op = scatter([{ value: [5, 5, 100], symbolSize: 30 }, { value: [20, 5, 100], symbolSize: 30 }], { min: 0, max: 10 }, { min: 0, max: 10 });
		expect(lost(op)).toEqual([]);
	});
});
