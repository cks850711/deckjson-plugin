// @vitest-environment happy-dom
/* Tests added after the stage 3 mutation run: what in-place text editing (K13, K14, K01) did
 * that the first tests never looked at (the browser selection after a redraw, the undo step an
 * Enter leaves, events from other elements, the timing of an Enter after an input method). */
import { describe, expect, it, vi } from "vitest";
import { applyFormat, commitTextEdit, startTextEdit, toggleFormat } from "../../src/editor/text-edit";
import { mount } from "../../src/editor/index";
import { cleanUpEditors, dbl, deck, key, open, press, role, runs, select, tick, boxOf, caret, type Rec } from "./format-helpers";

cleanUpEditors();

const texts = (ed: Awaited<ReturnType<typeof open>>["ed"], id: string) => runs(ed, id).map((p) => p.map((r) => r.text));
const input = (n: Element) => n.dispatchEvent(new InputEvent("input", { bubbles: true }));
const editRoot = (root: Element) => root.querySelector<HTMLElement>('[contenteditable="true"]') as HTMLElement;
const sel = () => document.getSelection() as Selection;
/** The shared deck plus a text box holding an equation. */
async function openMath() {
	const d = JSON.parse(JSON.stringify(deck)) as typeof deck;
	(d.pages[0]?.elements as unknown[]).push({ id: "m1", type: "text", x: 100, y: 500, w: 300, h: 60, paras: [{ math: "x^2", runs: [{ text: "x^2", sizePt: 24 }] }] });
	(d.pages[0]?.elements as unknown[]).push({ id: "b1", type: "text", x: 100, y: 600, w: 300, h: 60, paras: [{ bullet: { type: "bullet", level: 0 }, runs: [{ text: "item", sizePt: 18 }] }] });
	const root = document.createElement("div");
	document.body.appendChild(root);
	const ed = await mount(root, { deck: d, lang: "zh", idPrefix: "t", zoom: 1 });
	return { ed, root, done: () => ed.destroy() };
}

describe("what a redraw puts back", () => {
	it("K13 after Enter the browser caret sits at the start of the new paragraph", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t2");
		caret(r, 1, 9);
		key(r, "Enter");
		await tick();
		const s = sel();
		expect(s.rangeCount).toBe(1);
		expect(s.isCollapsed).toBe(true);
		const para = editRoot(root).querySelector('[data-p="2"]') as HTMLElement;
		expect(para.contains(s.anchorNode)).toBe(true);
		expect(ed.debugState().textSel).toEqual({ p0: 2, o0: 0, p1: 2, o1: 0 });
	});

	it("K14 after a format the selected characters are still selected in the browser", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		select(ed, r, 0, 2, 0, 7);
		await press("text-bold", root);
		expect(sel().toString()).toBe("llo w");
		expect(ed.debugState().textSel).toEqual({ p0: 0, o0: 2, p1: 0, o1: 7 });
	});

	it("K13 the block is told not to spell-check, its equation markers are not editable, and it takes focus without scrolling", async () => {
		const focus = vi.spyOn(HTMLElement.prototype, "focus");
		const { root, done } = await openMath();
		const r = await dbl(root, "b1");
		expect(r.spellcheck).toBe(false);
		const marks = Array.from(r.querySelectorAll("[data-mk]"));
		expect(marks.length).toBeGreaterThan(0);
		for (const m of marks) expect((m as HTMLElement).contentEditable).toBe("false");
		expect(focus).toHaveBeenCalledWith({ preventScroll: true });
		focus.mockRestore();
		done();
	});
});

describe("starting and stopping", () => {
	it("K13 editing a text box that has no paragraphs does not give it a white 14 pt shape text", async () => {
		const { ed } = await open();
		const el = ed.elements().find((e) => e.id === "t1") as unknown as Rec;
		delete el.paras;
		startTextEdit(ed, el as never);
		expect("valign" in el).toBe(false);
		expect(el.paras).toBeUndefined();
	});

	it("K13 editing that points at an element that is not on the page, or has no text block, is dropped at the next draw", async () => {
		const { ed } = await open();
		startTextEdit(ed, { id: "ghost", type: "text" });
		await ed.render();
		expect(ed.debugState().editing).toBeNull();
		expect(ed.textEdit).toBeNull();
		startTextEdit(ed, ed.elements().find((e) => e.id === "l1") as never);
		await ed.render();
		expect(ed.debugState().editing).toBeNull();
		expect(ed.textEdit).toBeNull();
	});

	it("K13 ending editing before the block was drawn does not fail", async () => {
		const { ed } = await open();
		startTextEdit(ed, ed.elements().find((e) => e.id === "t1") as never);
		expect(() => commitTextEdit(ed, false)).not.toThrow();
		expect(ed.debugState().editing).toBeNull();
		await tick();
	});

	it("K13 ending editing makes the block read-only and takes focus out of it at once, before the redraw", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		expect(document.activeElement).toBe(r);
		key(r, "Escape");
		expect(r.hasAttribute("contenteditable")).toBe(false);
		expect(document.activeElement).not.toBe(r);
		expect(ed.debugState().editing).toBeNull();
	});

	it("K13 ending editing keeps text that was changed without an input event", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		(r.querySelector("[data-r]")?.firstChild as Text).data = "changed";
		key(r, "Escape");
		expect(texts(ed, "t1")).toEqual([["changed"]]);
	});

	it("K13 ending editing draws the page again (an equation goes back to its drawn form)", async () => {
		const { root, done } = await openMath();
		const r = await dbl(root, "m1");
		expect(boxOf(root, "m1").textContent).toContain("$$x^2$$");
		key(r, "Escape");
		await tick();
		expect(boxOf(root, "m1").textContent).not.toContain("$$");
		done();
	});

	it("K13 ending editing for a page change does not draw a second time", async () => {
		const { ed, root } = await open();
		await dbl(root, "t1");
		const render = vi.spyOn(ed, "render");
		commitTextEdit(ed, false);
		expect(render).not.toHaveBeenCalled();
	});

	it("K13 asking the editor about the text selection when nothing is edited does nothing", async () => {
		const { ed } = await open();
		expect(() => {
			ed.handleSelectionChange();
		}).not.toThrow();
		expect(ed.debugState().textSel).toBeNull();
	});

	it("K13 a selection change with no selection in the page keeps the last known one", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t2");
		select(ed, r, 0, 2, 1, 9);
		sel().removeAllRanges();
		ed.handleSelectionChange();
		expect(ed.debugState().textSel).toEqual({ p0: 0, o0: 2, p1: 1, o1: 9 });
	});
});

describe("Enter", () => {
	it("K13 Enter with no selection in the text does nothing and leaves no undo step", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		sel().removeAllRanges();
		key(r, "Enter");
		await tick();
		expect(texts(ed, "t1")).toEqual([["Hello world"]]);
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K13 Enter is one undo step and takes the typed text with it", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		(r.querySelector("[data-r]")?.firstChild as Text).data = "Hello worlds";
		caret(r, 0, 5);
		key(r, "Enter");
		await tick();
		expect(texts(ed, "t1")).toEqual([["Hello"], [" worlds"]]);
		key(editRoot(root), "Escape");
		await tick();
		ed.undo();
		await tick();
		expect(texts(ed, "t1")).toEqual([["Hello world"]]);
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K13 a selection that spans two paragraphs at the same offset counts as a selection", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t2");
		caret(r, 0, 3, 1, 3);
		key(r, "Enter");
		await tick();
		expect(texts(ed, "t2")).toEqual([["Fir"], ["ond ", "bold", " tail"]]);
	});

	it("K13 pasting nothing changes nothing and leaves no undo step", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		const dt = new DataTransfer();
		dt.setData("text/html", "<b>x</b>");
		r.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
		await tick();
		expect(ed.history.canUndo()).toBe(false);
		expect(texts(ed, "t1")).toEqual([["Hello world"]]);
	});
});

describe("events that are not for the text block", () => {
	it("K13 keys, pastes and input method events on other elements leave the edit alone", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		const other = boxOf(root, "t2");
		const e = key(other, "Enter");
		expect(e.defaultPrevented).toBe(false);
		const dt = new DataTransfer();
		dt.setData("text/plain", "zzz");
		const p = new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true });
		other.dispatchEvent(p);
		expect(p.defaultPrevented).toBe(false);
		other.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
		other.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true }));
		await tick();
		expect(texts(ed, "t1")).toEqual([["Hello world"]]);
		expect(texts(ed, "t2")[0]).toEqual(["First paragraph"]);
		expect(ed.history.canUndo()).toBe(false);
		expect(ed.textEdit?.composing).toBe(false);
		expect(ed.textEdit?.compEnd).toBe(0);
		// typing in the block still works: a stray compositionstart did not mute it
		(r.querySelector("[data-r]")?.firstChild as Text).data = "typed";
		input(r);
		expect(texts(ed, "t1")).toEqual([["typed"]]);
	});

	it("K13 an input method event while nothing is edited is ignored", async () => {
		const { ed, root } = await open();
		const t = boxOf(root, "t1");
		t.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true }));
		t.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
		expect(ed.debugState().editing).toBeNull();
		expect(ed.history.canUndo()).toBe(false);
	});
});

describe("redraws, shortcuts from the shell and missing targets", () => {
	it("K13 a focus loss that was reported before a redraw does not end the edit that goes on in the new block", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		caret(r, 0, 5);
		r.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
		key(r, "Enter");
		await tick();
		await tick();
		expect(ed.debugState().editing).toBe("t1");
		expect(texts(ed, "t1")).toEqual([["Hello"], [" world"]]);
	});

	it("K01 the shell's Mod+B is left alone when it comes from an input method", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		select(ed, r, 0, 0, 0, 5);
		const process = new KeyboardEvent("keydown", { key: "Process", code: "KeyB", metaKey: true, cancelable: true });
		expect(ed.handleKey(process)).toBe(false);
		expect(process.defaultPrevented).toBe(false);
		const composing = new KeyboardEvent("keydown", { key: "b", metaKey: true, isComposing: true, cancelable: true });
		expect(ed.handleKey(composing)).toBe(false);
		expect(composing.defaultPrevented).toBe(false);
		expect(ed.history.canUndo()).toBe(false);
		const real = new KeyboardEvent("keydown", { key: "b", metaKey: true, cancelable: true });
		expect(ed.handleKey(real)).toBe(true);
		expect(runs(ed, "t1")[0]?.[0]).toMatchObject({ text: "Hello", bold: true });
	});

	it("K13 ending an edit whose element has no paragraphs or is gone does not fail", async () => {
		const { ed } = await open();
		const el = ed.elements().find((e) => e.id === "t1") as unknown as Rec;
		delete el.paras;
		startTextEdit(ed, el as never);
		expect(() => {
			commitTextEdit(ed, false);
		}).not.toThrow();
		startTextEdit(ed, { id: "ghost", type: "text" });
		expect(() => {
			commitTextEdit(ed, false);
		}).not.toThrow();
		expect(ed.debugState().editing).toBeNull();
	});

	it("K14 a format with no target does nothing, and a shape with no text takes none from a format button", async () => {
		const { ed, root } = await open();
		expect(() => {
			applyFormat(ed, (r) => {
				r.bold = true;
			});
		}).not.toThrow();
		expect(ed.history.canUndo()).toBe(false);
		ed.setSelection(["s1"]);
		await press("text-bold", root);
		expect(ed.history.canUndo()).toBe(false);
		expect("paras" in (ed.elements().find((e) => e.id === "s1") as object)).toBe(false);
	});
});

describe("formats", () => {
	it("K14 toggling a format with nothing to format does nothing", async () => {
		const { ed } = await open();
		expect(() => {
			toggleFormat(ed, "bold");
		}).not.toThrow();
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K14 underline goes on as true and off by removing the key; bold and italic go off as false", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t1"]);
		await press("text-underline", root);
		expect(runs(ed, "t1")[0]?.[0]).toMatchObject({ underline: true });
		expect(Object.keys(runs(ed, "t1")[0]?.[0] ?? {})).not.toContain("");
		await press("text-underline", root);
		expect("underline" in (runs(ed, "t1")[0]?.[0] ?? {})).toBe(false);
		await press("text-italic", root);
		expect(runs(ed, "t1")[0]?.[0]).toMatchObject({ italic: true });
		await press("text-italic", root);
		expect(runs(ed, "t1")[0]?.[0]).toMatchObject({ italic: false });
		expect(role(root, "text-italic")?.getAttribute("aria-pressed")).toBe("false");
	});

	it("K14 a format pressed while the focus is in the panel applies to the last selection in the text", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		select(ed, r, 0, 2, 0, 7);
		sel().removeAllRanges();
		await press("text-bold", root);
		expect(runs(ed, "t1")[0]?.map((x) => [x.text, x.bold])).toEqual([["He", false], ["llo w", true], ["orld", false]]);
	});

	it("K14 a selection that spans two paragraphs at the same offset is a range, not a caret", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t2");
		select(ed, r, 0, 3, 1, 3);
		await press("text-bold", root);
		expect(runs(ed, "t2")[0]?.map((x) => [x.text, x.bold])).toEqual([["Fir", false], ["st paragraph", true]]);
		expect(runs(ed, "t2")[1]?.map((x) => [x.text, x.bold])).toEqual([["Sec", true], ["ond ", false], ["bold", true], [" tail", false]]);
	});
});
