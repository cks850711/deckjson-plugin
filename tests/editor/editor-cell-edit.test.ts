// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { liveCell } from "../../src/editor/cell-edit";
import { cellRuns } from "../../src/core/model/table";
import type { TableCell } from "../../src/core/model/types";
import type { EditorInstance } from "../../src/editor/index";
import { cellEdit, cellOf, cleanUp, dblCell, editRoot, input, key, open, select, shownText, tick, typeAtCaret } from "./cell-edit-helpers";

cleanUp();

const runsOf = (ed: EditorInstance, r: number, c: number) => cellOf(ed, "tr", r, c).runs;
const textOf = (ed: EditorInstance, r: number, c: number) => cellOf(ed, "tr", r, c).text;
/** The characters in the block being edited (not the placeholder). */
const blockText = (root: Element) => Array.from((editRoot(root) as HTMLElement).querySelectorAll("[data-r]")).map((n) => n.textContent).join("");

/** Types characters at the caret, one input event each, as the browser does. */
function typeText(root: Element, s: string): void {
	for (const ch of s) {
		typeAtCaret(ch);
		input(editRoot(root) as HTMLElement);
	}
}

/** Opens cell (r, c) and puts the caret at character `o`. */
async function edit(r: number, c: number, o?: number) {
	const got = await open();
	await dblCell(got.root, got.ed, "tr", r, c);
	const block = editRoot(got.root) as HTMLElement;
	if (o !== undefined) select(got.ed, block, o, o);
	return { ...got, block };
}

describe("K21 starting the edit", () => {
	it("K21 double-clicking a cell edits it with all its text selected, the table stays selected and no highlight is left", async () => {
		const { ed, root } = await open();
		await dblCell(root, ed, "tr", 0, 0);
		const st = ed.debugState() as unknown as { editing: string; textSel: unknown; selection: string[]; cellSel: unknown };
		expect(st.editing).toBe("tr");
		expect(st.textSel).toBeNull();
		expect(st.selection).toEqual(["tr"]);
		expect(st.cellSel).toBeNull();
		expect(cellEdit(ed)).toMatchObject({ r: 0, c: 0, sel: { o0: 0, o1: 11 } });
		const block = editRoot(root) as HTMLElement;
		expect(block.closest("td")?.dataset).toMatchObject({ r: "0", c: "0" });
		expect(shownText(block)).toBe("Hello world");
		expect(document.activeElement).toBe(block);
	});

	it("K21 an empty cell is edited with an empty selection", async () => {
		const { ed, root } = await open();
		await dblCell(root, ed, "tr", 1, 1);
		expect(cellEdit(ed)).toMatchObject({ r: 1, c: 1, sel: { o0: 0, o1: 0 } });
	});

	it("K21 the part of a merged cell that another cell covers edits the whole merged cell", async () => {
		const { ed, root } = await open();
		await dblCell(root, ed, "tm", 0, 1);
		expect(cellEdit(ed)).toMatchObject({ r: 0, c: 0 });
	});

	it("K21 a table that is not edited has no edit state", async () => {
		const { ed, root } = await open();
		expect(cellEdit(ed)).toBeNull();
		expect(editRoot(root)).toBeNull();
	});

	it("K21 opening and closing without a change leaves the cell and the undo history as they were", async () => {
		const { ed, root } = await open();
		const before = structuredClone(cellOf(ed, "tr", 2, 1));
		await dblCell(root, ed, "tr", 2, 1);
		key(editRoot(root) as HTMLElement, "Escape");
		await tick();
		expect(cellOf(ed, "tr", 2, 1)).toEqual(before);
		expect(ed.history.canUndo()).toBe(false);
	});
});

describe("K21 Enter, Escape and Tab", () => {
	it("K21 Enter puts a line break at the caret, keeps editing and leaves the caret after the break", async () => {
		const { ed, root, block } = await edit(0, 0, 11);
		const e = key(block, "Enter");
		expect(e.defaultPrevented).toBe(true);
		await tick();
		expect(blockText(root)).toBe("Hello world\n");
		expect(textOf(ed, 0, 0)).toBe("Hello world"); // the deck is written on leaving, as with typing
		expect(ed.debugState().editing).toBe("tr");
		expect(cellEdit(ed)).toMatchObject({ sel: { o0: 12, o1: 12 } });
		typeText(root, "two");
		key(editRoot(root) as HTMLElement, "Escape");
		await tick();
		expect(textOf(ed, 0, 0)).toBe("Hello world\ntwo");
	});

	it("K21 a line break at the end gets the placeholder that shows the empty last line, one in the middle does not", async () => {
		const end = await edit(0, 0, 11);
		key(end.block, "Enter");
		await tick();
		expect((editRoot(end.root) as HTMLElement).querySelectorAll("br[data-mk]")).toHaveLength(1);
		const mid = await edit(0, 0, 5);
		key(mid.block, "Enter");
		await tick();
		expect((editRoot(mid.root) as HTMLElement).querySelector("br[data-mk]")).toBeNull();
	});

	it("K21 Shift+Enter does the same", async () => {
		const { ed, root, block } = await edit(0, 0, 11);
		key(block, "Enter", { shiftKey: true });
		await tick();
		typeText(root, "two");
		key(editRoot(root) as HTMLElement, "Escape");
		await tick();
		expect(textOf(ed, 0, 0)).toBe("Hello world\ntwo");
	});

	it("K21 Enter twice leaves an empty line", async () => {
		const { ed, root, block } = await edit(0, 0, 11);
		key(block, "Enter");
		await tick();
		key(editRoot(root) as HTMLElement, "Enter");
		await tick();
		typeText(root, "x");
		key(editRoot(root) as HTMLElement, "Escape");
		await tick();
		expect(textOf(ed, 0, 0)).toBe("Hello world\n\nx");
	});

	it("K21 Enter in the middle splits the line there, and at the very start the break is kept", async () => {
		const mid = await edit(0, 0, 5);
		key(mid.block, "Enter");
		await tick();
		key(editRoot(mid.root) as HTMLElement, "Escape");
		await tick();
		expect(textOf(mid.ed, 0, 0)).toBe("Hello\n world");
		const start = await edit(0, 0, 0);
		key(start.block, "Enter");
		await tick();
		key(editRoot(start.root) as HTMLElement, "Escape");
		await tick();
		expect(textOf(start.ed, 0, 0)).toBe("\nHello world");
	});

	it("K21 Enter over a selection replaces it with the break", async () => {
		const { ed, root, block } = await edit(0, 0);
		select(ed, block, 0, 5);
		key(block, "Enter");
		await tick();
		key(editRoot(root) as HTMLElement, "Escape");
		await tick();
		expect(textOf(ed, 0, 0)).toBe("\n world");
	});

	it("K21 Enter at the end of the typed text then Escape keeps the break", async () => {
		const { ed, root, block } = await edit(1, 1);
		select(ed, block, 0, 0);
		typeText(root, "ab");
		key(editRoot(root) as HTMLElement, "Enter");
		await tick();
		key(editRoot(root) as HTMLElement, "Escape");
		await tick();
		expect(textOf(ed, 1, 1)).toBe("ab\n");
	});

	it("K21 a break takes the style of the character before it, so the cell keeps its style", async () => {
		const { ed, root, block } = await edit(0, 1, 6);
		key(block, "Enter");
		await tick();
		key(editRoot(root) as HTMLElement, "Escape");
		await tick();
		expect(cellOf(ed, "tr", 0, 1)).toMatchObject({ text: "Styled\n", bold: true, sizePt: 20 });
		expect(runsOf(ed, 0, 1)).toBeUndefined();
	});

	it("K21 Escape ends the edit, keeps the text, leaves the table selected and lets the shell see the key without deselecting", async () => {
		const { ed, root, block } = await edit(0, 0, 11);
		typeText(root, "!");
		const e = key(block, "Escape");
		await tick();
		expect(e.defaultPrevented).toBe(true);
		expect(ed.debugState().editing).toBeNull();
		expect(cellEdit(ed)).toBeNull();
		expect(editRoot(root)).toBeNull();
		expect(textOf(ed, 0, 0)).toBe("Hello world!");
		expect(ed.handleKey(e)).toBe(true);
		expect(ed.debugState().selection).toEqual(["tr"]);
		/* The next Escape is an ordinary one: it clears the selection. */
		expect(ed.handleKey(new KeyboardEvent("keydown", { key: "Escape", cancelable: true }))).toBe(true);
		expect(ed.debugState().selection).toEqual([]);
	});

	it("K21 Tab moves to the next cell and types no tab", async () => {
		const { ed, block } = await edit(0, 0, 11);
		const e = key(block, "Tab");
		await tick();
		expect(e.defaultPrevented).toBe(true);
		expect(textOf(ed, 0, 0)).toBe("Hello world");
		expect(ed.debugState().editing).toBe("tr");
		expect(cellEdit(ed)).toMatchObject({ r: 0, c: 1 }); // K52
	});

	it("K21 an input method's keys are left to it, and an Enter just after it commits only confirms the choice", async () => {
		const { ed, block } = await edit(0, 0, 11);
		block.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
		expect(key(block, "Enter", { isComposing: true }).defaultPrevented).toBe(false);
		expect(key(block, "Escape", { isComposing: true }).defaultPrevented).toBe(false);
		expect(ed.debugState().editing).toBe("tr");
		block.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "中" }));
		const confirm = key(block, "Enter");
		await tick();
		expect(confirm.defaultPrevented).toBe(false);
		expect(textOf(ed, 0, 0)).toBe("Hello world");
	});

	it("K21 while editing, handleKey leaves Delete, arrows and Cmd+Z to the text", async () => {
		const { ed } = await edit(0, 0, 3);
		for (const [k, init] of [["Delete", {}], ["Backspace", {}], ["ArrowLeft", {}], ["z", { metaKey: true }], ["d", { metaKey: true }]] as const) {
			const e = new KeyboardEvent("keydown", { key: k, cancelable: true, ...init });
			expect(ed.handleKey(e)).toBe(false);
			expect(e.defaultPrevented).toBe(false);
		}
		expect(ed.elements().map((e) => e.id)).toContain("tr");
	});
});

describe("K21 leaving the edit and undoing it", () => {
	it("K21 clicking away saves the text and keeps the table selected", async () => {
		const { ed, root, block } = await edit(0, 0, 11);
		typeText(root, "Q");
		block.blur();
		await new Promise((r) => setTimeout(r, 5));
		expect(ed.debugState().editing).toBeNull();
		expect(textOf(ed, 0, 0)).toBe("Hello worldQ");
		expect(ed.debugState().selection).toEqual(["tr"]);
	});

	it("K21 focus that moves into the property panel does not end the edit", async () => {
		const { ed, root, block } = await edit(0, 0, 11);
		const field = document.createElement("input");
		(root.querySelector('[data-role="props"]') ?? root.querySelector(".dje-props") ?? root).appendChild(field);
		field.focus();
		block.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: field }));
		await new Promise((r) => setTimeout(r, 5));
		expect(ed.debugState().editing).toBe("tr");
	});

	it("K21 typing reaches the deck when editing ends, and everything typed in one visit is one undo step", async () => {
		const { ed, root, block } = await edit(0, 0, 11);
		typeText(root, "AB");
		expect(textOf(ed, 0, 0)).toBe("Hello world"); // the block is the truth while editing, as in the reference
		key(block, "Escape");
		await tick();
		expect(textOf(ed, 0, 0)).toBe("Hello worldAB");
		ed.undo();
		await tick();
		expect(textOf(ed, 0, 0)).toBe("Hello world");
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K21 what the panel reads about the selected characters is the block's text, without the deck changing", async () => {
		const { ed, root } = await edit(0, 0, 11);
		typeText(root, "AB");
		const live = liveCell(ed, cellOf(ed, "tr", 0, 0) as unknown as TableCell);
		expect(cellRuns(live).map((r) => r.text).join("")).toBe("Hello worldAB");
		expect(textOf(ed, 0, 0)).toBe("Hello world");
	});

	it("K21 undoing during an edit state closes it", async () => {
		const { ed, root } = await edit(0, 0, 11);
		typeText(root, "AB");
		ed.undo();
		await tick();
		expect(cellEdit(ed)).toBeNull();
		expect(ed.debugState().editing).toBeNull();
	});

	it("K21 moving to another page while editing saves the text first", async () => {
		const { ed, root } = await edit(0, 0, 11);
		typeText(root, "Z");
		ed.deck.pages.push({ id: "p2", elements: [] } as never);
		ed.openPage("p2");
		await tick();
		expect(cellEdit(ed)).toBeNull();
		ed.openPage("p1");
		await tick();
		expect(textOf(ed, 0, 0)).toBe("Hello worldZ");
	});
});

describe("K21 text that arrives other than by typing", () => {
	const paste = (target: Element, types: Record<string, string>): ClipboardEvent => {
		const dt = new DataTransfer();
		for (const [k, v] of Object.entries(types)) dt.setData(k, v);
		const e = new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true });
		target.dispatchEvent(e);
		return e;
	};

	it("K21 pasting puts in only the plain text, over the selection, with line ends as breaks", async () => {
		const { ed, root, block } = await edit(0, 0);
		select(ed, block, 6, 11);
		const e = paste(block, { "text/plain": "a\r\nb", "text/html": "<b>rich</b>" });
		expect(e.defaultPrevented).toBe(true);
		await tick();
		expect(blockText(root)).toBe("Hello a\nb");
		expect((editRoot(root) as HTMLElement).querySelector("b")).toBeNull();
		expect(cellEdit(ed)).toMatchObject({ sel: { o0: 9, o1: 9 } });
	});

	it("K21 Cmd+Shift+Space types a no-break space at the caret", async () => {
		const { root, block } = await edit(0, 0, 5);
		const e = key(block, " ", { metaKey: true, shiftKey: true, code: "Space" });
		await tick();
		expect(e.defaultPrevented).toBe(true);
		expect(blockText(root)).toBe("Hello\u00a0 world");
	});

	it("K21 a key that belongs to the shell does not reach it twice or change the text while editing", async () => {
		const { ed, block } = await edit(0, 0, 5);
		key(block, "b", { metaKey: true });
		await tick();
		expect(textOf(ed, 0, 0)).toBe("Hello world");
		expect(runsOf(ed, 0, 0)).toBeUndefined();
	});
});
