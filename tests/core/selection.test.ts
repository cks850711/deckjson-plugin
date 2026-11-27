import { describe, expect, it } from "vitest";
import {
	groupBBox,
	handleSpec,
	liveSelection,
	marqueeRect,
	marqueeSelection,
	modelSize,
	nudgeOffset,
	pointerDownAction,
	rectHit,
	type SelectableElement,
} from "../../src/core/model/selection";

const els: SelectableElement[] = [
	{ id: "a", type: "text", x: 10, y: 10, w: 100, h: 50 },
	{ id: "b", type: "shape", shape: "rect", x: 200, y: 10, w: 80, h: 80 },
	{ id: "g1", type: "shape", shape: "rect", x: 10, y: 200, w: 40, h: 40, groupId: "G" },
	{ id: "g2", type: "shape", shape: "ellipse", x: 60, y: 200, w: 40, h: 40, groupId: "G" },
	{ id: "lk", type: "text", x: 400, y: 400, w: 50, h: 50, locked: true },
	{ id: "tb", type: "table", x: 300, y: 300, w: 0, h: 0, colW: [50, 60], rowH: [20, 30] },
];
const size = modelSize;
const down = (hitId: string | null, selIds: string[], mods: { shift?: boolean; meta?: boolean; ctrl?: boolean } = {}) =>
	pointerDownAction({ hitId, selIds, elements: els, shift: !!mods.shift, meta: !!mods.meta, ctrl: !!mods.ctrl });

describe("selection model", () => {
	it("K06 a table's model size is the sum of its columns and rows", () => {
		expect(modelSize(els[5] as SelectableElement)).toEqual({ w: 110, h: 50 });
		expect(modelSize(els[0] as SelectableElement)).toEqual({ w: 100, h: 50 });
	});

	it("K06 rectangles that only touch at an edge do not hit", () => {
		expect(rectHit({ x: 0, y: 0, w: 10, h: 10 }, { x: 10, y: 0, w: 5, h: 5 })).toBe(false);
		expect(rectHit({ x: 0, y: 0, w: 10, h: 10 }, { x: 9, y: 9, w: 5, h: 5 })).toBe(true);
	});

	it("K06 the group box spans every selected element", () => {
		expect(groupBBox([els[0], els[1]] as SelectableElement[], size)).toEqual({ x: 10, y: 10, w: 270, h: 80 });
	});

	it("K06 live selection drops duplicates and ids not on the page", () => {
		expect(liveSelection(["a", "zz", "a", "b"], els)).toEqual(["a", "b"]);
	});

	it("K06 clicking an element replaces the selection and starts a move", () => {
		expect(down("b", ["a"])).toEqual({ kind: "select", selection: ["b"], drag: "move" });
	});

	it("K06 clicking the only selected element keeps it selected", () => {
		expect(down("a", ["a"])).toEqual({ kind: "select", selection: ["a"], drag: "move" });
	});

	it("K06 shift-click adds an unselected element and removes a selected one", () => {
		expect(down("b", ["a"], { shift: true })).toEqual({ kind: "toggle", selection: ["a", "b"] });
		expect(down("a", ["a", "b"], { shift: true })).toEqual({ kind: "toggle", selection: ["b"] });
	});

	it("K06 cmd-click and ctrl-click toggle like shift-click", () => {
		expect(down("b", ["a"], { meta: true })).toEqual({ kind: "toggle", selection: ["a", "b"] });
		expect(down("b", ["a", "b"], { ctrl: true })).toEqual({ kind: "toggle", selection: ["a"] });
	});

	it("K06 shift-click with nothing selected starts a selection", () => {
		expect(down("b", [], { shift: true })).toEqual({ kind: "toggle", selection: ["b"] });
	});

	it("K06 a grouped element selects and toggles its whole group", () => {
		expect(down("g1", ["a"])).toEqual({ kind: "select", selection: ["g1", "g2"], drag: "gmove" });
		expect(down("g2", ["a"], { shift: true })).toEqual({ kind: "toggle", selection: ["a", "g1", "g2"] });
		expect(down("g1", ["a", "g1", "g2"], { shift: true })).toEqual({ kind: "toggle", selection: ["a"] });
	});

	it("K06 pressing on a member of a multi-selection keeps the selection", () => {
		expect(down("b", ["a", "b"])).toEqual({ kind: "select", selection: ["a", "b"], drag: "gmove" });
	});

	it("K06 a locked element counts as blank space", () => {
		expect(down("lk", ["a"])).toEqual({ kind: "marquee", selection: [], add: false });
	});

	it("K06 blank space clears the selection unless shift is held", () => {
		expect(down(null, ["a"])).toEqual({ kind: "marquee", selection: [], add: false });
		expect(down(null, ["a"], { shift: true })).toEqual({ kind: "marquee", selection: ["a"], add: true });
		/* only Shift adds with the marquee; Cmd does not */
		expect(down(null, ["a"], { meta: true })).toEqual({ kind: "marquee", selection: [], add: false });
	});

	it("K06 the marquee rectangle is normalized whichever way it was dragged", () => {
		expect(marqueeRect(100, 80, 40, 120)).toEqual({ x: 40, y: 80, w: 60, h: 40 });
	});

	it("K06 a marquee selects every element it touches, even partly", () => {
		const r = marqueeRect(0, 0, 220, 30);
		expect(marqueeSelection({ rect: r, base: [], add: false, elements: els, sizeOf: size })).toEqual(["a", "b"]);
	});

	it("K06 a shift marquee adds to the selection it started from", () => {
		const r = marqueeRect(0, 190, 30, 220);
		expect(marqueeSelection({ rect: r, base: ["b"], add: true, elements: els, sizeOf: size })).toEqual(["b", "g1"]);
	});

	it("K06 a marquee of three pixels or less is a click and changes nothing", () => {
		expect(marqueeSelection({ rect: marqueeRect(0, 0, 3, 3), base: [], add: false, elements: els, sizeOf: size })).toBeNull();
		expect(marqueeSelection({ rect: marqueeRect(20, 20, 23.5, 20), base: [], add: false, elements: els, sizeOf: size })).toEqual(["a"]);
	});

	it("K06 a marquee over empty space selects nothing", () => {
		expect(marqueeSelection({ rect: marqueeRect(600, 600, 700, 700), base: [], add: false, elements: els, sizeOf: size })).toEqual([]);
	});

	it("K06 a marquee uses the measured size, so a table that grew is hit by its drawn height", () => {
		const r = marqueeRect(300, 360, 320, 380);
		const grown = (e: SelectableElement) => (e.id === "tb" ? { w: 110, h: 90 } : modelSize(e));
		expect(marqueeSelection({ rect: r, base: [], add: false, elements: els, sizeOf: size })).toEqual([]);
		expect(marqueeSelection({ rect: r, base: [], add: false, elements: els, sizeOf: grown })).toEqual(["tb"]);
	});

	it("K06 handles: eight for boxes, four corners for images, two ends for lines, four corners for a group", () => {
		expect(handleSpec([els[0] as SelectableElement])).toEqual({ kind: "box", dirs: ["nw", "n", "ne", "e", "se", "s", "sw", "w"] });
		expect(handleSpec([{ id: "i", type: "image", x: 0, y: 0, w: 10, h: 10 }])).toEqual({ kind: "box", dirs: ["nw", "ne", "se", "sw"] });
		expect(handleSpec([{ id: "l", type: "shape", shape: "line", x: 0, y: 0, w: 10, h: 0 }])).toEqual({ kind: "line", dirs: [] });
		expect(handleSpec([els[0], els[1]] as SelectableElement[])).toEqual({ kind: "group", dirs: ["nw", "ne", "se", "sw"] });
		expect(handleSpec([])).toBeNull();
	});

	it("K06 arrow keys nudge by one pixel, ten with shift", () => {
		expect(nudgeOffset("ArrowRight", false)).toEqual([1, 0]);
		expect(nudgeOffset("ArrowUp", true)).toEqual([0, -10]);
		expect(nudgeOffset("a", false)).toBeNull();
	});
});
