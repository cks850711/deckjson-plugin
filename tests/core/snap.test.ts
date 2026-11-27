import { describe, expect, it } from "vitest";
import { moveSelection, snapMove, snapPick, snapTolerance, type SnapGuides } from "../../src/core/model/snap";

const guides: SnapGuides = { stage: { w: 1280, h: 720 }, zones: [{ x: 0, y: 660, w: 1280, h: 60 }] };

describe("snap tolerance", () => {
	it("K07 the tolerance is 6 screen pixels, so it grows in slide pixels as the view shrinks", () => {
		expect(snapTolerance(1)).toBe(6);
		expect(snapTolerance(0.5)).toBe(12);
	});

	it("K07 the tolerance is capped at 12 slide pixels and the zoom is floored at 5 percent", () => {
		expect(snapTolerance(0.3)).toBe(12);
		expect(snapTolerance(0.01)).toBe(12);
		expect(snapTolerance(2)).toBe(3);
	});
});

describe("snapPick", () => {
	it("K07 a value within the tolerance moves to the nearest candidate", () => {
		expect(snapPick(103, [100, 200], 6)).toBe(100);
		expect(snapPick(196, [100, 200], 6)).toBe(200);
	});

	it("K07 a value exactly at the tolerance does not snap, one inside it does", () => {
		expect(snapPick(106, [100], 6)).toBe(106);
		expect(snapPick(105.9, [100], 6)).toBe(100);
	});

	it("K07 with no candidate in range the value stays", () => {
		expect(snapPick(150, [100, 200], 6)).toBe(150);
		expect(snapPick(150, [], 6)).toBe(150);
	});

	it("K07 of two candidates equally far away the first one wins", () => {
		expect(snapPick(105, [100, 110], 6)).toBe(100);
	});

	it("K07 a grid step is used only when no guide is in range", () => {
		expect(snapPick(103, [100], 6, 10)).toBe(100);
		expect(snapPick(48, [100], 6, 10)).toBe(50);
		expect(snapPick(30, [100], 6, 20)).toBe(30);
	});
});

describe("snapMove", () => {
	const size = { w: 200, h: 120 };

	it("K07 snaps the horizontal centre to the vertical centre line of the slide", () => {
		expect(snapMove({ x: 543, y: 90 }, size, guides, 1).x).toBe(540);
	});

	it("K07 snaps the vertical centre to the horizontal centre line of the slide", () => {
		expect(snapMove({ x: 560, y: 297 }, size, guides, 1).y).toBe(300);
	});

	it("K07 snaps to the left, top, right and bottom edges of the slide", () => {
		expect(snapMove({ x: 4, y: 90 }, size, guides, 1).x).toBe(0);
		expect(snapMove({ x: 560, y: -5 }, size, guides, 1).y).toBe(0);
		expect(snapMove({ x: 1075, y: 90 }, size, guides, 1).x).toBe(1080);
		expect(snapMove({ x: 560, y: 596 }, { w: 200, h: 120 }, guides, 1).y).toBe(600);
	});

	it("K07 snaps flush against the outer edge of a reserved zone", () => {
		// top of the zone (660) minus the height 120 is 540
		expect(snapMove({ x: 560, y: 544 }, size, guides, 1).y).toBe(540);
		// bottom of the zone is the stage's bottom edge: the element must end at 720
		expect(snapMove({ x: 560, y: 596 }, { w: 200, h: 120 }, guides, 1).y).toBe(600);
	});

	it("K07 snaps the sides of a zone that does not span the slide", () => {
		const g: SnapGuides = { stage: { w: 1280, h: 720 }, zones: [{ x: 100, y: 100, w: 300, h: 200 }] };
		expect(snapMove({ x: 403, y: 0 }, size, g, 1).x).toBe(400); // zone right edge
		expect(snapMove({ x: -97, y: 0 }, size, g, 1).x).toBe(-100); // element right edge on zone left edge
	});

	it("K07 x and y snap independently", () => {
		expect(snapMove({ x: 543, y: 500 }, size, guides, 1)).toEqual({ x: 540, y: 500 });
	});

	it("K07 the snap range follows the zoom", () => {
		expect(snapMove({ x: 549, y: 0 }, size, guides, 1).x).toBe(549);
		expect(snapMove({ x: 549, y: 0 }, size, guides, 0.5).x).toBe(540);
	});
});

describe("moveSelection", () => {
	const orig = [
		{ id: "a", x: 100, y: 80 },
		{ id: "b", x: 560, y: 90 },
	];
	const bb = { x: 100, y: 80, w: 660, h: 130 };

	it("K07 moves every element by the drag distance when nothing is near a guide", () => {
		expect(moveSelection(orig, bb, 37, 23, guides, 1)).toEqual([
			{ id: "a", x: 137, y: 103 },
			{ id: "b", x: 597, y: 113 },
		]);
	});

	it("K07 snaps the bounding box of the group and shifts every member by the same correction", () => {
		// box left edge 100 - 97 = 3 snaps to 0: correction is -3 on top of the drag
		expect(moveSelection(orig, bb, -97, 4, guides, 1)).toEqual([
			{ id: "a", x: 0, y: 84 },
			{ id: "b", x: 460, y: 94 },
		]);
	});

	it("K07 rounds positions to whole slide pixels", () => {
		expect(moveSelection([{ id: "a", x: 100, y: 80 }], { x: 100, y: 80, w: 300, h: 60 }, 10.4, 20.6, guides, 1)).toEqual([{ id: "a", x: 110, y: 101 }]);
	});

	it("K07 a drag of zero distance leaves the elements where they are", () => {
		expect(moveSelection(orig, bb, 0, 0, guides, 1)).toEqual([
			{ id: "a", x: 100, y: 80 },
			{ id: "b", x: 560, y: 90 },
		]);
	});
});
