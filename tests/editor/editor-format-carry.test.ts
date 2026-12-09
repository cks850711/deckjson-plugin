// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { cleanUpEditors, dbl, key, open, pick, pickColor, press, role, runs, select, setSize, tick } from "./format-helpers";
import { editRoot, fb, flag, on, typeAt, typed } from "./format-carry-helpers";

cleanUpEditors();

/* K42: a character format chosen while editing with only a caret changes nothing yet; what is typed
 * next takes the style, as in PowerPoint. happy-dom has no real typing, so typeAt() does what the
 * browser does: a character goes into the text node at the caret, the caret moves on, and an input
 * event follows. */

describe("a format with only a caret while editing", () => {
	it("K42 bold in the panel at a caret leaves what is typed alone and bolds what is typed next, put in at the caret", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		select(ed, r, 0, 5);
		await press("text-bold", root);
		expect(flag(ed, "t1", "bold")).toEqual([["Hello world", undefined]]);
		await typed(ed, root, "XY");
		expect(fb(ed, "t1", "bold")).toEqual([["Hello", false], ["XY", true], [" world", false]]);
		expect(ed.debugState().textSel).toEqual({ p0: 0, o0: 7, p1: 0, o1: 7 });
		expect(ed.debugState().editing).toBe("t1");
	});

	it("K42 the same with the key before typing, and the selection event arriving before the input event", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		select(ed, r, 0, 5);
		key(r, "b", { code: "KeyB", metaKey: true });
		await typed(ed, root, "XY", true);
		expect(fb(ed, "t1", "bold")).toEqual([["Hello", false], ["XY", true], [" world", false]]);
	});

	it("K42 italic and underline wait the same way, and Mod+I as well", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		select(ed, r, 0, 11);
		await press("text-italic", root);
		await press("text-underline", root);
		await typed(ed, root, "!");
		expect(pick(runs(ed, "t1"), "italic", "underline")[0]).toEqual([{ text: "Hello world", italic: false, underline: undefined }, { text: "!", italic: true, underline: true }]);
		const r2 = editRoot(root);
		select(ed, r2, 0, 3);
		key(r2, "i", { code: "KeyI", ctrlKey: true });
		await typed(ed, root, "-");
		expect(fb(ed, "t1", "italic")).toEqual([["Hel", false], ["-", true], ["lo world", false], ["!", true]]);
	});

	it("K42 a size from the panel at a caret leaves the typed text at its size and sizes what is typed next", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		select(ed, r, 0, 5);
		await setSize(root, "30");
		expect(flag(ed, "t1", "sizePt")).toEqual([["Hello world", 18]]);
		expect((role(root, "font-size") as HTMLInputElement).value).toBe("30");
		await typed(ed, root, "XY");
		expect(flag(ed, "t1", "sizePt")).toEqual([["Hello", 18], ["XY", 30], [" world", 18]]);
	});

	it("K42 a colour from the palette at a caret leaves the typed text its colour and colours what is typed next", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		select(ed, r, 0, 5);
		await pickColor(root, "E63946");
		expect(flag(ed, "t1", "color")).toEqual([["Hello world", undefined]]);
		await typed(ed, root, "XY");
		const c = flag(ed, "t1", "color");
		expect(c?.map((x) => x[0])).toEqual(["Hello", "XY", " world"]);
		expect(c?.[1]?.[1]).toBe("E63946");
		expect(c?.[0]?.[1]).not.toBe("E63946");
		expect(c?.[2]?.[1]).toBe(c?.[0]?.[1]);
	});

	it("K42 the panel shows the style that the next typed text will have, as soon as the format is chosen", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		select(ed, r, 0, 5);
		expect(on(root, "text-bold")).toBe(false);
		await press("text-bold", root);
		expect(on(root, "text-bold")).toBe(true);
		await press("text-bold", root);
		expect(on(root, "text-bold")).toBe(false);
		await press("text-italic", root);
		expect(on(root, "text-italic")).toBe(true);
		/* the caret moves on: the panel shows the character left of it again */
		select(ed, r, 0, 2);
		expect(on(root, "text-italic")).toBe(false);
	});

	it("K42 formats chosen one after another all apply to the text typed next, and typing on keeps them", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		select(ed, r, 0, 11);
		await press("text-bold", root);
		await setSize(root, "26");
		await typed(ed, root, "ABC");
		expect(pick(runs(ed, "t1"), "bold", "sizePt")[0]).toEqual([{ text: "Hello world", bold: false, sizePt: 18 }, { text: "ABC", bold: true, sizePt: 26 }]);
		expect(ed.debugState().textSel).toEqual({ p0: 0, o0: 14, p1: 0, o1: 14 });
	});

	it("K42 choosing bold twice leaves the typed text not bold", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		select(ed, r, 0, 5);
		await press("text-bold", root);
		await press("text-bold", root);
		await typed(ed, root, "X");
		expect(runs(ed, "t1").flat().some((x) => x.bold === true)).toBe(false);
		expect(runs(ed, "t1").map((p) => p.map((x) => x.text).join(""))).toEqual(["HelloX world"]);
	});

	it("K42 bold chosen inside a bold run takes the bold off what is typed there only", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t2");
		select(ed, r, 1, 9);
		expect(on(root, "text-bold")).toBe(true);
		key(r, "b", { code: "KeyB", metaKey: true });
		await typed(ed, root, "Q");
		expect(pick(runs(ed, "t2"), "bold")[1]).toEqual([{ text: "Second ", bold: false }, { text: "bo", bold: true }, { text: "Q", bold: false }, { text: "ld", bold: true }, { text: " tail", bold: false }]);
	});

	it("K42 a format chosen and not used leaves the deck as it was: no empty run, no undo step", async () => {
		/* The control: editing and leaving writes the read-back text (its defaults) whatever else is done. */
		const control = await open();
		const c = await dbl(control.root, "t1");
		key(c, "Escape");
		await tick();
		const before = JSON.stringify(control.ed.debugState().deck);
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		select(ed, r, 0, 5);
		await press("text-bold", root);
		await setSize(root, "40");
		await pickColor(root, "E63946");
		expect(ed.history.canUndo()).toBe(false);
		key(editRoot(root), "Escape");
		await tick();
		expect(ed.debugState().editing).toBeNull();
		expect(JSON.stringify(ed.debugState().deck)).toBe(before);
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K42 the same when the caret is clicked elsewhere and the editing is ended by leaving", async () => {
		const control = await open();
		const c = await dbl(control.root, "t1");
		select(control.ed, c, 0, 5);
		control.ed.setSelection([]);
		await tick();
		const before = JSON.stringify(control.ed.debugState().deck);
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		select(ed, r, 0, 5);
		key(r, "i", { code: "KeyI", metaKey: true });
		select(ed, r, 0, 9);
		ed.setSelection([]);
		await tick();
		expect(JSON.stringify(ed.debugState().deck)).toBe(before);
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K42 the caret moved elsewhere: what is typed there takes the style of the character at the caret, not the chosen one", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		select(ed, r, 0, 5);
		await press("text-bold", root);
		await setSize(root, "30");
		select(ed, r, 0, 8);
		expect(on(root, "text-bold")).toBe(false);
		await typed(ed, root, "Z");
		expect(runs(ed, "t1").flat().some((x) => x.bold === true || x.sizePt === 30)).toBe(false);
		expect(runs(ed, "t1").map((p) => p.map((x) => x.text).join(""))).toEqual(["Hello woZrld"]);
	});

	it("K42 the caret moved away and back to the same place keeps nothing: the next key press is the new choice", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		select(ed, r, 0, 5);
		await press("text-bold", root);
		select(ed, r, 0, 2);
		select(ed, r, 0, 5);
		await typed(ed, root, "X");
		expect(runs(ed, "t1").flat().some((x) => x.bold === true)).toBe(false);
	});

	it("K42 typing that is not at the waiting caret does not use the format", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		select(ed, r, 0, 5);
		await press("text-bold", root);
		/* a character that arrives one place after the caret (the caret is told only afterwards) */
		const t = r.querySelector("[data-r]")?.firstChild as Text;
		t.data = `${t.data.slice(0, 6)}Q${t.data.slice(6)}`;
		const range = document.createRange();
		range.setStart(t, 7);
		range.collapse(true);
		(document.getSelection() as Selection).removeAllRanges();
		(document.getSelection() as Selection).addRange(range);
		r.dispatchEvent(new InputEvent("input", { bubbles: true }));
		await tick();
		expect(runs(ed, "t1").flat().some((x) => x.bold === true)).toBe(false);
	});

	it("K42 text typed with an input method takes the format when the composition ends, and the undo goes back to before", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		select(ed, r, 0, 5);
		await press("text-bold", root);
		r.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
		typeAt(ed, root, "你");
		typeAt(ed, root, "好");
		expect(flag(ed, "t1", "bold")).toEqual([["Hello world", undefined]]);
		r.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true }));
		await tick();
		expect(fb(ed, "t1", "bold")).toEqual([["Hello", false], ["你好", true], [" world", false]]);
		key(editRoot(root), "Escape");
		await tick();
		ed.undo();
		await tick();
		expect(pick(runs(ed, "t1"), "bold")).toEqual([[{ text: "Hello world", bold: undefined }]]);
	});

	it("K42 it works in an empty paragraph and in a shape that had no text", async () => {
		const { ed, root } = await open();
		ed.setSelection(["s1"]);
		const r = await dbl(root, "s1");
		expect(r).toBeTruthy();
		await press("text-bold", root);
		await setSize(root, "22");
		await typed(ed, root, "A");
		expect(pick(runs(ed, "s1"), "bold", "sizePt")).toEqual([[{ text: "A", bold: true, sizePt: 22 }]]);
	});

	it("K42 with text selected the formats still apply to that text at once, as before", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		select(ed, r, 0, 0, 0, 5);
		await press("text-bold", root);
		expect(flag(ed, "t1", "bold")).toEqual([["Hello", true], [" world", false]]);
		expect(ed.history.canUndo()).toBe(true);
	});
});
