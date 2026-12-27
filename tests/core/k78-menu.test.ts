/* K78: the rules of the right button's menu that need no DOM. */
import { describe, expect, it } from "vitest";
import { atEnd, menuPlace, moveToEnd } from "../../src/core/model/layers";
import { menuSelection } from "../../src/core/model/selection";
import type { PageElement } from "../../src/core/model/types";

const el = (id: string, extra: Record<string, unknown> = {}): PageElement => ({ id, type: "shape", shape: "rect", x: 0, y: 0, w: 10, h: 10, ...extra });
const ids = (els: PageElement[]): string[] => els.map((e) => e.id);

describe("K78 where the menu opens", () => {
	const size = { w: 200, h: 150 };
	const view = { w: 1000, h: 700 };
	it("K78 its corner is at the pointer, on the other side of it where it would leave the window", () => {
		expect(menuPlace({ left: 400, top: 300 }, size, view)).toEqual({ left: 400, top: 300 });
		expect(menuPlace({ left: 990, top: 300 }, size, view)).toEqual({ left: 790, top: 300 });
		expect(menuPlace({ left: 400, top: 690 }, size, view)).toEqual({ left: 400, top: 540 });
		expect(menuPlace({ left: 990, top: 690 }, size, view)).toEqual({ left: 790, top: 540 });
		expect(menuPlace({ left: 800, top: 550 }, size, view)).toEqual({ left: 800, top: 550 });
	});
	it("K78 in a window with no room on either side it stays inside", () => {
		expect(menuPlace({ left: 150, top: 100 }, size, { w: 260, h: 180 })).toEqual({ left: 0, top: 0 });
	});
});

describe("K78 moving to an end of the order", () => {
	it("K78 the moved ones keep their order whatever order they were selected in", () => {
		const els = ["a", "b", "c", "d", "e"].map((id) => el(id));
		expect(moveToEnd(els, ["d", "b"], true)).toBe(true);
		expect(ids(els)).toEqual(["a", "c", "e", "b", "d"]);
		expect(moveToEnd(els, ["e", "c"], false)).toBe(true);
		expect(ids(els)).toEqual(["c", "e", "a", "b", "d"]);
	});
	it("K78 nothing changes when they are there already, or are not in the list", () => {
		const els = ["a", "b", "c"].map((id) => el(id));
		expect([atEnd(els, ["c", "b"], true), atEnd(els, ["b"], true), atEnd(els, ["a"], false), atEnd(els, ["a", "c"], false), atEnd(els, ["x"], true)]).toEqual([true, false, true, false, true]);
		expect(moveToEnd(els, ["c", "b"], true)).toBe(false);
		expect(moveToEnd(els, ["x"], false)).toBe(false);
		expect(ids(els)).toEqual(["a", "b", "c"]);
	});
});

describe("K78 what the right button selects", () => {
	const els = [el("a"), el("b"), el("g1", { groupId: "g" }), el("g2", { groupId: "g" }), el("k", { locked: true })];
	const pick = (hitId: string | null, selIds: string[]) => menuSelection({ hitId, selIds, elements: els });
	it("K78 what the left button does, but a selection that holds the element stays", () => {
		expect(pick("a", [])).toEqual(["a"]);
		expect(pick("a", ["b"])).toEqual(["a"]);
		expect(pick("a", ["b", "a"])).toEqual(["b", "a"]);
		expect(pick("g1", ["a", "g1", "g2"])).toEqual(["a", "g1", "g2"]);
		expect(pick("g1", ["a", "g1"])).toEqual(["g1", "g2"]); // half a group
		expect(pick("g2", [])).toEqual(["g1", "g2"]);
		expect(pick("k", ["a"])).toEqual([]);
		expect(pick(null, ["a", "b"])).toEqual([]);
	});
});
