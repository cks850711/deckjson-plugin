// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { ELLIPSE, at, cleanUp, clipEvent, copyOut, el, els, ids, last, open, pasteIn, pick, tick, wrap } from "./clipboard-helpers";
import type { Rec } from "./clipboard-helpers";
import { dbl } from "./format-helpers";

cleanUp();

const page = async (h: Awaited<ReturnType<typeof open>>, n: number) => {
	h.ed.openPage(`p${String(n)}`);
	await tick();
};
const parsed = (text: string) => JSON.parse(text) as { format: string; elements: Rec[] };

describe("K22 copy", () => {
	it("K22 copy writes the selected elements to the clipboard as text and takes the event", async () => {
		const h = await open();
		await pick(h.root, "s1");
		const { text, e } = copyOut(h.root);
		expect(e.defaultPrevented).toBe(true);
		const out = parsed(text);
		expect(out.format).toBe("deckjson-elements");
		expect(out.elements).toEqual([el(h.ed, "s1")]);
	});

	it("K22 copy of two elements writes both in the order they are selected", async () => {
		const h = await open();
		await pick(h.root, "t1");
		h.ed.setSelection(["t1", "tb1", "l1"]);
		expect(parsed(copyOut(h.root).text).elements.map((x) => x.id)).toEqual(["t1", "tb1", "l1"]);
	});

	it("K22 copy changes nothing in the deck and leaves no undo step", async () => {
		const h = await open();
		await pick(h.root, "s1");
		const before = JSON.stringify(h.ed.debugState().deck);
		copyOut(h.root);
		expect(JSON.stringify(h.ed.debugState().deck)).toBe(before);
		h.ed.undo();
		expect(JSON.stringify(h.ed.debugState().deck)).toBe(before);
	});

	it("K22 with nothing selected copy writes nothing and is left to the browser", async () => {
		const h = await open();
		const { text, e } = copyOut(h.root);
		expect(text).toBe("");
		expect(e.defaultPrevented).toBe(false);
	});

	it("K22 while text is edited copy is left to the text", async () => {
		const h = await open();
		await dbl(h.root, "t1");
		expect(h.ed.editing).toBe("t1");
		const { text, e } = copyOut(h.root);
		expect(text).toBe("");
		expect(e.defaultPrevented).toBe(false);
	});

	it("K22 copy inside an input field of the panel is left to the field", async () => {
		const h = await open();
		await pick(h.root, "s1");
		const input = h.root.ownerDocument.createElement("input");
		h.root.appendChild(input);
		const e = clipEvent("copy");
		input.dispatchEvent(e);
		expect(e.clipboardData.getData("text/plain")).toBe("");
		expect(e.defaultPrevented).toBe(false);
	});
});

describe("K22 cut", () => {
	it("K22 cut writes the elements, removes them and clears the selection", async () => {
		const h = await open();
		await pick(h.root, "s1");
		h.ed.setSelection(["s1", "l1"]);
		const { text, e } = copyOut(h.root, "cut");
		expect(e.defaultPrevented).toBe(true);
		expect(parsed(text).elements.map((x) => x.id)).toEqual(["s1", "l1"]);
		expect(ids(h.ed)).not.toContain("s1");
		expect(ids(h.ed)).not.toContain("l1");
		expect(h.ed.selIds).toEqual([]);
	});

	it("K22 cut is one undo step", async () => {
		const h = await open();
		await pick(h.root, "s1");
		h.ed.setSelection(["s1", "l1"]);
		copyOut(h.root, "cut");
		h.ed.undo();
		await tick();
		expect(ids(h.ed)).toEqual(["t1", "s1", "s2", "l1", "tb1", "gm1", "gm2"]);
	});

	it("K22 with nothing selected cut does nothing", async () => {
		const h = await open();
		const { text, e } = copyOut(h.root, "cut");
		expect(text).toBe("");
		expect(e.defaultPrevented).toBe(false);
		expect(els(h.ed)).toHaveLength(7);
	});

	it("K22 while text is edited cut is left to the text", async () => {
		const h = await open();
		await dbl(h.root, "t1");
		const { e } = copyOut(h.root, "cut");
		expect(e.defaultPrevented).toBe(false);
		expect(ids(h.ed)).toContain("t1");
	});
});

describe("K22 paste on the same page", () => {
	it("K22 a pasted copy has a new id, sits 16 px right and down, on top, and is selected", async () => {
		const h = await open();
		await pick(h.root, "t1");
		const { text } = copyOut(h.root);
		const e = await pasteIn(h.root, text);
		expect(e.defaultPrevented).toBe(true);
		expect(els(h.ed)).toHaveLength(8);
		const copy = last(h.ed);
		expect(copy.id).not.toBe("t1");
		expect(at(copy)).toEqual([116, 96]);
		expect(copy).toMatchObject({ type: "text", w: 300, h: 60 });
		expect(h.ed.selIds).toEqual([String(copy.id)]);
		expect(at(el(h.ed, "t1"))).toEqual([100, 80]);
	});

	it("K22 a rotated shape with text keeps its angle and its text", async () => {
		const h = await open();
		await pick(h.root, "s2");
		await pasteIn(h.root, copyOut(h.root).text);
		expect(last(h.ed)).toMatchObject({ rot: 30, shape: "roundRect", paras: el(h.ed, "s2").paras });
	});

	it("K22 two copied elements are both pasted, both offset, both selected", async () => {
		const h = await open();
		h.ed.setSelection(["t1", "s1"]);
		await pasteIn(h.root, copyOut(h.root).text);
		const [a, b] = els(h.ed).slice(-2) as [Rec, Rec];
		expect([at(a), at(b)]).toEqual([[116, 96], [576, 106]]);
		expect(h.ed.selIds).toEqual([String(a.id), String(b.id)]);
	});

	it("K22 a table, a picture-less line and a shape are pasted with all their content", async () => {
		const h = await open();
		h.ed.setSelection(["tb1", "l1"]);
		await pasteIn(h.root, copyOut(h.root).text);
		const [a, b] = els(h.ed).slice(-2) as [Rec, Rec];
		expect(a).toMatchObject({ type: "table", colW: [60, 60], rowH: [24, 24] });
		expect(a.cells).toEqual(el(h.ed, "tb1").cells);
		expect(b).toMatchObject({ shape: "line", lineColor: "333333", linePt: 2 });
	});

	it("K22 pasting twice stacks both copies 16 px away from the original", async () => {
		const h = await open();
		await pick(h.root, "s1");
		const { text } = copyOut(h.root);
		await pasteIn(h.root, text);
		await pasteIn(h.root, text);
		const [a, b] = els(h.ed).slice(-2) as [Rec, Rec];
		expect([at(a), at(b)]).toEqual([[576, 106], [576, 106]]);
		expect(a.id).not.toBe(b.id);
	});

	it("K22 cut and paste on the same page puts the element back in place with a new id", async () => {
		const h = await open();
		await pick(h.root, "t1");
		const { text } = copyOut(h.root, "cut");
		await pasteIn(h.root, text);
		expect(at(last(h.ed))).toEqual([100, 80]);
		expect(last(h.ed).id).not.toBe("t1");
		expect(ids(h.ed)).not.toContain("t1");
	});

	it("K22 a paste is one undo step", async () => {
		const h = await open();
		await pick(h.root, "t1");
		await pasteIn(h.root, copyOut(h.root).text);
		h.ed.undo();
		await tick();
		expect(els(h.ed)).toHaveLength(7);
		expect(h.ed.selIds).toEqual(["t1"]);
	});
});

describe("K22 paste on another page", () => {
	it("K22 on an empty page the copy keeps its position and has a new id", async () => {
		const h = await open();
		await pick(h.root, "s1");
		const { text } = copyOut(h.root);
		await page(h, 3);
		await pasteIn(h.root, text);
		expect(els(h.ed)).toHaveLength(1);
		expect(at(last(h.ed))).toEqual([560, 90]);
		expect(last(h.ed).id).not.toBe("s1");
		expect(h.ed.selIds).toEqual([String(last(h.ed).id)]);
	});

	it("K22 a second paste on the empty page is offset: the first copy is now at that spot", async () => {
		const h = await open();
		await pick(h.root, "s1");
		const { text } = copyOut(h.root);
		await page(h, 3);
		await pasteIn(h.root, text);
		await pasteIn(h.root, text);
		expect(els(h.ed).map(at)).toEqual([[560, 90], [576, 106]]);
	});

	it("K22 a same-type element at the same spot on that page offsets by 16", async () => {
		const h = await open();
		await pick(h.root, "t1");
		const { text } = copyOut(h.root);
		await page(h, 2);
		await pasteIn(h.root, text);
		expect(at(last(h.ed))).toEqual([116, 96]);
	});

	it("K22 an element of another type at the same spot does not offset", async () => {
		const h = await open();
		await pick(h.root, "s1");
		const { text } = copyOut(h.root);
		await page(h, 2);
		await pasteIn(h.root, text);
		expect(at(last(h.ed))).toEqual([560, 90]);
	});

	it("K22 a cut element pasted on another page leaves the first page without it", async () => {
		const h = await open();
		await pick(h.root, "t1");
		const { text } = copyOut(h.root, "cut");
		await page(h, 2);
		await pasteIn(h.root, text);
		h.ed.openPage("p1");
		await tick();
		expect(ids(h.ed)).not.toContain("t1");
	});
});

describe("K22 groups", () => {
	it("K22 a copied group member is pasted with a new group id, not the old one", async () => {
		const h = await open();
		await pick(h.root, "gm1");
		expect(h.ed.selIds).toEqual(["gm1", "gm2"]);
		await pasteIn(h.root, copyOut(h.root).text);
		const [a, b] = els(h.ed).slice(-2) as [Rec, Rec];
		expect(a.groupId).toBeDefined();
		expect(a.groupId).not.toBe("grp1");
		expect(b.groupId).toBe(a.groupId);
	});

	it("K22 pasting a group twice makes two different new groups", async () => {
		const h = await open();
		await pick(h.root, "gm2");
		const { text } = copyOut(h.root);
		await pasteIn(h.root, text);
		await pasteIn(h.root, text);
		const list = els(h.ed).slice(-4);
		expect(new Set(list.map((e) => e.groupId)).size).toBe(2);
		expect(list[0]?.groupId).toBe(list[1]?.groupId);
		expect(list[2]?.groupId).toBe(list[3]?.groupId);
	});

	it("K22 a cut group pasted back keeps together under a new group id", async () => {
		const h = await open();
		await pick(h.root, "gm1");
		await pasteIn(h.root, copyOut(h.root, "cut").text);
		const [a, b] = els(h.ed).slice(-2) as [Rec, Rec];
		expect([at(a), at(b)]).toEqual([[100, 240], [280, 240]]);
		expect(a.groupId).not.toBe("grp1");
		expect(b.groupId).toBe(a.groupId);
	});
});

describe("K22 pasting what somebody else wrote", () => {
	it("K22 a single element object written by hand is pasted as a new element", async () => {
		const h = await open();
		const e = await pasteIn(h.root, JSON.stringify(ELLIPSE));
		expect(e.defaultPrevented).toBe(true);
		expect(last(h.ed)).toMatchObject({ type: "shape", shape: "ellipse", x: 300, y: 520 });
		expect(last(h.ed).id).not.toBe("foreign-1");
	});

	it("K22 an object with an elements list and no pages is pasted as its elements", async () => {
		const h = await open();
		await pasteIn(h.root, JSON.stringify({ elements: [ELLIPSE, { ...ELLIPSE, id: "foreign-2", x: 500, shape: "rect" }] }));
		expect(els(h.ed).slice(-2).map((e) => e.shape)).toEqual(["ellipse", "rect"]);
	});

	it("K22 plain text, unknown element types and a whole deck are not pasted and not taken", async () => {
		const h = await open();
		for (const t of ["hello", wrap([{ type: "weird", x: 1, y: 1 }]), JSON.stringify({ pages: [{ id: "q", elements: [ELLIPSE] }], elements: [ELLIPSE] })]) {
			const e = await pasteIn(h.root, t);
			expect(e.defaultPrevented, t).toBe(false);
		}
		expect(els(h.ed)).toHaveLength(7);
	});

	it("K22 the pasted element goes through normalization: bad values are repaired", async () => {
		const h = await open();
		await pasteIn(h.root, wrap([{ id: "bad id!", type: "shape", shape: "rect", x: 10.6, y: "20", w: 100, h: 50, opacity: 150, hidden: 0 }]));
		const e = last(h.ed);
		expect([e.x, e.y]).toEqual([11, 20]);
		expect(e).not.toHaveProperty("opacity");
		expect(e).not.toHaveProperty("hidden");
		expect(String(e.id)).toMatch(/^[A-Za-z0-9_-]+$/);
	});

	it("K22 a pasted element the deck cannot hold is refused with a message and leaves no trace", async () => {
		const h = await open();
		const before = JSON.stringify(h.ed.debugState().deck);
		const e = await pasteIn(h.root, wrap([{ id: "i1", type: "image", x: 1, y: 1, w: 10, h: 10 }]));
		expect(e.defaultPrevented).toBe(true);
		expect(JSON.stringify(h.ed.debugState().deck)).toBe(before);
		expect(h.notices).toHaveLength(1);
		h.ed.undo();
		expect(JSON.stringify(h.ed.debugState().deck)).toBe(before);
	});

	it("K22 the text of the clipboard is never put into the deck as it is", async () => {
		const h = await open();
		const src: Rec = { ...ELLIPSE, extra: { a: 1 } };
		await pasteIn(h.root, JSON.stringify(src));
		expect(last(h.ed)).not.toBe(src);
		expect(src.id).toBe("foreign-1");
	});
});

describe("K22 when a paste is not for the elements", () => {
	it("K22 while text is edited the paste is left to the text", async () => {
		const h = await open();
		await dbl(h.root, "t1");
		const e = await pasteIn(h.root, wrap([ELLIPSE]));
		expect(e.defaultPrevented).toBe(false);
		expect(els(h.ed)).toHaveLength(7);
	});

	it("K22 a paste into an input field of the panel is left to the field", async () => {
		const h = await open();
		const input = h.root.ownerDocument.createElement("input");
		h.root.appendChild(input);
		const e = await pasteIn(h.root, wrap([ELLIPSE]), input);
		expect(e.defaultPrevented).toBe(false);
		expect(els(h.ed)).toHaveLength(7);
	});

	it("K22 a paste that something else already took is not pasted again", async () => {
		const h = await open();
		const e = clipEvent("paste", { "text/plain": wrap([ELLIPSE]) });
		e.preventDefault();
		h.root.dispatchEvent(e);
		await tick();
		expect(els(h.ed)).toHaveLength(7);
	});

	it("K22 elements on the clipboard win over a picture that comes with them, and the picture is not added too", async () => {
		const h = await open();
		const e = clipEvent("paste", { "text/plain": wrap([ELLIPSE]) });
		const file = new File(["400x200"], "a.png", { type: "image/png" });
		Object.assign(e.clipboardData, { files: [file], items: [{ kind: "file", type: "image/png", getAsFile: () => file }] });
		h.root.dispatchEvent(e);
		await new Promise((r) => setTimeout(r, 150));
		expect(els(h.ed)).toHaveLength(8);
	});
});

describe("K22 the keys", () => {
	const key = (k: string, init: KeyboardEventInit = {}) => new KeyboardEvent("keydown", { key: k, cancelable: true, ...init });

	it("K22 Mod+C, Mod+X and Mod+V are not taken by handleKey, so the browser's own copy, cut and paste events come", async () => {
		const h = await open();
		await pick(h.root, "s1");
		for (const init of [{ metaKey: true }, { ctrlKey: true }]) {
			for (const k of ["c", "x", "v", "C"]) {
				const e = key(k, init);
				expect(h.ed.handleKey(e), `${k} ${Object.keys(init).join()}`).toBe(false);
				expect(e.defaultPrevented).toBe(false);
			}
		}
		expect(els(h.ed)).toHaveLength(7);
	});

	it("K22 the editor root can hold the focus that these events need", async () => {
		const h = await open();
		expect(h.root.tabIndex).toBe(-1);
	});
});
