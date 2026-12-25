/* K65: an upright line stays upright. It is 0 wide, and was made 1 px wide each time a deck was opened or
 * the line was pasted, so it leaned and its end was beside where it had been put. */
import { describe, expect, it } from "vitest";
import { lineEndDrag, lineEndPatch } from "../../src/core/model/handle-drag";
import { normalizeDeck } from "../../src/core/model/normalize";
import { resizeElement, scaleElements } from "../../src/core/model/resize";
import type { SnapGuides } from "../../src/core/model/snap";

const none: SnapGuides = { stage: { w: 1280, h: 720 }, zones: [] };
const shape = (kind: string, w: number) => ({ id: "l", type: "shape", shape: kind, x: 100, y: 60, w, h: 200, line: { pt: 1.5, color: "000000" } });
const opened = (el: object) => normalizeDeck({ format: "deckjson", version: 1, pages: [{ id: "p", elements: [el] }] }).deck.pages[0]?.elements[0];

describe("K65 opening", () => {
	it.each(["line", "arrow"])("K65 an upright %s keeps the width 0", (kind) => {
		expect(opened(shape(kind, 0))).toMatchObject({ w: 0, h: 200 });
		expect(opened(shape(kind, 0.4))).toMatchObject({ w: 0 });
	});

	it("K65 any other shape is still at least 1 wide", () => {
		expect(opened(shape("rect", 0))).toMatchObject({ w: 1 });
		expect(opened({ ...shape("rect", 0), type: "text" })).toMatchObject({ w: 1 });
	});
});

describe("K65 dragging", () => {
	it("K65 the end that stays does not move by a pixel, whatever fraction the pointer is at", () => {
		const line = { x: 81, y: 61, w: 200, h: 100 };
		for (const start of [true, false]) {
			const fixed = start ? [281, 161] : [81, 61];
			for (let i = 0; i < 40; i++) {
				const p = lineEndPatch(lineEndDrag(line, start), 20 + i * 0.25, 20 + i * 0.25, none, 1);
				const ends = [[p.flipH ? p.x + p.w : p.x, p.flipV ? p.y + p.h : p.y], [p.flipH ? p.x : p.x + p.w, p.flipV ? p.y : p.y + p.h]];
				expect(ends[start ? 1 : 0], `${String(start)} ${String(i)}`).toEqual(fixed);
			}
		}
	});

	it("K65 an upright line scaled in a group stays upright", () => {
		const el = { id: "l", type: "shape", shape: "line", x: 100, y: 60, w: 0, h: 200 };
		const out = scaleElements([el] as never, { x: 0, y: 0 }, 1.5, 1.5, false);
		expect(out[0]?.patch).toMatchObject({ w: 0, h: 300 });
	});
});

describe("K65 resizing a box from its left or top", () => {
	it("K65 the side that stays does not move by a pixel at a fraction of one", () => {
		const rect = { id: "r", type: "shape", shape: "rect", x: 101, y: 61, w: 201, h: 121, rot: 0 };
		for (let i = 0; i < 40; i++) {
			const p = resizeElement(rect, { w: 201, h: 121 }, "nw", 30 + i * 0.25, 30 + i * 0.25, none, 1) as { x: number; y: number; w: number; h: number };
			expect([p.x + p.w, p.y + p.h], String(i)).toEqual([302, 182]);
		}
	});
});
