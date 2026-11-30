/* Tests added after the stage 3 mutation run: boundary cases of resizing and of scaling an
 * element's content that the first tests left unchecked. */
import { describe, expect, it } from "vitest";
import { groupScale, resizeElement, scaleElements, type ResizableElement } from "../../src/core/model/resize";
import { scaleCells, scaleChartOption, scaleParas } from "../../src/core/model/scale-content";
import type { SnapGuides } from "../../src/core/model/snap";

const none: SnapGuides = { stage: { w: 1280, h: 720 }, zones: [] };
const rect: ResizableElement = { id: "s1", type: "shape", shape: "rect", x: 100, y: 100, w: 200, h: 200, rot: 0 };
const sz = { w: 200, h: 200 };

describe("resizing: which edge snaps", () => {
	/* The element spans x 100..300 and y 100..300; the slide border is at 0 and 1280/720. A drag
	   that lands the moving edge near a guide snaps; the opposite edge never does. */
	it("K08 the east handle snaps its own edge only", () => {
		expect(resizeElement(rect, sz, "e", 977, 0, none, 1)).toMatchObject({ x: 100, w: 1180 });
		// the west edge would land at 3 (next to the border) but it is not the edge being dragged
		expect(resizeElement(rect, sz, "e", -97, 0, none, 1)).toMatchObject({ x: 100, w: 103 });
	});
	it("K08 the west handle snaps its own edge only", () => {
		expect(resizeElement(rect, sz, "w", -97, 0, none, 1)).toMatchObject({ x: 0, w: 300 });
		// the east edge would land at 1275 but it is not the edge being dragged
		const wide: ResizableElement = { ...rect, w: 1000 };
		expect(resizeElement(wide, { w: 1000, h: 200 }, "w", 177, 0, none, 1)).toMatchObject({ x: 277, w: 823 });
	});
	it("K08 the south handle snaps its own edge only", () => {
		expect(resizeElement(rect, sz, "s", 0, 417, none, 1)).toMatchObject({ y: 100, h: 620 });
		expect(resizeElement(rect, sz, "s", 0, -97, none, 1)).toMatchObject({ y: 100, h: 103 });
	});
	it("K08 the north handle snaps its own edge only", () => {
		expect(resizeElement(rect, sz, "n", 0, -97, none, 1)).toMatchObject({ y: 0, h: 300 });
		const tall: ResizableElement = { ...rect, h: 500 };
		expect(resizeElement(tall, { w: 200, h: 500 }, "n", 0, 117, none, 1)).toMatchObject({ y: 217, h: 383 });
	});
});

describe("resizing: boxes with no size", () => {
	it("K08 a locked image with no width resizes freely instead of dividing by zero", () => {
		const img: ResizableElement = { id: "i", type: "image", x: 10, y: 10, w: 0, h: 100, rot: 0 };
		expect(resizeElement(img, { w: 0, h: 100 }, "se", 50, 10, none, 1)).toMatchObject({ w: 50, h: 110 });
	});
	it("K08 a locked image with no height resizes freely instead of dividing by zero", () => {
		const img: ResizableElement = { id: "i", type: "image", x: 10, y: 10, w: 100, h: 0, rot: 0 };
		expect(resizeElement(img, { w: 100, h: 0 }, "se", 10, 50, none, 1)).toMatchObject({ w: 110, h: 50 });
	});
	it("K08 a locked drag with equal horizontal and vertical movement follows the width", () => {
		const img: ResizableElement = { id: "i", type: "image", x: 10, y: 10, w: 200, h: 100, rot: 0 };
		expect(resizeElement(img, { w: 200, h: 100 }, "se", 20, 20, none, 1)).toMatchObject({ w: 220, h: 110 });
	});
	it("K08 fonts keep their size when the box had no width or no height to compare against", () => {
		const t: ResizableElement = { id: "t", type: "text", x: 0, y: 0, w: 0, h: 50, rot: 0, paras: [{ runs: [{ text: "a", sizePt: 20 }] }] };
		expect(resizeElement(t, { w: 0, h: 50 }, "se", 100, 100, none, 1, { fontSync: true }).paras).toEqual([{ runs: [{ text: "a", sizePt: 20 }] }]);
		expect(resizeElement(t, { w: 50, h: 0 }, "se", 100, 100, none, 1, { fontSync: true }).paras).toEqual([{ runs: [{ text: "a", sizePt: 20 }] }]);
	});
	it("K08 a table with no width or no height keeps its column widths or row heights", () => {
		const tb: ResizableElement = { id: "t", type: "table", x: 0, y: 0, w: 0, h: 0, rot: 0, colW: [30, 40], rowH: [20, 25] };
		expect(resizeElement(tb, { w: 0, h: 0 }, "se", 100, 100, none, 1)).toMatchObject({ colW: [30, 40], rowH: [20, 25] });
	});
	it("K08 a table without column or row lists gets empty lists, not garbage", () => {
		const tb: ResizableElement = { id: "t", type: "table", x: 0, y: 0, rot: 0 };
		expect(resizeElement(tb, { w: 100, h: 100 }, "se", 10, 10, none, 1)).toMatchObject({ colW: [], rowH: [] });
	});
});

describe("resizing: what the patch carries", () => {
	it("K08 a patch never carries a negative zero", () => {
		const e: ResizableElement = { id: "s", type: "shape", shape: "rect", x: -0.3, y: -0.3, w: 200, h: 100, rot: 0 };
		const p = resizeElement(e, { w: 200, h: 100 }, "se", 0, 0, none, 1);
		expect(Object.is(p.x, 0)).toBe(true);
		expect(Object.is(p.y, 0)).toBe(true);
	});
	it("K08 cells, option and size fields appear only when the element has something to scale", () => {
		const tb: ResizableElement = { id: "t", type: "table", x: 0, y: 0, rot: 0, colW: [50], rowH: [20] };
		const withFont = resizeElement(tb, { w: 50, h: 20 }, "se", 10, 10, none, 1, { fontSync: true });
		expect("cells" in withFont).toBe(false);
		const cells = [[{ sizePt: 10, runs: [{ text: "a", sizePt: 10 }] }]];
		const noFont = resizeElement({ ...tb, cells }, { w: 50, h: 20 }, "se", 10, 10, none, 1, { fontSync: false });
		expect("cells" in noFont).toBe(false);
		expect("option" in resizeElement(rect, sz, "se", 10, 10, none, 1)).toBe(false);
	});
	it("K08 a chart's drawing layer follows the box", () => {
		const chart: ResizableElement = { id: "c", type: "chart", x: 0, y: 0, w: 200, h: 100, rot: 0, option: { graphic: [{ left: 10, top: 20 }] } };
		const p = resizeElement(chart, { w: 200, h: 100 }, "se", 200, 100, none, 1);
		expect(p.option).toEqual({ graphic: [{ left: 20, top: 40 }] });
	});
});

describe("scaling a group", () => {
	it("K08 when the pointer moves equally on both axes the horizontal one decides", () => {
		const start = { anchor: { x: 0, y: 0 }, ox: 200, oy: 100 };
		expect(groupScale(start, 20, 20, none, 1)).toBeCloseTo(1.1);
	});
	it("K08 a member's cells, options and line widths are scaled only when they exist and fonts are asked for", () => {
		const cells = [[{ sizePt: 10, runs: [{ text: "a", sizePt: 10 }] }]];
		const tb: ResizableElement = { id: "t", type: "table", x: 10, y: 10, colW: [50], rowH: [20], cells };
		const off = scaleElements([tb], { x: 0, y: 0 }, 2, 2, false)[0]?.patch ?? {};
		expect("cells" in off).toBe(false);
		const bare = scaleElements([{ id: "t", type: "table", x: 10, y: 10, colW: [50], rowH: [20] }], { x: 0, y: 0 }, 2, 2, true)[0]?.patch ?? {};
		expect("cells" in bare).toBe(false);
		const shape = scaleElements([rect], { x: 0, y: 0 }, 2, 2, true)[0]?.patch ?? {};
		expect("option" in shape).toBe(false);
		expect("linePt" in shape).toBe(false);
		const nul = scaleElements([{ ...rect, linePt: null }], { x: 0, y: 0 }, 2, 2, true)[0]?.patch ?? {};
		expect("linePt" in nul).toBe(false);
		expect(scaleElements([{ ...rect, linePt: 2 }], { x: 0, y: 0 }, 2, 2, true)[0]?.patch.linePt).toBe(4);
	});
	it("K08 a member with only one of width and height is moved but not resized", () => {
		const oneSide = scaleElements([{ id: "a", type: "shape", x: 10, y: 10, w: 40 }], { x: 0, y: 0 }, 2, 2, true)[0]?.patch ?? {};
		expect(oneSide).toEqual({ x: 20, y: 20 });
		const none2 = scaleElements([{ id: "a", type: "shape", x: 10, y: 10 }], { x: 0, y: 0 }, 2, 2, true)[0]?.patch ?? {};
		expect(none2).toEqual({ x: 20, y: 20 });
	});
});

describe("scaling content", () => {
	it("K08 only numeric font sizes are scaled; a missing, null or zero size stays as it is", () => {
		const out = scaleParas([{ runs: [{ text: "a" }, { text: "b", sizePt: 0 }, { text: "c", sizePt: undefined }, { text: "d", sizePt: null }, { text: "e", sizePt: 10 }] }], 2) as { runs: Record<string, unknown>[] }[];
		const r = out[0]?.runs ?? [];
		expect("sizePt" in (r[0] ?? {})).toBe(false);
		expect(r[1]?.sizePt).toBe(0);
		expect(r[2]?.sizePt).toBeUndefined();
		expect(r[3]?.sizePt).toBeNull();
		expect(r[4]?.sizePt).toBe(20);
	});
	it("K08 things that are not paragraphs, runs or cells pass through untouched", () => {
		expect(scaleParas("x", 2)).toBe("x");
		expect(scaleCells(undefined, 2)).toBeUndefined();
		expect(scaleParas(["s", { align: "left" }, { runs: ["r", null] }], 2)).toEqual(["s", { align: "left" }, { runs: ["r", null] }]);
		expect(scaleCells([["c", null, 3], "row"], 2)).toEqual([["c", null, 3], "row"]);
	});
	it("K08 a cell without its own size does not gain one", () => {
		const out = scaleCells([[{ runs: [{ text: "a", sizePt: 10 }] }, { sizePt: 8 }]], 2) as Record<string, unknown>[][];
		expect("sizePt" in (out[0]?.[0] ?? {})).toBe(false);
		expect(out[0]?.[1]?.sizePt).toBe(16);
	});
	it("K08 the drawing layer: x, y, round things and points scale by their own factor", () => {
		const option = { graphic: [{ type: "line", x: 10, y: 20, width: 30, height: 40, r: 5, lineWidth: 2, left: "center", shape: { points: [[10, 20], [30, 40, 9], [7]], x1: 4, y2: 6 } }] };
		const out = scaleChartOption(option, 2, 3) as { graphic: Record<string, unknown>[] };
		const g = out.graphic[0] as Record<string, unknown>;
		expect(g).toMatchObject({ x: 20, y: 60, width: 60, height: 120, r: 10, lineWidth: 4, left: "center" });
		expect(g.shape).toEqual({ points: [[20, 60], [60, 120, 9], [7]], x1: 8, y2: 18 });
		// the input is not touched
		expect(option.graphic[0]?.x).toBe(10);
	});
	it("K08 the drawing layer is not scaled with an unusable factor, or when there is none", () => {
		const option = { graphic: [{ x: 1 }] };
		expect(scaleChartOption(option, 0, 1)).toBeUndefined();
		expect(scaleChartOption(option, 1, 0)).toBeUndefined();
		expect(scaleChartOption(option, Infinity, 1)).toBeUndefined();
		expect(scaleChartOption(option, 1, Infinity)).toBeUndefined();
		expect(scaleChartOption({ title: {} }, 2, 2)).toBeUndefined();
		expect(scaleChartOption("x", 2, 2)).toBeUndefined();
	});
	it("K08 a number of the wrong kind inside the layer is left alone", () => {
		const out = scaleChartOption({ graphic: [{ x: NaN, text: "x", y: "5", nested: { x: 3 } }] }, 2, 2) as { graphic: Record<string, unknown>[] };
		const g = out.graphic[0] as Record<string, unknown>;
		expect(g.x).toBeNaN();
		expect(g.y).toBe("5");
		expect(g.nested).toEqual({ x: 6 });
	});
	it("K08 a font size written as text is not a number and stays as it is", () => {
		const out = scaleParas([{ runs: [{ text: "a", sizePt: "12" }] }], 2) as { runs: Record<string, unknown>[] }[];
		expect(out[0]?.runs[0]?.sizePt).toBe("12");
	});
	it("K08 the drawing layer is searched through every record and list, and only 'points' lists are read as points", () => {
		const option = { graphic: [{ type: "group", children: [{ x: 10, y: 20 }, { left: { x: 4 } }], data: [[1, 2], [3, 4]], points: [[5, "x"], ["3", "4"], [Infinity, 1]] }] };
		const out = scaleChartOption(option, 2, 3) as { graphic: Record<string, unknown>[] };
		const g = out.graphic[0] as Record<string, unknown>;
		expect(g.children).toEqual([{ x: 20, y: 60 }, { left: { x: 8 } }]);
		expect(g.data).toEqual([[1, 2], [3, 4]]);
		expect(g.points).toEqual([[5, "x"], ["3", "4"], [Infinity, 1]]);
	});
	it("K08 round things take the smaller factor, and other numbers are not touched", () => {
		const out = scaleChartOption({ graphic: [{ r0: 10, borderWidth: 4, fontSize: 12, zlevel: 3, opacity: 0.5 }] }, 4, 2) as { graphic: Record<string, unknown>[] };
		expect(out.graphic[0]).toEqual({ r0: 20, borderWidth: 8, fontSize: 24, zlevel: 3, opacity: 0.5 });
	});
});
