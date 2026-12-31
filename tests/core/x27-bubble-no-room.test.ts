/* X27: when the axes of a bubble chart made in the window get no room: nothing would help, or the circles do not follow
 * the numbers any more. Then they are as they would be without all this. */
import { expect, it } from "vitest";
import { fitBubbleRoom } from "../../src/core/export/chart-bubble-room";
import { setChartKind } from "../../src/core/model/chart-edit";
import type { Rec } from "../../src/core/model/util";

const SIZE = { w: 560, h: 320 };
const bubbles = (data: unknown[], px = 70): Rec => {
	const op: Rec = { xAxis: { type: "value" }, yAxis: { type: "value" }, series: [{ type: "scatter", data }] };
	setChartKind(op, "bubble", String, () => px);
	fitBubbleRoom(op, SIZE);
	return op;
};
const gaps = (op: Rec): unknown[] => [op.xAxis, op.yAxis].map((ax) => (ax as Rec).boundaryGap);

it("X27 numbers so close together and so far from 0 that no step is enough: the axis gets none", () => {
	// Circles this large get no room up and down in any case
	const wide = (data: unknown[]): unknown => gaps(bubbles(data, 300))[0];
	expect(wide([[1, 10], [3, 30]])).toEqual([expect.any(String), expect.any(String)]);
	expect(wide([[999_999, 10], [1_000_000, 30]])).toBeUndefined();
});

it("X27 circles that get sizes by hand lose the room, and have it again when they follow the numbers", () => {
	const op = bubbles([[1, 10], [3, 30]]);
	const before = gaps(op);
	expect(before).not.toContain(undefined);
	const [point] = (op.series as Rec[])[0]?.data as Rec[];
	if (!point) throw new Error("no point");
	point.symbolSize = 20;
	fitBubbleRoom(op, SIZE);
	expect(gaps(op)).toEqual([undefined, undefined]);
	point.symbolSize = 70;
	fitBubbleRoom(op, SIZE);
	expect(gaps(op)).toEqual(before);
});
