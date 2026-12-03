// @vitest-environment happy-dom
/* K21 with the lesson of K43: the first character typed into an empty cell, or onto the empty line
   that Enter makes, must already have the cell's size and colour. happy-dom has no layout and no
   editing, so the test follows the node a browser puts the character in and reads the style it would
   inherit there (inline size and colour, the bold class). */
import { describe, expect, it } from "vitest";
import type { EditorInstance } from "../../src/editor/index";
import { RED, cellOf, cleanUp, dblCell, editRoot, effective, input, key, open, px, sameColor, select, tick, typeAtCaret } from "./cell-edit-helpers";

cleanUp();

async function edit(r: number, c: number, o?: number) {
	const got = await open();
	await dblCell(got.root, got.ed, "tr", r, c);
	const block = editRoot(got.root) as HTMLElement;
	if (o !== undefined) select(got.ed, block, o, o);
	return { ...got, block };
}

const text = (ed: EditorInstance, r: number, c: number) => cellOf(ed, "tr", r, c).text;

describe("K21 the first typed character has the cell's style", () => {
	it("K21 typing into an empty cell with its own size and colour starts at that size and colour", async () => {
		const { block, ed } = await edit(1, 1, 0);
		const t = typeAtCaret("a");
		const look = effective(t);
		expect(look.px).toBeCloseTo(px(20));
		sameColor(look.color, RED);
		input(block);
		key(block, "Escape");
		await tick();
		expect(text(ed, 1, 1)).toBe("a");
	});

	it("K21 the empty line Enter makes takes the style of the text before it from its first character", async () => {
		const { block, root } = await edit(0, 1, 6);
		key(block, "Enter");
		await tick();
		const t = typeAtCaret("x");
		const look = effective(t);
		expect(look.px).toBeCloseTo(px(20));
		sameColor(look.color, RED);
		expect(look.bold).toBe(true);
		input(editRoot(root) as HTMLElement);
	});

	it("K21 a character typed on a line made after a differently styled run takes that run's style", async () => {
		const { block, root } = await edit(2, 1, 3);
		key(block, "Enter");
		await tick();
		const t = typeAtCaret("x");
		expect(effective(t).px).toBeCloseTo(px(24));
		input(editRoot(root) as HTMLElement);
		key(editRoot(root) as HTMLElement, "Escape");
		await tick();
	});

	it("K21 composing into an empty cell is in the cell's size and colour before the text is read back", async () => {
		const { block, ed } = await edit(1, 1, 0);
		block.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
		const t = typeAtCaret("ㄋ");
		input(block, { isComposing: true });
		expect(effective(t).px).toBeCloseTo(px(20));
		expect(text(ed, 1, 1)).toBe("");
		t.data = "你";
		block.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "你" }));
		key(block, "Escape");
		await tick();
		expect(text(ed, 1, 1)).toBe("你");
	});

	it("K21 composing on the empty line after Enter is in the style of the text before it", async () => {
		const { block, root, ed } = await edit(0, 1, 6);
		key(block, "Enter");
		await tick();
		const edited = editRoot(root) as HTMLElement;
		edited.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
		const t = typeAtCaret("ㄋ");
		input(edited, { isComposing: true });
		expect(effective(t).px).toBeCloseTo(px(20));
		t.data = t.data.replace("ㄋ", "你");
		edited.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "你" }));
		key(edited, "Escape");
		await tick();
		expect(text(ed, 0, 1)).toBe("Styled\n你");
	});

	it("K21 after everything in a mixed cell is deleted, what is typed first is in the first run's size and colour", async () => {
		const { block, root, ed } = await edit(2, 1, 0);
		block.replaceChildren();
		const s = document.getSelection() as Selection;
		const r = document.createRange();
		r.setStart(block, 0);
		r.collapse(true);
		s.removeAllRanges();
		s.addRange(r);
		const t = typeAtCaret("Z");
		const look = effective(t);
		expect(look.px).toBeCloseTo(px(24));
		sameColor(look.color, RED);
		input(block);
		key(editRoot(root) as HTMLElement, "Escape");
		await tick();
		expect(cellOf(ed, "tr", 2, 1)).toMatchObject({ text: "Z", runs: [{ text: "Z", sizePt: 24, color: RED }] });
	});

	it("K21 typing over a cell with mixed styles replaces it with the first style", async () => {
		const { block, root, ed } = await edit(2, 1);
		typeAtCaret("Z");
		input(block);
		key(editRoot(root) as HTMLElement, "Escape");
		await tick();
		expect(cellOf(ed, "tr", 2, 1)).toMatchObject({ text: "Z", runs: [{ text: "Z", sizePt: 24, color: RED }] });
	});

	it("K21 a character typed after a subscript is a subscript too", async () => {
		const { block, root, ed } = await edit(1, 0, 5);
		const t = typeAtCaret("x");
		expect(t.parentElement?.classList.contains("isSub")).toBe(true);
		input(block);
		key(editRoot(root) as HTMLElement, "Escape");
		await tick();
		const runs = cellOf(ed, "tr", 1, 0).runs as Record<string, unknown>[];
		expect(runs.at(-1)).toMatchObject({ text: "4x", sub: true });
	});

	it("K21 a cell edited without any change keeps its mixed runs exactly", async () => {
		const { ed, root, block } = await edit(1, 0);
		const before = structuredClone(cellOf(ed, "tr", 1, 0));
		key(block, "Escape");
		await tick();
		expect(root.querySelector("[contenteditable]")).toBeNull();
		expect(cellOf(ed, "tr", 1, 0)).toEqual(before);
	});
});
