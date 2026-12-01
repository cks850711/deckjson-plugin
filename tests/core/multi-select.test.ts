import { describe, expect, it } from "vitest";
import { alignAxis, boxScale, centerInStage, distributeAxis, groupScaleAround, shiftAll } from "../../src/core/model/multi-select";
import { modelSize } from "../../src/core/model/selection";

type El = { id: string; type: string; x: number; y: number; w: number; h: number; paras?: unknown; colW?: number[]; rowH?: number[]; cells?: unknown };
const rect = (id: string, x: number, y: number, w: number, h: number): El => ({ id, type: "shape", x, y, w, h });
const a1 = rect("a1", 100, 100, 100, 60);
const a2 = rect("a2", 300, 220, 160, 90);
const a3 = rect("a3", 620, 140, 80, 120);
const size = modelSize;
const at = (list: { id: string; at: number }[]): Record<string, number> => Object.fromEntries(list.map((p) => [p.id, p.at]));

describe("K17 aligning a selection to its bounding box", () => {
	it("K17 left puts every left edge on the left edge of the box", () => {
		expect(at(alignAxis([a1, a2, a3], size, "h", "start"))).toEqual({ a1: 100, a2: 100, a3: 100 });
	});

	it("K17 centre puts every centre on the horizontal centre of the box", () => {
		// box 100..700, centre 400
		expect(at(alignAxis([a1, a2, a3], size, "h", "middle"))).toEqual({ a1: 350, a2: 320, a3: 360 });
	});

	it("K17 right puts every right edge on the right edge of the box", () => {
		expect(at(alignAxis([a1, a2, a3], size, "h", "end"))).toEqual({ a1: 600, a2: 540, a3: 620 });
	});

	it("K17 top, middle and bottom do the same on the vertical axis", () => {
		// box y 100..310
		expect(at(alignAxis([a1, a2, a3], size, "v", "start"))).toEqual({ a1: 100, a2: 100, a3: 100 });
		expect(at(alignAxis([a1, a2, a3], size, "v", "middle"))).toEqual({ a1: 175, a2: 160, a3: 145 });
		expect(at(alignAxis([a1, a2, a3], size, "v", "end"))).toEqual({ a1: 250, a2: 220, a3: 190 });
	});

	it("K17 a centre that lands on half a pixel is rounded to a whole pixel", () => {
		const odd = rect("odd", 510, 380, 101, 61);
		const even = rect("even", 700, 400, 60, 40);
		// box 510..760 (250 wide); the odd one is (250 - 101) / 2 = 74.5 in -> 584.5 -> 585
		expect(at(alignAxis([odd, even], size, "h", "middle"))).toEqual({ odd: 585, even: 605 });
	});

	it("K17 a table counts by its columns and rows, a line is as high as nothing", () => {
		const tb: El = { id: "tb", type: "table", x: 820, y: 420, w: 0, h: 0, colW: [60, 60], rowH: [24, 24] };
		const ln: El = { id: "ln", type: "shape", x: 1000, y: 420, w: 150, h: 0 };
		expect(at(alignAxis([tb, ln], size, "h", "end"))).toEqual({ tb: 1030, ln: 1000 });
		expect(at(alignAxis([tb, ln], size, "v", "end"))).toEqual({ tb: 420, ln: 468 });
	});
});

describe("K17 distributing a selection with equal gaps", () => {
	const b1 = rect("b1", 100, 100, 100, 60);
	const b3 = rect("b3", 620, 140, 80, 120);
	const b4 = rect("b4", 900, 260, 120, 50);

	it("K17 three elements keep the outer two and spread the middle one", () => {
		// total width 300, span 100..1020 = 920, gap 310
		expect(at(distributeAxis([b1, b3, b4], size, "h") ?? [])).toEqual({ b1: 100, b3: 510, b4: 900 });
	});

	it("K17 the order they were picked in does not matter, only their positions", () => {
		expect(at(distributeAxis([b4, b3, b1], size, "h") ?? [])).toEqual({ b1: 100, b3: 510, b4: 900 });
	});

	it("K17 the span ends at the last element's right edge, not at the furthest right edge", () => {
		// the last one by position is narrow; an earlier, wider one reaches further right
		const wide = rect("wide", 100, 0, 500, 10);
		const mid = rect("mid", 200, 0, 50, 10);
		const last = rect("last", 400, 0, 50, 10);
		// span = 400 + 50 - 100 = 350, total = 600, gap = (350 - 600) / 2 = -125
		expect(at(distributeAxis([wide, mid, last], size, "h") ?? [])).toEqual({ wide: 100, mid: 475, last: 400 });
	});

	it("K17 positions are rounded one by one while the gap keeps its fraction", () => {
		const c1 = rect("c1", 0, 0, 10, 10);
		const c2 = rect("c2", 15, 0, 10, 10);
		const c3 = rect("c3", 25, 0, 10, 10);
		const c4 = rect("c4", 40, 0, 10, 10);
		// gap = (50 - 40) / 3 = 3.33; positions 0, 13.33, 26.67, 40
		expect(at(distributeAxis([c1, c2, c3, c4], size, "h") ?? [])).toEqual({ c1: 0, c2: 13, c3: 27, c4: 40 });
	});

	it("K17 vertically it works the same way, with heights", () => {
		const v = [rect("v1", 0, 0, 10, 20), rect("v2", 0, 30, 10, 20), rect("v3", 0, 100, 10, 20)];
		expect(at(distributeAxis(v, size, "v") ?? [])).toEqual({ v1: 0, v2: 50, v3: 100 });
	});

	it("K17 fewer than three elements do nothing", () => {
		expect(distributeAxis([b1, b4], size, "h")).toBeNull();
		expect(distributeAxis([b1], size, "v")).toBeNull();
		expect(distributeAxis([], size, "v")).toBeNull();
	});
});

describe("K17 moving and centring a selection on the slide", () => {
	it("K17 moving a selection keeps the distances and rounds each position", () => {
		const moved = shiftAll([a1, a2], 49.6, -10);
		expect(moved).toEqual([
			{ id: "a1", x: 150, y: 90 },
			{ id: "a2", x: 350, y: 210 },
		]);
	});

	it("K17 the shift that centres a box on the slide width keeps its size", () => {
		expect(centerInStage({ x: 100, y: 100, w: 600, h: 210 }, "h", { w: 1280, h: 720 })).toBe(240);
		expect(centerInStage({ x: 100, y: 100, w: 600, h: 210 }, "v", { w: 1280, h: 720 })).toBe(155);
	});

	it("K17 an odd size is centred on a whole pixel, rounding half up", () => {
		// (1280 - 101) / 2 = 589.5 -> 590; x was 510 so the shift is 80
		expect(centerInStage({ x: 510, y: 0, w: 101, h: 61 }, "h", { w: 1280, h: 720 })).toBe(80);
		// (720 - 61) / 2 = 329.5 -> 330
		expect(centerInStage({ x: 0, y: 380, w: 101, h: 61 }, "v", { w: 1280, h: 720 })).toBe(-50);
	});
});

describe("K17 scaling a selection from its box", () => {
	const t: El = { id: "t", type: "text", x: 150, y: 380, w: 200, h: 40, paras: [{ align: "left", runs: [{ text: "x", sizePt: 18 }] }] };
	const s: El = rect("s", 510, 380, 100, 60);
	const box = { x: 150, y: 380, w: 460, h: 60 };
	const patch = (list: { id: string; patch: Record<string, unknown> }[], id: string): Record<string, unknown> => list.find((p) => p.id === id)?.patch ?? {};

	it("K17 a width scales every element from the top-left corner of the box", () => {
		const out = boxScale([t, s], box, 920, undefined, { ratioLock: false, fontSync: false });
		expect(patch(out ?? [], "t")).toMatchObject({ x: 150, w: 400, h: 40 });
		expect(patch(out ?? [], "s")).toMatchObject({ x: 870, w: 200, h: 60 });
	});

	it("K17 with the ratio lock a width scales the height as well", () => {
		const out = boxScale([t, s], box, 920, undefined, { ratioLock: true, fontSync: false });
		expect(patch(out ?? [], "t")).toMatchObject({ w: 400, h: 80 });
		expect(patch(out ?? [], "s")).toMatchObject({ y: 380, h: 120 });
	});

	it("K17 with the ratio lock a height scales the width as well", () => {
		const out = boxScale([t, s], box, undefined, 120, { ratioLock: true, fontSync: false });
		expect(patch(out ?? [], "t")).toMatchObject({ w: 400, h: 80 });
	});

	it("K17 font sync scales the text by the square root of the area change; without it the text stays", () => {
		const on = boxScale([t, s], box, 920, undefined, { ratioLock: false, fontSync: true });
		expect(JSON.stringify(patch(on ?? [], "t").paras)).toContain('"sizePt":25.5');
		const off = boxScale([t, s], box, 920, undefined, { ratioLock: false, fontSync: false });
		expect(patch(off ?? [], "t").paras).toBeUndefined();
	});

	it("K17 a size that is not a positive number, or a box without area, scales nothing", () => {
		expect(boxScale([t, s], box, 0, undefined, { ratioLock: false, fontSync: false })).toBeNull();
		expect(boxScale([t, s], box, -5, undefined, { ratioLock: false, fontSync: false })).toBeNull();
		expect(boxScale([t, s], box, Number.NaN, undefined, { ratioLock: false, fontSync: false })).toBeNull();
		expect(boxScale([t, s], { x: 0, y: 0, w: 0, h: 60 }, 100, undefined, { ratioLock: false, fontSync: false })).toBeNull();
	});

	it("K17 a size equal to the current one changes nothing", () => {
		expect(boxScale([t, s], box, 460, undefined, { ratioLock: true, fontSync: false })).toBeNull();
	});

	it("K17 the scale percentage scales about the centre of the box and always takes the fonts along", () => {
		const out = groupScaleAround([t, s], box, 50) ?? [];
		// centre (380, 410): t goes to x 380 + (150 - 380) / 2 = 265, y 410 + (380 - 410) / 2 = 395
		expect(patch(out, "t")).toMatchObject({ x: 265, y: 395, w: 100, h: 20 });
		expect(JSON.stringify(patch(out, "t").paras)).toContain('"sizePt":9');
	});

	it("K17 a percentage that is not above zero scales nothing", () => {
		expect(groupScaleAround([t, s], box, 0)).toBeNull();
		expect(groupScaleAround([t, s], box, Number.NaN)).toBeNull();
	});
});
