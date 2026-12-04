import { describe, expect, it } from "vitest";
import { clampPanel, dropRow, layerText, reorderLayer, selectionAfterLock, toggleFlag } from "../../src/core/model/layers";
import type { PageElement } from "../../src/core/model/types";

const el = (id: string, extra: Record<string, unknown> = {}): PageElement => ({ id, type: "shape", shape: "rect", x: 0, y: 0, w: 10, h: 10, ...extra });
const ids = (els: PageElement[]): string[] => els.map((e) => e.id);
const text = (s: string, type = "text"): PageElement => el("t", { type, paras: [{ runs: [{ text: s }] }] });

describe("K27 the name of a layer row", () => {
	it("K27 a text box shows its text with white space squeezed", () => {
		expect(layerText(text("  Hello \n\t  world  "))).toBe("Hello world");
	});
	it("K27 the text is cut at 18 characters", () => {
		expect(layerText(text("abcdefghijklmnopqrstuvwxyz"))).toBe("abcdefghijklmnopqr");
	});
	it("K27 a shape with text shows its text and a shape without text shows none", () => {
		expect(layerText(text("Label", "shape"))).toBe("Label");
		expect(layerText(el("a"))).toBe("");
		expect(layerText(el("a", { paras: null }))).toBe("");
	});
	it("K27 a picture or a table never has a text name", () => {
		expect(layerText(el("a", { type: "image", paras: [{ runs: [{ text: "x" }] }] }))).toBe("");
	});
});

describe("K27 dropping a row on another row", () => {
	const list = () => [el("a"), el("b"), el("c"), el("d")];
	it("K27 the upper half puts the element over the target, which is later in the array", () => {
		const l = list();
		expect(reorderLayer(l, "a", "c", true)).toBe(true);
		expect(ids(l)).toEqual(["b", "c", "a", "d"]);
	});
	it("K27 the lower half puts the element under the target", () => {
		const l = list();
		expect(reorderLayer(l, "d", "b", false)).toBe(true);
		expect(ids(l)).toEqual(["a", "d", "b", "c"]);
	});
	it("K27 the top and the bottom are reachable", () => {
		const l = list();
		reorderLayer(l, "a", "d", true);
		expect(ids(l)).toEqual(["b", "c", "d", "a"]);
		reorderLayer(l, "a", "b", false);
		expect(ids(l)).toEqual(["a", "b", "c", "d"]);
	});
	it("K27 dropping on itself or on an unknown element changes nothing", () => {
		const l = list();
		expect(reorderLayer(l, "b", "b", true)).toBe(false);
		expect(reorderLayer(l, "b", "zz", true)).toBe(false);
		expect(reorderLayer(l, "zz", "b", true)).toBe(false);
		expect(ids(l)).toEqual(["a", "b", "c", "d"]);
	});
});

describe("K27 which row a drop is on", () => {
	const rows = [{ top: 0, bottom: 20 }, { top: 20, bottom: 40 }];
	it("K27 reads the row and the half", () => {
		expect(dropRow(rows, 5)).toEqual({ index: 0, upper: true });
		expect(dropRow(rows, 10)).toEqual({ index: 0, upper: false });
		expect(dropRow(rows, 35)).toEqual({ index: 1, upper: false });
	});
	it("K27 a place outside every row is no drop", () => {
		expect(dropRow(rows, -1)).toBeNull();
		expect(dropRow(rows, 40)).toBeNull();
		expect(dropRow([], 5)).toBeNull();
	});
});

describe("K27 locking and the selection", () => {
	const els = [el("a"), el("b", { groupId: "G" }), el("c", { groupId: "G" }), el("d")];
	it("K27 the locked element leaves the selection and the others stay", () => {
		expect(selectionAfterLock(els, ["a", "d"], "a")).toEqual(["d"]);
	});
	it("K27 locking a member of a selected group takes the whole group out", () => {
		expect(selectionAfterLock(els, ["b", "c", "d"], "b")).toEqual(["d"]);
	});
	it("K27 locking something that is not selected changes nothing", () => {
		expect(selectionAfterLock(els, ["a"], "d")).toEqual(["a"]);
		expect(selectionAfterLock(els, ["a"], "zz")).toEqual(["a"]);
	});
});

describe("K27 the flags", () => {
	it("K27 the flag is set to true and removed again, never written as false", () => {
		const e = el("a");
		expect(toggleFlag(e, "hidden")).toBe(true);
		expect(e.hidden).toBe(true);
		expect(toggleFlag(e, "hidden")).toBe(false);
		expect("hidden" in e).toBe(false);
		toggleFlag(e, "locked");
		expect(e.locked).toBe(true);
	});
});

describe("K27 keeping a floating panel in the window", () => {
	const size = { w: 100, h: 50 };
	const view = { w: 400, h: 300 };
	it("K27 a place inside is kept", () => {
		expect(clampPanel({ left: 10, top: 20 }, size, view)).toEqual({ left: 10, top: 20 });
	});
	it("K27 each side stops at its own edge", () => {
		expect(clampPanel({ left: -50, top: 500 }, size, view)).toEqual({ left: 0, top: 250 });
		expect(clampPanel({ left: 900, top: -9 }, size, view)).toEqual({ left: 300, top: 0 });
	});
	it("K27 a panel bigger than the window sits at the top left", () => {
		expect(clampPanel({ left: 40, top: 40 }, { w: 500, h: 400 }, view)).toEqual({ left: 0, top: 0 });
	});
});
