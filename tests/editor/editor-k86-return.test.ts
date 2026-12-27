// @vitest-environment happy-dom
/* K86: every Return starts a paragraph: with only the break between two paragraphs selected, and in a box that has no
 * text yet. What the browser does to the page is what Chrome does (measured December 2026). */
import { describe, expect, it } from "vitest";
import { bullet, cleanUpBlocks, editing, input, para, setRange, tick, type Rec } from "./text-block-helpers";

cleanUpBlocks();

type H = Awaited<ReturnType<typeof editing>>;
const selOf = (h: H) => h.ed.debugState().textSel;
const at = (p: number, o: number) => ({ p0: p, o0: o, p1: p, o1: o });

const selectBreak = (h: H, p: number): void => {
	const front = h.texts()[p] ?? "";
	const behind = h.texts()[p + 1] ?? "";
	setRange(front ? h.textOf(p) : (h.lines()[p] as Node), front.length, behind ? h.textOf(p + 1) : (h.lines()[p + 1]), 0);
	h.ed.handleSelectionChange();
};

/** The browser empties paragraph `p` and puts a <br> of its own in. */
const emptied = (h: H, p: number): void => {
	expect(h.deletes("deleteContentBackward")).toBe(true);
	(h.lines()[p] as HTMLElement).replaceChildren(document.createElement("br"));
	setRange(h.lines()[p] as Node, 0);
	input(h.area(), { inputType: "deleteContentBackward" });
	h.ed.handleSelectionChange();
};

describe("K86 only the break between two paragraphs is selected", () => {
	const PAIRS: [string, Rec[]][] = [
		["text on both sides", [para("abc"), para("de")]],
		["bullets", [bullet("abc"), bullet("de")]],
		["an empty paragraph behind", [para("abc"), para("")]],
		["an empty paragraph in front", [para(""), para("de")]],
	];
	it.each(PAIRS)("K86 a Return takes its place and the caret goes behind it: %s", async (_what, paras) => {
		const h = await editing(paras);
		const before = h.texts();
		selectBreak(h, 0);
		await h.enter();
		expect(h.texts()).toEqual(before);
		expect(selOf(h)).toEqual(at(1, 0));
		const s = document.getSelection() as Selection;
		expect(s.isCollapsed).toBe(true);
		expect((h.lines()[1] as HTMLElement).contains(s.anchorNode)).toBe(true);
	});

	it("K86 what is typed next goes to the second paragraph, and the next Return adds one", async () => {
		const h = await editing([para("abc"), para("de")]);
		selectBreak(h, 0);
		await h.enter();
		await h.enter();
		expect(h.texts()).toEqual(["abc", "", "de"]);
		h.type("X");
		expect(h.texts()).toEqual(["abc", "", "Xde"]);
	});
});

describe("K86 a box without text", () => {
	it.each([["t1"], ["s1"]])("K86 every Return adds a paragraph (%s)", async (id) => {
		const h = await editing([para("")], id);
		h.caret(0, 0);
		for (let n = 2; n <= 5; n++) {
			await h.enter();
			expect(h.texts()).toEqual(Array.from({ length: n }, () => ""));
			expect(h.lines()).toHaveLength(n);
			expect(selOf(h)).toEqual(at(n - 1, 0));
		}
		h.type("x");
		expect(h.texts()).toEqual(["", "", "", "", "x"]);
	});

	it("K86 the paragraphs are still there after the edit ends, and keep their format", async () => {
		const h = await editing([bullet("", { align: "right" }, { sizePt: 30 })]);
		h.caret(0, 0);
		await h.enter();
		await h.enter();
		h.ed.setSelection([]);
		await tick();
		const paras = (h.ed.elements().find((e) => e.id === "t1") as unknown as { paras: (Rec & { runs: Rec[] })[] }).paras;
		expect(paras).toHaveLength(3);
		for (const p of paras) expect(p).toMatchObject({ align: "right", bullet: { type: "bullet" }, runs: [{ text: "", sizePt: 30 }] });
	});

	it("K86 undo takes the Returns back one by one, and redo brings them back", async () => {
		const h = await editing([para("")]);
		h.caret(0, 0);
		for (let i = 0; i < 3; i++) await h.enter();
		for (const [i, n] of [3, 2, 1, 2, 3, 4].entries()) {
			h.ed.handleKey(new KeyboardEvent("keydown", { key: "z", metaKey: true, shiftKey: i > 2, cancelable: true }));
			await tick();
			expect(h.texts()).toHaveLength(n);
		}
	});

	it("K86 Backspace takes one empty paragraph away", async () => {
		const h = await editing([para("")]);
		h.caret(0, 0);
		await h.enter();
		await h.enter();
		h.caret(2, 0);
		h.deletes("deleteContentBackward");
		await tick();
		expect(h.texts()).toEqual(["", ""]);
	});
});

describe("K86 a box that has lost its text", () => {
	it("K86 deleting the last letter leaves the other empty paragraphs, and Return adds one", async () => {
		const h = await editing([para("x"), para(""), para("")]);
		h.caret(0, 1);
		emptied(h, 0);
		expect(h.texts()).toEqual(["", "", ""]);
		await h.enter();
		expect(h.texts()).toEqual(["", "", "", ""]);
		expect(selOf(h)).toEqual(at(1, 0));
	});

	it("K86 deleting a selection over several paragraphs leaves one, also when the browser keeps two", async () => {
		const h = await editing([para("abc"), para("de")]);
		setRange(h.textOf(0), 0, h.textOf(1), 2);
		h.ed.handleSelectionChange();
		expect(h.deletes("deleteContentBackward")).toBe(true);
		for (const l of h.lines()) l.replaceChildren(document.createElement("br"));
		setRange(h.lines()[0] as Node, 0);
		input(h.area(), { inputType: "deleteContentBackward" });
		expect(h.texts()).toEqual([""]);
	});
});
