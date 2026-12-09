// @vitest-environment happy-dom
/* 3b review B2: text typed in a cell lives only in the contenteditable block until editing ends, and
 * every draw rebuilds the block from the deck. A draw or an undo snapshot that comes from somewhere
 * else (an insert that finished late) must write the typed text into the deck first. */
import { describe, expect, it } from "vitest";
import type { EditorInstance } from "../../src/editor/index";
import { cellEdit, cellOf, cleanUp, click, dblCell, editRoot, input, key, open, role, select, tab, tick, typeAtCaret } from "./cell-edit-helpers";
import { caret, dbl, runs } from "./format-helpers";

cleanUp();

const text = (ed: EditorInstance) => cellOf(ed, "tr", 0, 0).text;
/** Double-clicks cell (0, 0) and types `ch` at the end of "Hello world", as the browser would. */
async function typed(ch = "ZZZ") {
	const got = await open();
	await dblCell(got.root, got.ed, "tr", 0, 0);
	const block = editRoot(got.root) as HTMLElement;
	select(got.ed, block, 11, 11);
	for (const c of ch) {
		typeAtCaret(c);
		input(block);
	}
	return got;
}

describe("K21 3b-B2 typed cell text survives a draw that did not come from the edit", () => {
	it("K21 3b-B2 a plain redraw keeps the typed text in the block and the caret after it", async () => {
		const { ed, root } = await typed();
		expect(text(ed)).toBe("Hello world"); // typing alone does not write the deck
		await ed.render();
		expect(editRoot(root)?.textContent).toBe("Hello worldZZZ");
		expect(cellEdit(ed)?.sel).toEqual({ o0: 14, o1: 14 });
		key(editRoot(root) as HTMLElement, "Escape");
		await tick();
		expect(text(ed)).toBe("Hello worldZZZ");
	});

	it("K21 3b-B2 an insert while the cell is edited keeps the text, and undo goes back through it step by step", async () => {
		const { ed, root } = await typed();
		const before = ed.elements().length;
		click(role(root, "add-text"));
		await tick();
		expect(editRoot(root)?.textContent).toBe("Hello worldZZZ");
		expect(ed.elements()).toHaveLength(before + 1);
		ed.undo(); // the insert goes, the typed text stays
		await tick();
		expect(ed.elements()).toHaveLength(before);
		expect(text(ed)).toBe("Hello worldZZZ");
		ed.undo(); // the typing
		await tick();
		expect(text(ed)).toBe("Hello world");
		ed.redo();
		ed.redo();
		await tick();
		expect(text(ed)).toBe("Hello worldZZZ");
		expect(ed.elements()).toHaveLength(before + 1);
	});

	it("K21 3b-B2 undo straight from the typing keeps what was typed for redo", async () => {
		const { ed } = await typed();
		ed.undo();
		await tick();
		expect(text(ed)).toBe("Hello world");
		ed.redo();
		await tick();
		expect(text(ed)).toBe("Hello worldZZZ");
	});

	it("K21 3b-B2 a format applied after the flush is not undone by the stale block on the next draw", async () => {
		const { ed, root } = await typed();
		await ed.render(); // flushes the typed text
		await tab(root, "cells");
		select(ed, editRoot(root) as HTMLElement, 0, 5);
		click(role(root, "text-bold"));
		await tick();
		await ed.render();
		const rs = cellOf(ed, "tr", 0, 0).runs as { text: string; bold?: boolean }[];
		expect(rs.map((r) => [r.text, r.bold === true])).toEqual([["Hello", true], [" worldZZZ", false]]);
	});

	it("K21 3b-B2 text typed during a composition that a draw interrupts is not lost", async () => {
		const { ed, root } = await typed("");
		const block = editRoot(root) as HTMLElement;
		select(ed, block, 11, 11);
		typeAtCaret("A");
		input(block);
		block.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
		typeAtCaret("b");
		input(block); // composing: not counted by itself
		await ed.render();
		expect(editRoot(root)?.textContent).toBe("Hello worldAb");
	});
});

describe("K13 3b-B2 typed text box text survives a draw that did not come from the edit", () => {
	it("K13 3b-B2 an insert while a text box is edited keeps the typed text", async () => {
		const { ed, root } = await open();
		const block = await dbl(root, "t1");
		caret(block, 0, 5);
		typeAtCaret("ZZZ");
		input(block);
		click(role(root, "add-text"));
		await tick();
		await ed.render();
		expect(runs(ed, "t1").map((p) => p.map((r) => r.text).join(""))).toEqual(["HelloZZZ"]);
		ed.undo();
		await tick();
		expect(runs(ed, "t1").map((p) => p.map((r) => r.text).join(""))).toEqual(["HelloZZZ"]);
	});
});
