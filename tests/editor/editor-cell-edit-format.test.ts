// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import type { EditorInstance } from "../../src/editor/index";
import { cellEdit, cellOf, cleanUp, click, dblCell, editRoot, input, key, open, role, select, tab, tick, typeAtCaret } from "./cell-edit-helpers";

cleanUp();

const runs = (ed: EditorInstance, r: number, c: number) => cellOf(ed, "tr", r, c).runs as Record<string, unknown>[] | undefined;
const pickRuns = (ed: EditorInstance, r: number, c: number, ...keys: string[]) => runs(ed, r, c)?.map((x) => Object.fromEntries(["text", ...keys].map((k) => [k, x[k]])));

/** Opens cell (r, c), shows the cell tab and selects characters o0 to o1. */
async function pick(r: number, c: number, o0?: number, o1?: number) {
	const got = await open();
	await dblCell(got.root, got.ed, "tr", r, c);
	await tab(got.root, "cells");
	if (o0 !== undefined) select(got.ed, editRoot(got.root) as HTMLElement, o0, o1 ?? o0);
	return got;
}

const press = async (root: Element, r: string): Promise<void> => {
	const node = role(root, r);
	if (!node) throw new Error(`no ${r}`);
	click(node);
	await tick();
};

describe("K21 the rows for the selected characters", () => {
	it("K21 superscript, subscript, underline, strikethrough, highlight and clear format appear only while characters are selected", async () => {
		const { ed, root } = await pick(0, 0);
		const roles = ["text-sup", "text-sub", "text-underline", "text-strike", "cell-highlight", "cell-clear-format"];
		select(ed, editRoot(root) as HTMLElement, 3, 3);
		for (const r of roles) expect(role(root, r)).toBeNull();
		select(ed, editRoot(root) as HTMLElement, 3, 7);
		for (const r of roles) expect(role(root, r)).not.toBeNull();
		select(ed, editRoot(root) as HTMLElement, 5, 5);
		for (const r of roles) expect(role(root, r)).toBeNull();
	});

	it("K21 the panel says what it now reaches: the characters, or the one cell being edited", async () => {
		const { ed, root } = await pick(0, 0, 3);
		const note = () => root.querySelector('[data-role="cell-scope"]')?.textContent ?? "";
		expect(note()).toContain("正在編輯");
		select(ed, editRoot(root) as HTMLElement, 0, 5);
		expect(note()).toContain("反白的那幾個字");
	});

	it("K21 the buttons show the style of the first selected character", async () => {
		const { ed, root } = await pick(0, 1, 0, 3);
		expect(role(root, "text-bold")?.getAttribute("aria-pressed")).toBe("true");
		select(ed, editRoot(root) as HTMLElement, 0, 3);
		const sub = await pick(1, 0, 2, 3);
		expect(role(sub.root, "text-sub")?.getAttribute("aria-pressed")).toBe("true");
		select(sub.ed, editRoot(sub.root) as HTMLElement, 0, 2);
		expect(role(sub.root, "text-sub")?.getAttribute("aria-pressed")).toBe("false");
	});
});

describe("K21 the panel reads the text as it is in the block", () => {
	it("K21 after typing, the buttons show the style of the characters now at the selection", async () => {
		const { ed, root } = await pick(1, 0, 0, 0);
		const block = editRoot(root) as HTMLElement;
		typeAtCaret("X");
		select(ed, block, 2, 3); // "XFe3O4": the third character is the "e", not the subscript 3 it was before
		expect(role(root, "text-sub")?.getAttribute("aria-pressed")).toBe("false");
		select(ed, block, 3, 4);
		expect(role(root, "text-sub")?.getAttribute("aria-pressed")).toBe("true");
	});
});

describe("K21 formats on the selected characters", () => {
	it("K21 superscript touches only the selected characters, and pressing it again takes it off", async () => {
		const { ed, root } = await pick(0, 0, 6, 11);
		await press(root, "text-sup");
		expect(pickRuns(ed, 0, 0, "sup")).toEqual([{ text: "Hello ", sup: undefined }, { text: "world", sup: true }]);
		expect(cellOf(ed, "tr", 0, 0).text).toBe("Hello world");
		await press(root, "text-sup");
		expect(runs(ed, 0, 0)).toBeUndefined();
	});

	it("K21 subscript takes over from superscript on the same characters", async () => {
		const { ed, root } = await pick(0, 0, 6, 11);
		await press(root, "text-sup");
		await press(root, "text-sub");
		expect(pickRuns(ed, 0, 0, "sup", "sub")?.[1]).toEqual({ text: "world", sup: undefined, sub: true });
	});

	it("K21 superscript on a cell that already has subscripts leaves them alone", async () => {
		const { ed, root } = await pick(1, 0, 0, 2);
		await press(root, "text-sup");
		expect(pickRuns(ed, 1, 0, "sup", "sub")).toEqual([
			{ text: "Fe", sup: true, sub: undefined },
			{ text: "3", sup: undefined, sub: true },
			{ text: "O", sup: undefined, sub: undefined },
			{ text: "4", sup: undefined, sub: true },
		]);
	});

	it("K21 underline and strikethrough each touch only the selected characters and can be on together", async () => {
		const { ed, root } = await pick(0, 0, 0, 5);
		await press(root, "text-underline");
		await press(root, "text-strike");
		expect(pickRuns(ed, 0, 0, "underline", "strike")).toEqual([{ text: "Hello", underline: true, strike: true }, { text: " world", underline: undefined, strike: undefined }]);
	});

	it("K21 highlight puts yellow on the selection, and pressing it again takes it off", async () => {
		const { ed, root } = await pick(0, 0, 0, 5);
		await press(root, "cell-highlight");
		expect(pickRuns(ed, 0, 0, "highlight")?.[0]).toEqual({ text: "Hello", highlight: "FFFF00" });
		expect(role(root, "cell-highlight")?.getAttribute("aria-pressed")).toBe("true");
		await press(root, "cell-highlight");
		expect(runs(ed, 0, 0)).toBeUndefined();
	});

	it("K21 clear format takes every run style off the selection and leaves the rest", async () => {
		const got = await open();
		const cell = cellOf(got.ed, "tr", 0, 0);
		cell.runs = [{ text: "Hello", underline: true, bold: true }, { text: " world", highlight: "FFFF00" }];
		await got.ed.render();
		await dblCell(got.root, got.ed, "tr", 0, 0);
		await tab(got.root, "cells");
		select(got.ed, editRoot(got.root) as HTMLElement, 2, 8);
		await press(got.root, "cell-clear-format");
		expect(pickRuns(got.ed, 0, 0, "underline", "bold", "highlight")).toEqual([
			{ text: "He", underline: true, bold: true, highlight: undefined },
			{ text: "llo wo", underline: undefined, bold: undefined, highlight: undefined },
			{ text: "rld", underline: undefined, bold: undefined, highlight: "FFFF00" },
		]);
	});

	it("K21 bold, italic, a colour and a size each touch only the selected characters", async () => {
		const { ed, root } = await pick(0, 0, 0, 5);
		await press(root, "text-bold");
		await press(root, "text-italic");
		const size = role<HTMLInputElement>(root, "font-size") as HTMLInputElement;
		size.value = "20";
		size.dispatchEvent(new Event("change", { bubbles: true }));
		await tick();
		click(role(root, "text-color"));
		click(role(root, "palette-swatch", ["data-color", "E63946"]));
		await tick();
		expect(pickRuns(ed, 0, 0, "bold", "italic", "color", "sizePt")).toEqual([
			{ text: "Hello", bold: true, italic: true, color: "E63946", sizePt: 20 },
			{ text: " world", bold: undefined, italic: undefined, color: undefined, sizePt: undefined },
		]);
	});

	it("K21 a colour picked from the palette goes on the selected characters and then ends the edit, as the reference does", async () => {
		const { ed, root } = await pick(0, 0, 0, 5);
		click(role(root, "text-color"));
		click(role(root, "palette-swatch", ["data-color", "E63946"]));
		await tick();
		expect(ed.debugState().cellEdit).toBeNull();
		expect(ed.debugState().editing).toBeNull();
		expect(root.querySelector("[contenteditable]")).toBeNull();
		expect(pickRuns(ed, 0, 0, "color")).toEqual([{ text: "Hello", color: "E63946" }, { text: " world", color: undefined }]);
	});

	it("K21 bold on a bold cell turns it off for the selection only", async () => {
		const { ed, root } = await pick(0, 1, 0, 3);
		await press(root, "text-bold");
		expect(pickRuns(ed, 0, 1, "bold")).toEqual([{ text: "Sty", bold: false }, { text: "led", bold: undefined }]);
		expect(cellOf(ed, "tr", 0, 1).bold).toBe(true);
	});

	it("K21 a format over a line break reaches both lines", async () => {
		const { ed, root } = await pick(2, 0, 5, 12);
		await press(root, "text-underline");
		expect(pickRuns(ed, 2, 0, "underline")).toEqual([{ text: "line ", underline: undefined }, { text: "one\nlin", underline: true }, { text: "e two", underline: undefined }]);
	});

	it("K21 after a format the selection is back, the edit goes on, and the next button works on the same characters", async () => {
		const { ed, root } = await pick(0, 0, 0, 5);
		await press(root, "text-underline");
		expect(ed.debugState().editing).toBe("tr");
		expect(cellEdit(ed)).toMatchObject({ sel: { o0: 0, o1: 5 } });
		const s = document.getSelection() as Selection;
		expect(s.toString()).toBe("Hello");
		await press(root, "cell-highlight");
		expect(pickRuns(ed, 0, 0, "underline", "highlight")?.[0]).toEqual({ text: "Hello", underline: true, highlight: "FFFF00" });
	});

	it("K21 typing right after a format replaces the selected characters, in the style they have now", async () => {
		const { ed, root } = await pick(0, 0, 0, 5);
		await press(root, "text-underline");
		typeAtCaret("X");
		input(editRoot(root) as HTMLElement);
		key(editRoot(root) as HTMLElement, "Escape");
		await tick();
		expect(cellOf(ed, "tr", 0, 0).text).toBe("X world");
	});

	it("K21 what was typed before a format is kept by it", async () => {
		const { ed, root } = await pick(0, 0, 11);
		typeAtCaret("!");
		input(editRoot(root) as HTMLElement);
		select(ed, editRoot(root) as HTMLElement, 0, 5);
		await press(root, "text-sup");
		expect(cellOf(ed, "tr", 0, 0).text).toBe("Hello world!");
		expect(pickRuns(ed, 0, 0, "sup")?.[0]).toEqual({ text: "Hello", sup: true });
	});

	it("K21 escape after a format saves the run", async () => {
		const { ed, root } = await pick(0, 0, 6, 11);
		await press(root, "text-sup");
		key(editRoot(root) as HTMLElement, "Escape");
		await tick();
		expect(cellEdit(ed)).toBeNull();
		expect(pickRuns(ed, 0, 0, "sup")).toEqual([{ text: "Hello ", sup: undefined }, { text: "world", sup: true }]);
	});

	it("K21 each format is one undo step and undo takes it back", async () => {
		const { ed, root } = await pick(0, 0, 6, 11);
		await press(root, "text-sup");
		await press(root, "text-underline");
		ed.undo();
		await tick();
		expect(pickRuns(ed, 0, 0, "sup", "underline")?.[1]).toEqual({ text: "world", sup: true, underline: undefined });
		ed.undo();
		await tick();
		expect(runs(ed, 0, 0)).toBeUndefined();
	});
});

describe("K21 the style rows with only a caret", () => {
	it("K21 bold with no characters selected changes the cell being edited, not the table", async () => {
		const { ed, root } = await pick(0, 0, 3, 3);
		await press(root, "text-bold");
		expect(cellOf(ed, "tr", 0, 0).bold).toBe(true);
		expect(cellOf(ed, "tr", 1, 0).bold).toBe(false);
		expect(cellOf(ed, "tr", 2, 0).bold).toBe(false);
		expect(ed.debugState().editing).toBe("tr");
	});

	it("K21 a size typed with a caret only sizes the cell being edited, and the text typed so far is kept", async () => {
		const { ed, root } = await pick(0, 0, 11, 11);
		typeAtCaret("!");
		input(editRoot(root) as HTMLElement);
		const size = role<HTMLInputElement>(root, "font-size") as HTMLInputElement;
		size.value = "30";
		size.dispatchEvent(new Event("change", { bubbles: true }));
		await tick();
		expect(cellOf(ed, "tr", 0, 0)).toMatchObject({ sizePt: 30, text: "Hello world!" });
		expect(cellOf(ed, "tr", 2, 0).sizePt).toBe(12);
	});

	it("K21 alignment and fill while editing reach the cell being edited only", async () => {
		const { ed, root } = await pick(0, 0, 3, 3);
		click(role(root, "text-align", ["data-align", "center"]));
		await tick();
		expect(cellOf(ed, "tr", 0, 0).align).toBe("center");
		expect(cellOf(ed, "tr", 0, 1).align).toBe("left");
		expect(ed.debugState().editing).toBe("tr");
	});

	it("K21 leaving the edit puts the panel back on the whole table", async () => {
		const { ed, root } = await pick(0, 0, 3, 3);
		key(editRoot(root) as HTMLElement, "Escape");
		await tick();
		expect(root.querySelector('[data-role="cell-scope"]')?.textContent).toContain("整張表");
		expect(ed.debugState().selection).toEqual(["tr"]);
	});
});
