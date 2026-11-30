/* Tests added after the stage 3 mutation run: selection rules, snapping candidates and key
 * recognition of the editor's pure functions (K06, K07, K08, K13, K01, K02). */
import { describe, expect, it } from "vitest";
import { marqueeSelection, nudgeOffset, pointerDownAction, rectHit } from "../../src/core/model/selection";
import { snapEdgeX, snapEdgeY, snapMove, snapPick, type SnapGuides } from "../../src/core/model/snap";
import { formatShortcut, noBreakChar, type KeyLike } from "../../src/core/model/text-input";

const key = (k: string, init: Partial<KeyLike> = {}): KeyLike => ({ key: k, shiftKey: false, metaKey: false, ctrlKey: false, altKey: false, ...init });

describe("selection rules", () => {
	it("K06 boxes that only touch do not hit each other, on any side", () => {
		const b = { x: 100, y: 100, w: 100, h: 100 };
		expect(rectHit({ x: 200, y: 100, w: 50, h: 50 }, b)).toBe(false);
		expect(rectHit({ x: 50, y: 100, w: 50, h: 50 }, b)).toBe(false);
		expect(rectHit({ x: 100, y: 200, w: 50, h: 50 }, b)).toBe(false);
		expect(rectHit({ x: 100, y: 50, w: 50, h: 50 }, b)).toBe(false);
		expect(rectHit({ x: 199, y: 199, w: 50, h: 50 }, b)).toBe(true);
	});

	const els = [
		{ id: "g1", type: "shape", x: 0, y: 0, w: 10, h: 10, groupId: "G" },
		{ id: "g2", type: "shape", x: 20, y: 0, w: 10, h: 10, groupId: "G" },
		{ id: "x", type: "shape", x: 50, y: 0, w: 10, h: 10 },
	];
	const press = (selIds: string[]) => pointerDownAction({ hitId: "g1", selIds, elements: els, shift: false, meta: false, ctrl: false });

	it("K06 pressing a member of a group that is already the whole selection keeps the selection as it is", () => {
		expect(press(["g2", "g1"])).toEqual({ kind: "select", selection: ["g2", "g1"], drag: "gmove" });
	});

	it("K06 pressing a member of a group selects the whole group unless it already is the whole selection", () => {
		expect(press([])).toMatchObject({ selection: ["g1", "g2"] });
		expect(press(["g1"])).toMatchObject({ selection: ["g1", "g2"] });
		expect(press(["g1", "x"])).toMatchObject({ selection: ["g1", "g2"] });
		expect(press(["g1", "g2", "x"])).toMatchObject({ selection: ["g1", "g2"] });
	});

	it("K06 a marquee of 3 pixels or less each way was a click; 4 in one direction is a drag", () => {
		const sizeOf = (e: { w?: unknown; h?: unknown }) => ({ w: Number(e.w), h: Number(e.h) });
		const run = (w: number, h: number) => marqueeSelection({ rect: { x: 0, y: 0, w, h }, base: [], add: false, elements: els, sizeOf });
		expect(run(1, 1)).toBeNull();
		expect(run(3, 3)).toBeNull();
		expect(run(4, 1)).toEqual(["g1"]);
		expect(run(1, 4)).toEqual(["g1"]);
	});

	it("K02 only the four arrow keys nudge, 1 pixel or 10 with Shift; names that exist on every object do not", () => {
		expect(nudgeOffset("ArrowUp", true)).toEqual([0, -10]);
		expect(nudgeOffset("ArrowLeft", false)).toEqual([-1, 0]);
		expect(nudgeOffset("toString", false)).toBeNull();
		expect(nudgeOffset("constructor", true)).toBeNull();
		expect(nudgeOffset("a", false)).toBeNull();
	});
});

describe("snapping candidates", () => {
	const stage = { w: 1280, h: 720 };
	const zones = [
		{ x: 100, y: 400, w: 200, h: 100 },
	];
	const g: SnapGuides = { stage, zones };

	it("K07 a moved box's left or top lands on the grid only when the grid line is closer than the range", () => {
		expect(snapPick(5.9, [], 6, 20)).toBe(0);
		expect(snapPick(6, [], 6, 20)).toBe(6);
		expect(snapPick(15, [], 6, 20)).toBe(20);
		expect(snapPick(14, [], 6, 20)).toBe(14);
		expect(snapPick(14, [], 6, 0)).toBe(14);
	});

	it("K07 a moved box sits against a zone: its right side on the zone's left edge, its bottom on the zone's top", () => {
		// 200 wide, 100 high: right side at the zone's left edge x 100 means left at -100 (off slide: out of range);
		// bottom at zone top y 400 means top at 300
		expect(snapMove({ x: 400, y: 303 }, { w: 200, h: 100 }, g, 1)).toEqual({ x: 400, y: 300 });
		// left edge against the zone's right edge
		expect(snapMove({ x: 297, y: 100 }, { w: 200, h: 100 }, g, 1).x).toBe(300);
		// top edge against the zone's bottom edge
		expect(snapMove({ x: 700, y: 497 }, { w: 200, h: 100 }, g, 1).y).toBe(500);
		// the zone sits at the other end of the slide too
		const far: SnapGuides = { stage, zones: [{ x: 900, y: 650, w: 380, h: 70 }] };
		expect(snapMove({ x: 703, y: 100 }, { w: 200, h: 100 }, far, 1).x).toBe(700);
		expect(snapMove({ x: 100, y: 553 }, { w: 200, h: 100 }, far, 1).y).toBe(550);
	});

	it("K08 a resized edge catches both edges of a zone, the centre lines and the slide's far edges", () => {
		expect(snapEdgeX(298, g, 1)).toBe(300);
		expect(snapEdgeX(102, g, 1)).toBe(100);
		expect(snapEdgeY(497, g, 1)).toBe(500);
		expect(snapEdgeY(403, g, 1)).toBe(400);
		expect(snapEdgeY(363, g, 1)).toBe(360);
		expect(snapEdgeY(718, g, 1)).toBe(720);
		expect(snapEdgeX(1278, g, 1)).toBe(1280);
		expect(snapEdgeX(637, g, 1)).toBe(640);
		expect(snapEdgeX(700, g, 1)).toBe(700);
	});
});

describe("keys of the text editor", () => {
	it("K13 Cmd or Ctrl with Shift and Space or Minus types a no-break character, by key or by physical key", () => {
		const mod = { shiftKey: true, metaKey: true };
		expect(noBreakChar(key(" ", mod))).toBe("\u00a0");
		expect(noBreakChar(key("x", { ...mod, code: "Space" }))).toBe("\u00a0");
		expect(noBreakChar(key("-", mod))).toBe("\u2011");
		expect(noBreakChar(key("_", { shiftKey: true, ctrlKey: true }))).toBe("\u2011");
		expect(noBreakChar(key("x", { ...mod, code: "Minus" }))).toBe("\u2011");
		expect(noBreakChar(key("x", mod))).toBeNull();
		expect(noBreakChar(key(" ", { shiftKey: true }))).toBeNull();
		expect(noBreakChar(key(" ", { metaKey: true }))).toBeNull();
		expect(noBreakChar(key(" ", { ...mod, altKey: true }))).toBeNull();
	});

	it("K01 Mod+B and Mod+I follow the letter typed; only a key that is no Latin letter falls back to the physical key", () => {
		expect(formatShortcut(key("b", { metaKey: true }))).toBe("bold");
		expect(formatShortcut(key("B", { ctrlKey: true }))).toBe("bold");
		expect(formatShortcut(key("i", { metaKey: true }))).toBe("italic");
		expect(formatShortcut(key("b", { metaKey: true, code: "KeyI" }))).toBe("bold");
		expect(formatShortcut(key("ㄅ", { metaKey: true, code: "KeyB" }))).toBe("bold");
		expect(formatShortcut(key("ㄧ", { metaKey: true, code: "KeyI" }))).toBe("italic");
		expect(formatShortcut(key("ab", { metaKey: true, code: "KeyB" }))).toBe("bold");
		expect(formatShortcut(key("bx", { metaKey: true, code: "KeyI" }))).toBe("italic");
		expect(formatShortcut(key("ㄅ", { metaKey: true, code: "Digit1" }))).toBeNull();
		expect(formatShortcut(key("ㄅ", { metaKey: true }))).toBeNull();
		expect(formatShortcut(key("b", { metaKey: true, shiftKey: true }))).toBeNull();
		expect(formatShortcut(key("b", { metaKey: true, altKey: true }))).toBeNull();
		expect(formatShortcut(key("b"))).toBeNull();
		expect(formatShortcut(key("u", { metaKey: true }))).toBeNull();
	});
});
