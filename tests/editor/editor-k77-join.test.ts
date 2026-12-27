// @vitest-environment happy-dom
/* K77: Backspace at the start of a paragraph and Delete at the end of one join it to its neighbour, bullets or not,
 * and the paragraph in front gives the format. A browser asks with beforeinput before it deletes. */
import { describe, expect, it } from "vitest";
import { cellEdit, cleanUp, dblCell, editRoot, open, select, shownText } from "./cell-edit-helpers";
import { bullet, cleanUpBlocks, editing, input, para, setRange, tick } from "./text-block-helpers";

cleanUpBlocks();
cleanUp();

const BACK = "deleteContentBackward";
const FORWARD = "deleteContentForward";
const selOf = (h: Awaited<ReturnType<typeof editing>>) => h.ed.debugState().textSel;

describe("K77 joining two paragraphs", () => {
	it.each([[BACK, 1, 0], [FORWARD, 0, 3], ["deleteWordBackward", 1, 0], ["deleteSoftLineBackward", 1, 0], ["deleteWordForward", 0, 3]])("K77 %s between two bullets makes one, and no character is lost", async (kind, p, o) => {
		const h = await editing([bullet("abc", {}, { bold: true }), bullet("de"), bullet("fg")]);
		h.caret(p, o);
		expect(h.deletes(kind)).toBe(false);
		await tick();
		expect(h.texts()).toEqual(["abcde", "fg"]);
		expect(h.elParas()[0]?.runs.map((r) => [r.text, r.bold])).toEqual([["abc", true], ["de", false]]);
		expect(selOf(h)).toEqual({ p0: 0, o0: 3, p1: 0, o1: 3 });
		h.type("X");
		expect(h.texts()).toEqual(["abcXde", "fg"]);
	});

	it("K77 the paragraph in front gives the bullet, its level and the alignment", async () => {
		const deep = { bullet: { type: "number", level: 2 }, align: "right" };
		const cases = [
			[para("a", deep), bullet("b")],
			[para("a", { align: "center" }), bullet("b")],
			[bullet("a"), para("b", { align: "right" })],
			[para("", deep), para("b", { align: "center" })],
		];
		for (const [i, paras] of cases.entries()) {
			const h = await editing(paras);
			const front = { align: h.elParas()[0]?.align, bullet: h.elParas()[0]?.bullet };
			h.caret(1, 0);
			h.deletes(BACK);
			await tick();
			expect(h.elParas(), String(i)).toHaveLength(1);
			expect({ align: h.elParas()[0]?.align, bullet: h.elParas()[0]?.bullet }, String(i)).toEqual(front);
			expect(h.texts()).toEqual([i === 3 ? "b" : "ab"]);
		}
	});

	it("K77 an empty paragraph goes, whichever side it is on", async () => {
		const h = await editing([bullet("a"), bullet(""), bullet("b")]);
		h.caret(1, 0);
		h.deletes(BACK);
		await tick();
		expect(h.texts()).toEqual(["a", "b"]);
		expect(selOf(h)).toEqual({ p0: 0, o0: 1, p1: 0, o1: 1 });
		const f = await editing([bullet(""), bullet("b")]);
		f.caret(0, 0);
		f.deletes(FORWARD);
		await tick();
		expect(f.texts()).toEqual(["b"]);
	});

	it("K77 before the first paragraph and behind the last there is nothing to delete", async () => {
		const h = await editing([bullet("a"), bullet("b")]);
		const shown = h.area().innerHTML;
		h.caret(0, 0);
		expect(h.deletes(BACK)).toBe(false);
		h.caret(1, 1);
		expect(h.deletes(FORWARD)).toBe(false);
		await tick();
		expect(h.texts()).toEqual(["a", "b"]);
		expect(h.area().innerHTML).toBe(shown);
	});

	it("K77 inside a paragraph, with text selected and under an input method the browser deletes", async () => {
		const h = await editing([bullet("abc"), bullet("de")]);
		h.caret(1, 1);
		expect(h.deletes(BACK)).toBe(true);
		expect(h.deletes(FORWARD)).toBe(true);
		setRange(h.textOf(0), 3, h.textOf(1), 1);
		expect(h.deletes(BACK)).toBe(true);
		h.caret(1, 0);
		h.area().dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
		expect(h.deletes(BACK)).toBe(true);
	});
});

describe("K77 the bullet on screen", () => {
	/* A bullet that is a piece of the text has places for a caret beside it and in it: Home went there, and then
	   neither a letter nor Backspace did anything. */
	it("K77 is drawn by the style sheet while edited, in the look it had", async () => {
		const h = await editing([para("a", { bullet: { type: "number" } }, { sizePt: 30, color: "C00000" }), para("b")]);
		const [a, b] = h.lines() as [HTMLElement, HTMLElement];
		expect(a.dataset.bullet).toBe("1.");
		const mark = a.querySelector<HTMLElement>("span[data-mk]") as HTMLElement;
		expect(a.style.getPropertyValue("--dje-bullet-size")).toBe(mark.style.fontSize);
		expect(a.style.getPropertyValue("--dje-bullet-color")).toBe(mark.style.color);
		expect(a.style.getPropertyValue("--dje-bullet-width")).toBe(mark.style.minWidth);
		/* A display of its own would keep the span on screen beside the drawn bullet. */
		expect(mark.style.display).toBe("");
		expect(b.dataset.bullet).toBeUndefined();
	});
});

describe("K77 undo while the text is edited", () => {
	const z = async (h: Awaited<ReturnType<typeof editing>>, shiftKey = false) => {
		const used = h.ed.handleKey(new KeyboardEvent("keydown", { key: "z", metaKey: true, shiftKey, cancelable: true }));
		await tick();
		return used;
	};

	it("K77 one undo takes a join back and one redo makes it again, still editing", async () => {
		const h = await editing([bullet("abc"), para("de", { align: "right" })]);
		h.caret(1, 0);
		h.deletes(BACK);
		await tick();
		expect(await z(h)).toBe(true);
		expect(h.texts()).toEqual(["abc", "de"]);
		expect(h.elParas()[1]).toMatchObject({ align: "right" });
		expect(h.elParas()[1]?.bullet).toBeUndefined();
		expect(h.ed.debugState().editing).toBe("t1");
		expect(selOf(h)).toEqual({ p0: 1, o0: 0, p1: 1, o1: 0 });
		expect(await z(h, true)).toBe(true);
		expect(h.texts()).toEqual(["abcde"]);
		expect(selOf(h)).toEqual({ p0: 0, o0: 3, p1: 0, o1: 3 });
	});

	it("K77 one undo takes a Return back, and the text typed before it goes after that", async () => {
		const h = await editing([para("abc")]);
		h.caret(0, 3);
		h.type("de");
		await h.enter();
		h.type("X");
		await z(h); // happy-dom has no undo of its own: the text typed since the Return goes in one step
		expect(h.texts()).toEqual(["abcde", ""]);
		await z(h);
		expect(h.texts()).toEqual(["abcde"]);
		await z(h);
		expect(h.texts()).toEqual(["abc"]);
		expect(await z(h)).toBe(false);
		for (const want of [["abcde"], ["abcde", ""], ["abcde", "X"]]) {
			await z(h, true);
			expect(h.texts()).toEqual(want);
		}
		expect(await z(h, true)).toBe(false);
	});

	it("K77 a Return in an empty box goes back too", async () => {
		const h = await editing([para("")]);
		h.caret(0, 0);
		await h.enter();
		expect(h.texts()).toEqual(["", ""]);
		expect(await z(h)).toBe(true);
		expect(h.texts()).toEqual([""]);
		expect(await z(h, true)).toBe(true);
		expect(h.texts()).toEqual(["", ""]);
	});

	it("K77 what is typed after an undo ends the redo", async () => {
		const h = await editing([para("abc")]);
		h.caret(0, 1);
		await h.enter();
		await z(h);
		h.type("Q");
		expect(h.texts()).toEqual(["aQbc"]);
		expect(await z(h, true)).toBe(false);
		expect(h.texts()).toEqual(["aQbc"]);
	});

	it("K77 a format, a Return and a join go back one at a time", async () => {
		const h = await editing([para("abc"), para("de")]);
		h.caret(0, 1);
		await h.enter();
		setRange(h.textOf(0), 0, h.textOf(0), 1);
		h.ed.handleSelectionChange();
		h.ed.handleKey(new KeyboardEvent("keydown", { key: "b", metaKey: true, cancelable: true }));
		await tick();
		h.caret(2, 0);
		h.deletes(BACK);
		await tick();
		expect(h.texts()).toEqual(["a", "bcde"]);
		await z(h);
		expect(h.texts()).toEqual(["a", "bc", "de"]);
		expect(h.elParas()[0]?.runs[0]?.bold).toBe(true);
		await z(h);
		expect(h.elParas()[0]?.runs[0]?.bold).toBe(false);
		expect(h.texts()).toEqual(["a", "bc", "de"]);
		await z(h);
		expect(h.texts()).toEqual(["abc", "de"]);
	});

	it("K77 after Escape one undo gives the text as it was before the editing", async () => {
		const h = await editing([bullet("abc"), bullet("de")]);
		h.caret(1, 0);
		h.deletes(BACK);
		await tick();
		h.caret(0, 1);
		await h.enter();
		h.area().dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
		await tick();
		expect(h.texts()).toEqual(["a", "bcde"]);
		h.ed.undo();
		expect(h.texts()).toEqual(["abc", "de"]);
	});

	it("K77 the redo button is lit when there is something to redo", async () => {
		const h = await editing([para("abc")]);
		const redo = h.root.querySelector<HTMLButtonElement>('[data-role="tb-redo"]') as HTMLButtonElement;
		h.caret(0, 1);
		await h.enter();
		expect(redo.disabled).toBe(true);
		h.root.querySelector<HTMLButtonElement>('[data-role="tb-undo"]')?.click();
		await tick();
		expect(h.texts()).toEqual(["abc"]);
		expect(redo.disabled).toBe(false);
		redo.click();
		await tick();
		expect(h.texts()).toEqual(["a", "bc"]);
		expect(redo.disabled).toBe(true);
	});
});

describe("K77 in a table cell", () => {
	/* A cell is one paragraph; its lines are parted by a character, which the browser deletes like any other. */
	it("K77 deleting the break between two lines is left to the browser, and joins them", async () => {
		const { ed, root } = await open();
		await dblCell(root, ed, "tr", 2, 0);
		const area = editRoot(root) as HTMLElement;
		select(ed, area, 9);
		expect(area.dispatchEvent(new InputEvent("beforeinput", { bubbles: true, cancelable: true, inputType: BACK }))).toBe(true);
		const t = area.querySelector("[data-r]")?.firstChild as Text;
		t.deleteData(8, 1);
		input(area, { inputType: BACK });
		select(ed, area, 8);
		expect(shownText(area)).toBe("line oneline two");
		expect(cellEdit(ed)?.sel).toEqual({ o0: 8, o1: 8 });
	});
});
