import { describe, expect, it } from "vitest";
import { groupScale, groupStart, resizeElement, scaleElements } from "../../src/core/model/resize";
import { snapEdgeX, snapEdgeY, type SnapGuides } from "../../src/core/model/snap";

const guides: SnapGuides = { stage: { w: 1280, h: 720 }, zones: [{ x: 0, y: 660, w: 1280, h: 60 }] };
const none: SnapGuides = { stage: { w: 1280, h: 720 }, zones: [] };

const rect = { id: "s1", type: "shape", shape: "rect", x: 560, y: 90, w: 200, h: 120, rot: 0 };
const size = { w: 200, h: 120 };

describe("edge snapping", () => {
	it("K08 an edge within the tolerance moves to the nearest centre line, border or zone edge", () => {
		expect(snapEdgeX(1275, none, 1)).toBe(1280);
		expect(snapEdgeX(643, none, 1)).toBe(640);
		expect(snapEdgeY(663, guides, 1)).toBe(660);
		expect(snapEdgeY(716, guides, 1)).toBe(720);
	});

	it("K08 an edge exactly at the tolerance stays, and the range grows as the view shrinks", () => {
		expect(snapEdgeX(1274, none, 1)).toBe(1274);
		expect(snapEdgeX(1269, none, 0.5)).toBe(1280);
		expect(snapEdgeX(1268, none, 0.5)).toBe(1268);
	});

	it("K08 the grid only catches an edge that no guide caught", () => {
		expect(snapEdgeX(97, none, 1, 20)).toBe(100);
		expect(snapEdgeX(3, none, 1, 20)).toBe(0);
		expect(snapEdgeX(637, none, 1, 20)).toBe(640);
	});
});

describe("resizing one element", () => {
	it("K08 a corner handle moves its corner and keeps the opposite one in place", () => {
		expect(resizeElement(rect, size, "se", 40, 30, none, 1)).toEqual({ x: 560, y: 90, w: 240, h: 150 });
		expect(resizeElement(rect, size, "nw", -20, -15, none, 1)).toEqual({ x: 540, y: 75, w: 220, h: 135 });
		expect(resizeElement(rect, size, "ne", 25, -10, none, 1)).toEqual({ x: 560, y: 80, w: 225, h: 130 });
		expect(resizeElement(rect, size, "sw", -10, 20, none, 1)).toEqual({ x: 550, y: 90, w: 210, h: 140 });
	});

	it("K08 an edge handle changes one dimension and ignores the other axis of the drag", () => {
		expect(resizeElement(rect, size, "e", 30, 9, none, 1)).toEqual({ x: 560, y: 90, w: 230, h: 120 });
		expect(resizeElement(rect, size, "w", -25, -7, none, 1)).toEqual({ x: 535, y: 90, w: 225, h: 120 });
		expect(resizeElement(rect, size, "n", 4, -12, none, 1)).toEqual({ x: 560, y: 78, w: 200, h: 132 });
		expect(resizeElement(rect, size, "s", -3, 18, none, 1)).toEqual({ x: 560, y: 90, w: 200, h: 138 });
	});

	it("K08 shrinking stops at 16 by 12 and the opposite corner stays", () => {
		expect(resizeElement(rect, size, "se", -300, -300, none, 1)).toEqual({ x: 560, y: 90, w: 16, h: 12 });
		expect(resizeElement(rect, size, "nw", 300, 300, none, 1)).toEqual({ x: 744, y: 198, w: 16, h: 12 });
	});

	it("K08 a moving edge snaps to guides, but only when the element is not rotated", () => {
		expect(resizeElement(rect, size, "e", 515, 0, none, 1).w).toBe(720);
		expect(resizeElement(rect, size, "e", 514, 0, none, 1).w).toBe(714);
		expect(resizeElement(rect, size, "s", 0, 453, guides, 1).h).toBe(570);
		const box = { id: "r", type: "shape", shape: "rect", x: 1000, y: 100, w: 200, h: 100, rot: 0 };
		expect(resizeElement(box, { w: 200, h: 100 }, "e", 79, 0, none, 1).w).toBe(280);
		expect(resizeElement({ ...box, rot: 10 }, { w: 200, h: 100 }, "e", 80, 0, none, 1).w).toBe(279);
	});

	it("K08 the font size stays unless font sync is on, then it follows the square root of the area ratio", () => {
		const text = { id: "t2", type: "text", x: 100, y: 200, w: 300, h: 60, paras: [{ runs: [{ text: "A", sizePt: 20 }, { text: "B" }] }] };
		const sz = { w: 300, h: 60 };
		expect(resizeElement(text, sz, "e", 50, 0, none, 1)).toEqual({ x: 100, y: 200, w: 350, h: 60 });
		expect(resizeElement(text, sz, "e", 50, 0, none, 1, { fontSync: true })).toEqual({
			x: 100, y: 200, w: 350, h: 60,
			paras: [{ runs: [{ text: "A", sizePt: 21.6 }, { text: "B" }] }],
		});
	});

	it("K08 font sync never takes a font below 4 pt", () => {
		const text = { id: "t", type: "text", x: 100, y: 200, w: 300, h: 60, paras: [{ runs: [{ text: "A", sizePt: 5 }] }] };
		const patch = resizeElement(text, { w: 300, h: 60 }, "se", -280, -48, none, 1, { fontSync: true });
		expect(patch.paras).toEqual([{ runs: [{ text: "A", sizePt: 4 }] }]);
	});

	it("K08 an image keeps its aspect ratio from the axis that moved more, and Alt frees it", () => {
		const img = { id: "i1", type: "image", x: 100, y: 100, w: 200, h: 100, rot: 0 };
		const sz = { w: 200, h: 100 };
		expect(resizeElement(img, sz, "se", 40, 10, none, 1)).toEqual({ x: 100, y: 100, w: 240, h: 120 });
		expect(resizeElement(img, sz, "se", 10, 40, none, 1)).toEqual({ x: 100, y: 100, w: 280, h: 140 });
		expect(resizeElement(img, sz, "se", 10, 40, none, 1, { free: true })).toEqual({ x: 100, y: 100, w: 210, h: 140 });
	});

	it("K08 the ratio lock applies to shapes but not to lines, and a locked drag does not snap", () => {
		const sz = { w: 200, h: 120 };
		expect(resizeElement(rect, sz, "se", 40, 10, none, 1, { ratioLock: true })).toEqual({ x: 560, y: 90, w: 240, h: 144 });
		const line = { id: "l", type: "shape", shape: "line", x: 100, y: 100, w: 200, h: 0 };
		expect(resizeElement(line, { w: 200, h: 0 }, "se", 40, 10, none, 1, { ratioLock: true })).toEqual({ x: 100, y: 100, w: 240, h: 10 });
		const img = { id: "i", type: "image", x: 1000, y: 100, w: 200, h: 100, rot: 0 };
		expect(resizeElement(img, { w: 200, h: 100 }, "se", 79, 0, none, 1).w).toBe(279);
	});

	it("K08 a line may shrink to zero height", () => {
		const line = { id: "l", type: "shape", shape: "line", x: 100, y: 100, w: 200, h: 20 };
		expect(resizeElement(line, { w: 200, h: 20 }, "s", 0, -50, none, 1).h).toBe(0);
	});

	it("K08 a rotated element keeps the screen position of the opposite corner when a corner is dragged", () => {
		const s2 = { id: "s2", type: "shape", shape: "rect", x: 860, y: 100, w: 220, h: 110, rot: 30 };
		const p = resizeElement(s2, { w: 220, h: 110 }, "se", 40, 40, none, 1);
		expect(p.w).toBe(275);
		expect(p.h).toBe(125);
		const a = (30 * Math.PI) / 180;
		const corner = (b: { x: number; y: number; w: number; h: number }) => {
			const lx = -b.w / 2;
			const ly = -b.h / 2;
			return { x: b.x + b.w / 2 + lx * Math.cos(a) - ly * Math.sin(a), y: b.y + b.h / 2 + lx * Math.sin(a) + ly * Math.cos(a) };
		};
		const before = corner(s2);
		const after = corner({ x: Number(p.x), y: Number(p.y), w: Number(p.w), h: Number(p.h) });
		expect(Math.abs(before.x - after.x)).toBeLessThan(1.5);
		expect(Math.abs(before.y - after.y)).toBeLessThan(1.5);
	});

	it("K08 an edge handle of a rotated element follows its angle and the opposite edge stays put", () => {
		const turned = { id: "r", type: "shape", shape: "rect", x: 100, y: 100, w: 200, h: 100, rot: 90 };
		const p = resizeElement(turned, { w: 200, h: 100 }, "e", 0, 30, none, 1);
		expect(p.w).toBe(230);
		expect(p.h).toBe(100);
		expect(p.x).toBe(85);
		expect(p.y).toBe(115);
	});

	it("K08 resizing a table scales its columns and rows from the drawn height, never below 16 by 12", () => {
		const table = { id: "tb1", type: "table", x: 100, y: 300, colW: [100, 100, 100], rowH: [30, 30, 30] };
		const sz = { w: 300, h: 100 };
		expect(resizeElement(table, sz, "se", 60, 30, none, 1)).toEqual({ x: 100, y: 300, colW: [120, 120, 120], rowH: [39, 39, 39] });
		expect(resizeElement(table, sz, "se", -290, -90, none, 1)).toEqual({ x: 100, y: 300, colW: [16, 16, 16], rowH: [12, 12, 12] });
	});

	it("K08 font sync scales a table's cell fonts and the fonts of the runs inside them", () => {
		const table = {
			id: "tb1", type: "table", x: 100, y: 300, colW: [100, 100, 100], rowH: [30, 30, 30],
			cells: [[{ text: "a", sizePt: 12, runs: [{ text: "a", sizePt: 10 }, { text: "b" }] }]],
		};
		const p = resizeElement(table, { w: 300, h: 100 }, "se", 60, 30, none, 1, { fontSync: true });
		expect(p.cells).toEqual([[{ text: "a", sizePt: 15, runs: [{ text: "a", sizePt: 12.5 }, { text: "b" }] }]]);
	});

	it("K08 a chart scales the free-drawing layer inside its option with the box", () => {
		const chart = { id: "c", type: "chart", x: 100, y: 100, w: 400, h: 200, option: { graphic: [{ type: "rect", x: 10, y: 20, width: 100, height: 50, r: 5, left: "center" }] } };
		const p = resizeElement(chart, { w: 400, h: 200 }, "e", 400, 0, none, 1);
		expect(p.w).toBe(800);
		expect(p.option).toEqual({ graphic: [{ type: "rect", x: 20, y: 20, width: 200, height: 50, r: 5, left: "center" }] });
		expect((chart.option.graphic[0] as { x: number }).x).toBe(10);
	});

	it("K08 resizing never changes the element it was given", () => {
		const text = { id: "t", type: "text", x: 100, y: 200, w: 300, h: 60, paras: [{ runs: [{ text: "A", sizePt: 20 }] }] };
		const copy = JSON.parse(JSON.stringify(text)) as unknown;
		resizeElement(text, { w: 300, h: 60 }, "se", 50, 50, none, 1, { fontSync: true });
		expect(text).toEqual(copy);
	});
});

describe("group handles", () => {
	const bb = { x: 100, y: 80, w: 300, h: 200 };

	it("K08 a group corner is dragged against the opposite corner", () => {
		expect(groupStart(bb, "se")).toEqual({ anchor: { x: 100, y: 80 }, ox: 400, oy: 280 });
		expect(groupStart(bb, "nw")).toEqual({ anchor: { x: 400, y: 280 }, ox: 100, oy: 80 });
		expect(groupStart(bb, "ne")).toEqual({ anchor: { x: 100, y: 280 }, ox: 400, oy: 80 });
		expect(groupStart(bb, "sw")).toEqual({ anchor: { x: 400, y: 80 }, ox: 100, oy: 280 });
	});

	it("K08 the scale follows the axis the pointer moved more", () => {
		const s = groupStart(bb, "se");
		expect(groupScale(s, 100, 50, none, 1)).toBeCloseTo(400 / 300, 10);
		expect(groupScale(s, 30, 60, none, 1)).toBeCloseTo(260 / 200, 10);
	});

	it("K08 the scale has a floor of 0.05 and the moved corner snaps to guides", () => {
		const s = groupStart(bb, "se");
		expect(groupScale(s, -300, 0, none, 1)).toBe(0.05);
		const right = groupStart({ x: 900, y: 80, w: 300, h: 200 }, "se");
		expect(groupScale(right, 77, 0, none, 1)).toBeCloseTo(380 / 300, 10);
	});

	const t1 = { id: "t1", type: "text", x: 100, y: 80, w: 300, h: 60, paras: [{ runs: [{ text: "A", sizePt: 20 }, { text: "B" }] }] };
	const s1 = { id: "s1", type: "shape", shape: "rect", x: 200, y: 200, w: 100, h: 50, linePt: 2 };
	const tb = {
		id: "tb", type: "table", x: 120, y: 300, colW: [100, 50], rowH: [30, 20],
		cells: [[{ text: "a", sizePt: 12, runs: [{ text: "a", sizePt: 10 }] }, { text: "b", sizePt: 12 }]],
	};
	const anchor = { x: 100, y: 80 };

	it("K08 scaling a group moves and sizes every member about the anchor and scales fonts and line widths", () => {
		const out = scaleElements([t1, s1, tb], anchor, 2, 2);
		expect(out.map((o) => o.id)).toEqual(["t1", "s1", "tb"]);
		expect(out[0]?.patch).toEqual({ x: 100, y: 80, w: 600, h: 120, paras: [{ runs: [{ text: "A", sizePt: 40 }, { text: "B" }] }] });
		expect(out[1]?.patch).toEqual({ x: 300, y: 320, w: 200, h: 100, linePt: 4 });
		expect(out[2]?.patch).toEqual({
			x: 140, y: 520, colW: [200, 100], rowH: [60, 40],
			cells: [[{ text: "a", sizePt: 24, runs: [{ text: "a", sizePt: 20 }] }, { text: "b", sizePt: 24 }]],
		});
	});

	it("K08 an unequal scale uses the square root of the product for fonts", () => {
		const out = scaleElements([t1], anchor, 2, 1);
		expect(out[0]?.patch).toEqual({ x: 100, y: 80, w: 600, h: 60, paras: [{ runs: [{ text: "A", sizePt: 28.3 }, { text: "B" }] }] });
	});

	it("K08 with font scaling off the fonts stay but line widths still scale", () => {
		const out = scaleElements([t1, s1], anchor, 2, 2, false);
		expect(out[0]?.patch.paras).toBeUndefined();
		expect(out[1]?.patch.linePt).toBe(4);
	});

	it("K08 a tiny scale keeps members at least 4 wide, 8 per table column and row, and fonts at 4 pt", () => {
		const out = scaleElements([s1, tb, t1], anchor, 0.05, 0.05);
		expect(out[0]?.patch).toMatchObject({ w: 5, h: 3 });
		expect(out[1]?.patch).toMatchObject({ colW: [8, 8], rowH: [8, 8] });
		const runs = (out[2]?.patch.paras as { runs: { sizePt?: number }[] }[])[0]?.runs;
		expect(runs?.[0]?.sizePt).toBe(4);
		const thin = scaleElements([{ id: "x", type: "shape", x: 100, y: 80, w: 50, h: 50 }], anchor, 0.05, 0.05);
		expect(thin[0]?.patch).toMatchObject({ w: 4, h: 3 });
	});

	it("K08 a chart in a group scales its free-drawing layer with its box", () => {
		const chart = { id: "c", type: "chart", x: 100, y: 80, w: 400, h: 200, option: { graphic: [{ x: 10, y: 20, width: 100, height: 50, r: 5 }] } };
		const out = scaleElements([chart], anchor, 2, 1);
		expect(out[0]?.patch.option).toEqual({ graphic: [{ x: 20, y: 20, width: 200, height: 50, r: 5 }] });
	});

	it("K08 scaling a group does not change the elements it was given", () => {
		const copy = JSON.parse(JSON.stringify([t1, tb])) as unknown;
		scaleElements([t1, tb], anchor, 2, 2);
		expect([t1, tb]).toEqual(copy);
	});
});
