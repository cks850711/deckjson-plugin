import { describe, expect, it } from "vitest";
import { adjDots, ahPos } from "../../src/core/model/adjust";
import { adjDotPoints, adjLocalPoint, dragAdjDot, lineEndDrag, lineEndPatch, LINE_ALIGN } from "../../src/core/model/handle-drag";
import { adjVals, geomKey } from "../../src/core/model/shapes";
import type { SnapGuides } from "../../src/core/model/snap";

const none: SnapGuides = { stage: { w: 1280, h: 720 }, zones: [] };

/* Positions are chosen away from the centre lines and borders, so only the 8 px alignment applies. */
const slanted = { x: 80, y: 60, w: 200, h: 100 };

describe("K09 dragging a line end", () => {
	it("K09 the moved end follows the pointer and the other end stays", () => {
		const d = lineEndDrag(slanted, false);
		expect(lineEndPatch(d, 50, 30, none, 1)).toEqual({ x: 80, y: 60, w: 250, h: 130, flipH: false, flipV: false });
		const s = lineEndDrag(slanted, true);
		expect(lineEndPatch(s, 60, 30, none, 1)).toEqual({ x: 140, y: 90, w: 140, h: 70, flipH: false, flipV: false });
	});

	it("K09 the ends of a flipped line are swapped before they are dragged", () => {
		const flipH = { ...slanted, flipH: true };
		expect(lineEndDrag(flipH, true)).toEqual({ movingStart: true, fixed: { x: 80, y: 160 }, moving: { x: 280, y: 60 } });
		expect(lineEndPatch(lineEndDrag(flipH, true), -50, 40, none, 1)).toEqual({ x: 80, y: 100, w: 150, h: 60, flipH: true, flipV: false });
		const flipV = { ...slanted, flipV: true };
		expect(lineEndPatch(lineEndDrag(flipV, false), 70, -20, none, 1)).toEqual({ x: 80, y: 40, w: 270, h: 120, flipH: false, flipV: true });
	});

	it("K09 dragging an end past the other end flips the line", () => {
		const p = lineEndPatch(lineEndDrag(slanted, false), -260, -130, none, 1);
		expect(p).toEqual({ x: 20, y: 30, w: 60, h: 30, flipH: true, flipV: true });
	});

	it("K09 an end within 8 px of the other end's level or column lines up with it", () => {
		expect(lineEndPatch(lineEndDrag(slanted, false), 40, -95, none, 1)).toEqual({ x: 80, y: 60, w: 240, h: 0, flipH: false, flipV: false });
		expect(lineEndPatch(lineEndDrag(slanted, false), -195, 40, none, 1)).toEqual({ x: 80, y: 60, w: 0, h: 140, flipH: false, flipV: false });
		expect(LINE_ALIGN).toBe(8);
	});

	it("K09 an end 12 px from the other end's level does not line up", () => {
		expect(lineEndPatch(lineEndDrag(slanted, false), 30, -88, none, 1)).toEqual({ x: 80, y: 60, w: 230, h: 12, flipH: false, flipV: false });
	});

	it("K09 an end also sticks to the slide's centre line and borders, before the alignment", () => {
		const p = lineEndPatch(lineEndDrag({ x: 100, y: 60, w: 500, h: 100 }, false), 43, 0, none, 1);
		expect(p.w).toBe(540);
	});

	it("K09 positions are whole slide pixels", () => {
		const p = lineEndPatch(lineEndDrag(slanted, false), 10.4, 20.6, none, 1);
		expect(Number.isInteger(p.w) && Number.isInteger(p.h) && Number.isInteger(p.x) && Number.isInteger(p.y)).toBe(true);
	});
});

const rr = (extra: Record<string, unknown> = {}) => ({ type: "shape", shape: "roundRect", x: 300, y: 200, w: 200, h: 100, ...extra });

/** The slide point of a dot drawn at `p` in the element's box. The box (with its dots, already
 *  mirrored for a flipped shape) turns about its centre with the element. */
function toSlide(el: { x: number; y: number; w: number; h: number; rot?: number }, p: { x: number; y: number }): { x: number; y: number } {
	const a = ((el.rot ?? 0) * Math.PI) / 180;
	const cx = p.x - el.w / 2;
	const cy = p.y - el.h / 2;
	return { x: el.x + el.w / 2 + cx * Math.cos(a) - cy * Math.sin(a), y: el.y + el.h / 2 + cx * Math.sin(a) + cy * Math.cos(a) };
}

describe("K09 yellow dots", () => {
	it("K09 a rounded rectangle's dot sits at the corner radius on its top edge", () => {
		const dots = adjDotPoints(rr({ adjs: [30000] }), { w: 200, h: 100 }, false);
		expect(dots).toHaveLength(1);
		expect(dots[0]?.x).toBeCloseTo(30, 5);
		expect(dots[0]?.y).toBeCloseTo(0, 5);
	});

	it("K09 a shape without dots has none, and a flipped shape's dots are mirrored", () => {
		expect(adjDotPoints({ shape: "rect" }, { w: 10, h: 10 }, false)).toEqual([]);
		const dots = adjDotPoints(rr({ adjs: [30000], flipH: true }), { w: 200, h: 100 }, false);
		expect(dots[0]?.x).toBeCloseTo(170, 5);
	});

	it("K09 an elbow line's dot sits on its middle row and is not mirrored by a flip", () => {
		const el = { type: "shape", shape: "elbow", x: 0, y: 0, w: 200, h: 80, flipH: true };
		const [dot] = adjDotPoints(el, { w: 200, h: 80 }, true);
		const ah = adjDots(el)[0];
		if (!ah) throw new Error("an elbow line has a dot");
		expect(dot?.y).toBe(40);
		expect(dot?.x).toBeCloseTo(ahPos(geomKey("elbow"), 200, 80, adjVals(el), ah)[0], 5);
	});

	for (const [name, extra] of [
		["plain", {}],
		["rotated 30", { rot: 30 }],
		["rotated 90", { rot: 90 }],
		["rotated 45 and flipped across", { rot: 45, flipH: true }],
		["flipped down", { flipV: true }],
	] as const) {
		it(`K09 dragging the dot of a shape (${name}) to where its dot is drawn gives that value back`, () => {
			const want = 35000;
			const target = rr({ adjs: [want], ...extra }) as ReturnType<typeof rr> & { rot?: number; flipH?: boolean; flipV?: boolean; adjs: number[] };
			const dot = adjDotPoints(target, { w: 200, h: 100 }, false)[0];
			const el = rr({ adjs: [10000], ...extra }) as typeof target;
			dragAdjDot(el, 0, toSlide(target, dot as { x: number; y: number }), { w: 200, h: 100 }, false);
			expect(Math.abs((el.adjs[0] ?? 0) - want)).toBeLessThanOrEqual(2);
		});
	}

	it("K09 the value stops at the end of its range when the pointer goes beyond", () => {
		const el = rr({ adjs: [10000] }) as ReturnType<typeof rr> & { adjs: number[] };
		dragAdjDot(el, 0, { x: -600, y: 250 }, { w: 200, h: 100 }, false);
		/* The scan starts one step above the lower bound (as in the reference), so "zero" is 1/96 of the range. */
		expect(el.adjs[0]).toBeLessThan(600);
		dragAdjDot(el, 0, { x: 1600, y: 250 }, { w: 200, h: 100 }, false);
		expect(el.adjs[0]).toBe(50000);
	});

	it("K09 a dot bound to two values moves both", () => {
		const el = { type: "shape", shape: "wedgeRectCallout", x: 100, y: 100, w: 300, h: 200 } as { x: number; y: number; type: string; shape: string; w: number; h: number; adjs?: number[] };
		dragAdjDot(el, 0, { x: 100 + 300 * 0.9, y: 100 + 200 * 1.3 }, { w: 300, h: 200 }, false);
		expect(el.adjs).toHaveLength(2);
		expect(el.adjs?.[0]).toBeCloseTo(40000, -2);
		expect(el.adjs?.[1]).toBeCloseTo(80000, -2);
	});

	it("K09 a point in slide coordinates turns into the shape's own coordinates", () => {
		/* Centre (200,100); the point is 80 above it; turned back by 90 degrees it is 80 to the left. */
		const p = adjLocalPoint({ x: 100, y: 50, rot: 90 }, { w: 200, h: 100 }, { x: 200, y: 20 }, false);
		expect(p.x).toBeCloseTo(20, 5);
		expect(p.y).toBeCloseTo(50, 5);
	});

	it("K09 a line's flip is part of its end positions and the dot is not mirrored back", () => {
		const p = adjLocalPoint({ x: 10, y: 20, flipH: true }, { w: 100, h: 50 }, { x: 40, y: 30 }, true);
		expect(p).toEqual({ x: 30, y: 10 });
		const q = adjLocalPoint({ x: 10, y: 20, flipH: true }, { w: 100, h: 50 }, { x: 40, y: 30 }, false);
		expect(q).toEqual({ x: 70, y: 10 });
	});
});

