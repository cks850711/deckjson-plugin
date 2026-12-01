import { describe, expect, it } from "vitest";
import { CLIPBOARD_FORMAT, PASTE_OFFSET, elementsFromClipboard, elementsToClipboard, pastedCopies, pasteClashes } from "../../src/core/model/clipboard";
import type { PageElement } from "../../src/core/model/types";

type Rec = Record<string, unknown>;
const as = (o: Rec): PageElement => o as unknown as PageElement;
const rec = (o: PageElement): Rec => o as unknown as Rec;

const rect = (id: string, x: number, y: number, extra: Rec = {}): PageElement => as({ id, type: "shape", shape: "rect", x, y, w: 100, h: 60, ...extra });
const text = (id: string, x: number, y: number): PageElement => as({ id, type: "text", x, y, w: 200, h: 40, paras: [{ runs: [{ text: "A" }] }] });

describe("K22 what goes on the clipboard", () => {
	it("K22 the elements are written under the deckjson-elements format name", () => {
		const out = JSON.parse(elementsToClipboard([rect("a", 1, 2), text("b", 3, 4)])) as Rec;
		expect(out.format).toBe("deckjson-elements");
		expect(CLIPBOARD_FORMAT).toBe("deckjson-elements");
		expect((out.elements as Rec[]).map((e) => e.id)).toEqual(["a", "b"]);
	});

	it("K22 the text is the elements in full, with nothing left out", () => {
		const el = rect("a", 1, 2, { fill: "112233", groupId: "g1", rot: 30, paras: [{ runs: [{ text: "Hi", bold: true }] }] });
		const back = (JSON.parse(elementsToClipboard([el])) as { elements: Rec[] }).elements[0];
		expect(back).toEqual(rec(el));
	});
});

describe("K22 reading what was pasted", () => {
	const ELLIPSE = { id: "x", type: "shape", shape: "ellipse", x: 300, y: 520, w: 120, h: 80 };

	it("K22 the format written by copy is read back", () => {
		const els = elementsFromClipboard(elementsToClipboard([rect("a", 1, 2), text("b", 3, 4)]));
		expect(els?.map((e) => e.id)).toEqual(["a", "b"]);
	});

	it("K22 an object with an elements list and no pages is read as that list", () => {
		expect(elementsFromClipboard(JSON.stringify({ elements: [ELLIPSE] }))?.map((e) => e.id)).toEqual(["x"]);
	});

	it("K22 an object that has both elements and pages is a whole deck, not elements", () => {
		expect(elementsFromClipboard(JSON.stringify({ pages: [], elements: [ELLIPSE] }))).toBeNull();
	});

	it("K22 a single element object (a type and an x) is read as one element", () => {
		expect(elementsFromClipboard(JSON.stringify(ELLIPSE))?.map((e) => e.id)).toEqual(["x"]);
		expect(elementsFromClipboard(JSON.stringify({ type: "shape", y: 3 }))).toBeNull();
	});

	it("K22 plain text, broken JSON, arrays, numbers and empty input are not elements", () => {
		for (const t of ["hello", "", "{broken", "[1,2]", "12", "null", "{}", '{"elements":"no"}']) expect(elementsFromClipboard(t), t).toBeNull();
		expect(elementsFromClipboard(null)).toBeNull();
		expect(elementsFromClipboard(undefined)).toBeNull();
	});

	it("K22 only text, table, image, shape, chart and video elements are kept", () => {
		const types = ["text", "table", "image", "shape", "chart", "video"];
		const ok = elementsFromClipboard(JSON.stringify({ elements: types.map((type, i) => ({ id: `e${String(i)}`, type, x: i, y: 0 })) }));
		expect(ok).toHaveLength(6);
		const mixed = elementsFromClipboard(JSON.stringify({ elements: [{ type: "weird", x: 1 }, ELLIPSE, null, 5, "s", { type: "constructor" }, { type: ["shape"] }] }));
		expect(mixed?.map((e) => e.id)).toEqual(["x"]);
	});

	it("K22 a list with nothing usable in it is not elements", () => {
		expect(elementsFromClipboard(JSON.stringify({ format: CLIPBOARD_FORMAT, elements: [{ type: "weird", x: 1, y: 1 }] }))).toBeNull();
		expect(elementsFromClipboard(JSON.stringify({ format: CLIPBOARD_FORMAT, elements: [] }))).toBeNull();
	});
});

describe("K22 the 16 px offset", () => {
	it("K22 the offset is 16", () => {
		expect(PASTE_OFFSET).toBe(16);
	});

	it("K22 an element of the same type at the same x and y clashes", () => {
		expect(pasteClashes([text("a", 100, 80)], [text("b", 100, 80)])).toBe(true);
	});

	it("K22 a different type, x or y does not clash", () => {
		expect(pasteClashes([rect("a", 100, 80)], [text("b", 100, 80)])).toBe(false);
		expect(pasteClashes([text("a", 101, 80)], [text("b", 100, 80)])).toBe(false);
		expect(pasteClashes([text("a", 100, 81)], [text("b", 100, 80)])).toBe(false);
		expect(pasteClashes([], [text("b", 100, 80)])).toBe(false);
	});

	it("K22 the kind of shape does not matter, only the type", () => {
		expect(pasteClashes([rect("a", 860, 100)], [as({ id: "b", type: "shape", shape: "ellipse", x: 860, y: 100 })])).toBe(true);
	});

	it("K22 one clash anywhere among the pasted elements is enough", () => {
		expect(pasteClashes([text("a", 100, 80)], [rect("p", 0, 0), text("q", 100, 80)])).toBe(true);
	});
});

describe("K22 the copies that are pasted", () => {
	const gen = () => {
		let e = 0;
		let g = 0;
		return { newId: () => `new-e${String(++e)}`, newGroupId: () => `new-g${String(++g)}` };
	};

	it("K22 every copy has a new id and keeps everything else", () => {
		const src = rect("a", 10, 20, { fill: "112233", rot: 30 });
		const [cp] = pastedCopies([src], 0, gen());
		expect(cp).toEqual({ ...rec(src), id: "new-e1" });
		expect(cp).not.toBe(src);
	});

	it("K22 the copies are moved by the offset, a missing x or y counts as 0", () => {
		const out = pastedCopies([rect("a", 10, 20), as({ id: "b", type: "text" })], 16, gen());
		expect(out.map((e) => [rec(e).x, rec(e).y])).toEqual([[26, 36], [16, 16]]);
	});

	it("K22 members of one group share one new group id, another group gets its own", () => {
		const out = pastedCopies([rect("a", 0, 0, { groupId: "g1" }), rect("b", 0, 0, { groupId: "g1" }), rect("c", 0, 0, { groupId: "g2" }), rect("d", 0, 0)], 0, gen());
		expect(out.map((e) => rec(e).groupId)).toEqual(["new-g1", "new-g1", "new-g2", undefined]);
	});

	it("K22 a pasted copy never shares nested data with its source", () => {
		const run = { text: "Hi" };
		const src = rect("a", 0, 0, { paras: [{ runs: [run] }] });
		const [cp] = pastedCopies([src], 0, gen());
		const copied = ((rec(cp as PageElement).paras as { runs: Rec[] }[])[0] as { runs: Rec[] }).runs[0] as Rec;
		copied.text = "changed";
		expect(run.text).toBe("Hi");
	});
});
