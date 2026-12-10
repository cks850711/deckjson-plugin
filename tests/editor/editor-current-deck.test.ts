// @vitest-environment happy-dom
/* W05: what the shell needs from the editor to save: a notice that something may have changed, and the deck as it is
 * right now, with text that is still being typed included and the editing going on. */
import { describe, expect, it } from "vitest";
import { mount } from "../../src/editor/index";
import { cellOf, cleanUp, dblCell, editRoot, input, open as openCell, select, tick, typeAtCaret } from "./cell-edit-helpers";
import { caret, cleanUpEditors, click, dbl, deck as textDeck, open as openText, role } from "./format-helpers";

cleanUp();
cleanUpEditors();

const texts = (d: { pages: { elements: { id: string; paras?: { runs: { text: string }[] }[] }[] }[] }, id: string) =>
	d.pages[0]?.elements.find((e) => e.id === id)?.paras?.map((p) => p.runs.map((r) => r.text).join(""));

describe("the change notice", () => {
	it("F05 onChange is told after a draw, after typing, and never after destroy()", async () => {
		const root = document.createElement("div");
		document.body.appendChild(root);
		let told = 0;
		const ed = await mount(root, { deck: structuredClone(textDeck), lang: "zh", idPrefix: "t", onChange: () => void told++ });
		const afterMount = told;
		expect(afterMount).toBeGreaterThan(0);
		click(role(root, "add-text"));
		await tick();
		expect(told).toBeGreaterThan(afterMount);
		const before = told;
		root.dispatchEvent(new InputEvent("input", { bubbles: true }));
		expect(told).toBe(before + 1);
		ed.destroy();
		root.dispatchEvent(new InputEvent("input", { bubbles: true }));
		ed.notifyChange();
		expect(told).toBe(before + 1);
	});
});

describe("currentDeck", () => {
	it("F05 gives a copy: changing it changes nothing in the editor", async () => {
		const { ed } = await openText();
		const copy = ed.currentDeck();
		copy.pages.splice(0);
		expect(ed.debugState().deck).toEqual(structuredClone(ed.deck));
		expect(ed.currentDeck().pages.length).toBe(2);
	});

	it("F05 without any edit it is exactly what the editor holds, also while a text box is open for editing", async () => {
		const { ed, root } = await openText();
		const idle = JSON.stringify(ed.currentDeck());
		expect(idle).toBe(JSON.stringify(ed.debugState().deck));
		await dbl(root, "t1");
		expect(ed.debugState().editing).toBe("t1");
		expect(JSON.stringify(ed.currentDeck())).toBe(idle);
	});

	it("F05 includes text typed in a table cell that is still being edited, and the edit goes on", async () => {
		const { ed, root } = await openCell();
		await dblCell(root, ed, "tr", 0, 0);
		const block = editRoot(root) as HTMLElement;
		select(ed, block, 11, 11);
		typeAtCaret("Z");
		input(block);
		expect(cellOf(ed, "tr", 0, 0).text).toBe("Hello world"); // the block has it, the deck does not yet
		const cells = (ed.currentDeck().pages[0]?.elements.find((e) => e.id === "tr") as unknown as { cells: { text: string }[][] }).cells;
		expect(cells[0]?.[0]?.text).toBe("Hello worldZ");
		expect(editRoot(root)).toBe(block);
		expect(ed.debugState().cellEdit?.id).toBe("tr");
	});

	it("F05 includes the characters of an input method's composition in progress, and the edit goes on", async () => {
		const { ed, root } = await openText();
		const block = await dbl(root, "t1");
		caret(block, 0, 11);
		block.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
		typeAtCaret("你");
		input(block, { isComposing: true });
		expect(texts(ed.deck as never, "t1")).toEqual(["Hello world"]); // not read back during the composition
		expect(texts(ed.currentDeck() as never, "t1")).toEqual(["Hello world你"]);
		expect(ed.debugState().editing).toBe("t1");
		expect(block.getAttribute("contenteditable")).toBe("true");
	});
});
