// @vitest-environment happy-dom
/* K83: a line break made with Enter in a table cell, and text pasted there, are steps of the undo keys like typed
 * text: they go back and come again one at a time, and what was typed before them stays. */
import { describe, expect, it } from "vitest";
import { cellEdit, cellOf, cleanUp, click, dblCell, editRoot, key, open, role, select, tab, table, tick } from "./cell-edit-helpers";
import { cellBrowser, cleanUpBrowser } from "./cell-browser-helpers";

cleanUp();
cleanUpBrowser();

/** Opens cell (r, c) of the table `tr` for editing, all its text selected. */
async function edit(r: number, c: number) {
	const { ed, root } = await open();
	const b = cellBrowser();
	await dblCell(root, ed, "tr", r, c);
	const block = () => editRoot(root) as HTMLElement;
	/** The key as the shell delivers it: what the editor does not use goes on to the browser. */
	const step = async (shiftKey: boolean) => {
		const e = new KeyboardEvent("keydown", { key: "z", metaKey: true, shiftKey, bubbles: true, cancelable: true });
		if (!ed.handleKey(e)) (document as unknown as { execCommand: (c: string) => boolean }).execCommand(shiftKey ? "redo" : "undo");
		await tick();
		return b.text();
	};
	const several = async (n: number, shiftKey: boolean) => {
		const out: string[] = [];
		for (let i = 0; i < n; i++) out.push(await step(shiftKey));
		return out;
	};
	const press = async (k: string, init: KeyboardEventInit = {}) => {
		const e = key(block(), k, init);
		await tick();
		return e;
	};
	const paste = (text: string) => {
		const dt = new DataTransfer();
		dt.setData("text/plain", text);
		block().dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
	};
	const caret = (o0: number, o1 = o0) => select(ed, block(), o0, o1);
	const saved = async () => {
		await press("Escape");
		return cellOf(ed, "tr", r, c).text;
	};
	return { ed, root, block, press, paste, caret, saved, type: b.type, text: b.text, undo: (n: number) => several(n, false), redo: (n: number) => several(n, true) };
}

describe("K83 undo after Enter in a cell", () => {
	it("K83 takes back the break first, the text typed before it stays", async () => {
		const { ed, press, type, text, undo, saved } = await edit(1, 1);
		type("ab");
		await press("Enter");
		expect(text()).toBe("ab\n");
		expect(await undo(1)).toEqual(["ab"]);
		expect(cellEdit(ed)).toMatchObject({ r: 1, c: 1 });
		expect(await saved()).toBe("ab");
	});

	it("K83 goes on one step at a time, and redo brings all of it back", async () => {
		const { press, type, undo, redo, saved } = await edit(1, 1);
		type("ab");
		await press("Enter");
		await press("Enter", { shiftKey: true });
		type("cd");
		expect(await undo(4)).toEqual(["ab\n\n", "ab\n", "ab", ""]);
		expect(await redo(4)).toEqual(["ab", "ab\n", "ab\n\n", "ab\n\ncd"]);
		expect(await saved()).toBe("ab\n\ncd");
	});

	it("K83 the break in the middle of a line, and typing goes on where the undo left off", async () => {
		const { caret, press, type, undo, text, saved } = await edit(0, 0);
		caret(5);
		type("!");
		await press("Enter");
		type("x");
		expect(await undo(2)).toEqual(["Hello!\n world", "Hello! world"]);
		type("?");
		expect(text()).toBe("Hello!? world");
		expect(await undo(2)).toEqual(["Hello! world", "Hello world"]);
		expect(await saved()).toBe("Hello world");
	});

	it("K83 a break over selected text brings the text back in its own style", async () => {
		const { ed, press, caret, undo, saved } = await edit(2, 1);
		caret(1, 5);
		await press("Enter");
		expect(await undo(1)).toEqual(["Big small"]);
		expect(await saved()).toBe("Big small");
		expect(cellOf(ed, "tr", 2, 1).runs).toEqual([{ text: "Big", sizePt: 24, color: "C00000" }, { text: " small" }]);
	});

	it("K83 a paste of several lines is one step, and so is a no-break space", async () => {
		const { press, paste, type, undo, redo } = await edit(1, 1);
		type("a");
		paste("b\nc\n\nd");
		await press(" ", { metaKey: true, shiftKey: true, code: "Space" });
		type("e");
		expect(await undo(4)).toEqual(["ab\nc\n\nd\u00a0", "ab\nc\n\nd", "a", ""]);
		expect(await redo(4)).toEqual(["a", "ab\nc\n\nd", "ab\nc\n\nd\u00a0", "ab\nc\n\nd\u00a0e"]);
	});

	it("K83 the caret stands behind what went in", async () => {
		const { ed, caret, press, paste } = await edit(0, 0);
		caret(5);
		await press("Enter");
		expect(cellEdit(ed)?.sel).toEqual({ o0: 6, o1: 6 });
		paste("x\ny");
		expect(cellEdit(ed)?.sel).toEqual({ o0: 9, o1: 9 });
		caret(15);
		await press("Enter");
		expect(cellEdit(ed)?.sel).toEqual({ o0: 16, o1: 16 });
	});

	it("K83 the undo and redo buttons do the same", async () => {
		const { root, press, type, text } = await edit(1, 1);
		const btn = (r: string) => role(root, r) as unknown as HTMLButtonElement;
		type("ab");
		await press("Enter");
		btn("tb-undo").click();
		expect(text()).toBe("ab");
		expect(btn("tb-redo").disabled).toBe(false);
		btn("tb-redo").click();
		expect(text()).toBe("ab\n");
		expect(btn("tb-redo").disabled).toBe(true);
	});

	it("K83 the whole visit is still one step once the editing has ended", async () => {
		const { ed, press, type, saved } = await edit(0, 0);
		type("a");
		await press("Enter");
		type("b");
		expect(await saved()).toBe("a\nb");
		ed.undo();
		await tick();
		expect(cellOf(ed, "tr", 0, 0).text).toBe("Hello world");
	});
});

describe("K83 in a row that a Tab has added (K74)", () => {
	it("K83 the break goes first, then the text, then the row", async () => {
		const { ed, press, type, undo } = await edit(2, 1);
		await press("Tab");
		type("a");
		await press("Enter");
		expect(await undo(2)).toEqual(["a", ""]);
		expect(table(ed, "tr").cells).toHaveLength(4);
		expect(await undo(1)).toEqual(["Big small"]);
		expect(table(ed, "tr").cells).toHaveLength(3);
	});
});

describe("K83 a format in between", () => {
	it("K83 is taken back first, the text with its breaks stays, and the cell goes on being edited", async () => {
		const { ed, root, press, type, caret, text, undo, redo } = await edit(1, 1);
		type("ab");
		await press("Enter");
		type("c");
		await tab(root, "cells");
		caret(0, 2);
		click(role(root, "text-bold"));
		await tick();
		expect(cellOf(ed, "tr", 1, 1).runs).toBeDefined();
		expect(await undo(1)).toEqual(["ab\nc"]);
		expect(cellOf(ed, "tr", 1, 1).runs).toBeUndefined();
		expect(cellEdit(ed)).toMatchObject({ r: 1, c: 1 });
		expect(await redo(1)).toEqual(["ab\nc"]);
		expect(cellOf(ed, "tr", 1, 1).runs).toBeDefined();
		expect(text()).toBe("ab\nc");
	});
});
