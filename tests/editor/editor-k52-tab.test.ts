// @vitest-environment happy-dom
/* K52: Tab and Shift+Tab move between the cells of the table being edited, as in PowerPoint. */
import { describe, expect, it } from "vitest";
import type { EditorInstance } from "../../src/editor/index";
import { cellEdit, cellOf, cleanUp, dblCell, editRoot, input, key, open, shownText, tab, table, tick, typeAtCaret } from "./cell-edit-helpers";
import { press as push } from "./format-helpers";

cleanUp();

type At = [number, number];

async function edit(id: string, r: number, c: number) {
	const got = await open();
	await dblCell(got.root, got.ed, id, r, c);
	return got;
}

const at = (ed: EditorInstance): At => {
	const e = cellEdit(ed);
	if (!e) throw new Error("no cell is being edited");
	return [e.r, e.c];
};

/** Presses Tab in the block being edited, as the browser delivers it. */
async function press(root: Element, init: KeyboardEventInit = {}): Promise<KeyboardEvent> {
	const e = key(editRoot(root) as HTMLElement, "Tab", init);
	await tick();
	return e;
}
const tabKey = (root: Element) => press(root);
const backTab = (root: Element) => press(root, { shiftKey: true });

function type(root: Element, s: string): void {
	typeAtCaret(s);
	input(editRoot(root) as HTMLElement);
}

const rowH = (ed: EditorInstance, id: string): number[] => (table(ed, id) as unknown as { rowH: number[] }).rowH;
const rows = (ed: EditorInstance, id: string): number => rowH(ed, id).length;

/* The cells of `tm` that no merged cell covers, in reading order. */
const TM: At[] = [[0, 0], [0, 2], [0, 3], [0, 4], [1, 0], [1, 1], [1, 4], [2, 0], [2, 3], [3, 0], [3, 1], [3, 2], [3, 3], [3, 4]];

describe("K52 Tab to another cell", () => {
	it("K52 Tab edits the cell to the right with all its text selected, and keeps what was typed", async () => {
		const { ed, root } = await edit("tr", 0, 0);
		type(root, "one");
		const e = await tabKey(root);
		expect(e.defaultPrevented).toBe(true);
		expect(at(ed)).toEqual([0, 1]);
		expect(cellEdit(ed)).toMatchObject({ sel: { o0: 0, o1: 6 } });
		expect(cellOf(ed, "tr", 0, 0).text).toBe("one");
		const block = editRoot(root) as HTMLElement;
		expect(block.closest("td")?.dataset).toMatchObject({ r: "0", c: "1" });
		expect(shownText(block)).toBe("Styled");
		expect(document.activeElement).toBe(block);
		expect(ed.debugState().editing).toBe("tr");
		expect(ed.debugState().selection).toEqual(["tr"]);
		expect(root.querySelectorAll(".el td [contenteditable]")).toHaveLength(1);
	});

	it("K52 the focus is in the next cell as soon as the key has been handled", async () => {
		const { root } = await edit("tr", 0, 0);
		key(editRoot(root) as HTMLElement, "Tab");
		const a = document.activeElement as HTMLElement;
		expect(a.closest("td")?.dataset).toMatchObject({ r: "0", c: "1" });
		key(a, "Tab");
		expect((document.activeElement as HTMLElement).closest("td")?.dataset).toMatchObject({ r: "1", c: "0" });
	});

	it("K52 Shift+Tab goes back to the cell to the left", async () => {
		const { ed, root } = await edit("tr", 1, 1);
		type(root, "x");
		const e = await backTab(root);
		expect(e.defaultPrevented).toBe(true);
		expect(at(ed)).toEqual([1, 0]);
		expect(cellOf(ed, "tr", 1, 1).text).toBe("x");
	});

	it("K52 at the end of a row Tab goes to the next row, and Shift+Tab back up", async () => {
		const { ed, root } = await edit("tr", 0, 1);
		await tabKey(root);
		expect(at(ed)).toEqual([1, 0]);
		await backTab(root);
		expect(at(ed)).toEqual([0, 1]);
	});

	it("K52 passes over the cells a merged cell covers, both ways", async () => {
		const { ed, root } = await edit("tm", 0, 0);
		const seen: At[] = [at(ed)];
		for (let i = 1; i < TM.length; i++) {
			await tabKey(root);
			seen.push(at(ed));
		}
		expect(seen).toEqual(TM);
		const back: At[] = [at(ed)];
		for (let i = 1; i < TM.length; i++) {
			await backTab(root);
			back.push(at(ed));
		}
		expect(back).toEqual([...TM].reverse());
		expect(rows(ed, "tm")).toBe(4);
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K52 Shift+Tab in the first cell stays there", async () => {
		const { ed, root } = await edit("tr", 0, 0);
		type(root, "ab");
		const block = editRoot(root);
		const e = await backTab(root);
		expect(e.defaultPrevented).toBe(true);
		expect(at(ed)).toEqual([0, 0]);
		expect(editRoot(root)).toBe(block);
		expect(shownText(block as HTMLElement)).toBe("ab");
		expect(document.activeElement).toBe(block);
	});

	it("K52 leaves no undo step for cells that were only passed through", async () => {
		const { ed, root } = await edit("tr", 0, 0);
		await tabKey(root);
		await tabKey(root);
		key(editRoot(root) as HTMLElement, "Escape");
		await tick();
		expect(ed.history.canUndo()).toBe(false);
		expect(ed.debugState().selection).toEqual(["tr"]);
	});
});

describe("K52 Tab in the last cell", () => {
	it("K52 adds a row like the + Row button does and edits its first cell", async () => {
		const { ed, root } = await edit("tr", 2, 1);
		await tabKey(root);
		expect(rows(ed, "tr")).toBe(4);
		expect(rowH(ed, "tr")[3]).toBe(40);
		expect(at(ed)).toEqual([3, 0]);
		expect(cellEdit(ed)).toMatchObject({ sel: { o0: 0, o1: 0 } });
		expect(cellOf(ed, "tr", 3, 1)).toMatchObject({ text: "", colspan: 1, covered: false });
		expect(document.activeElement).toBe(editRoot(root));
		expect(editRoot(root)?.closest("td")?.dataset).toMatchObject({ r: "3", c: "0" });
	});

	it("K52 one undo takes the row away and keeps what was typed before", async () => {
		const { ed, root } = await edit("tr", 2, 1);
		type(root, "kept");
		await tabKey(root);
		key(editRoot(root) as HTMLElement, "Escape");
		await tick();
		ed.undo();
		await tick();
		expect(rows(ed, "tr")).toBe(3);
		expect(cellOf(ed, "tr", 2, 1).text).toBe("kept");
		ed.undo();
		await tick();
		expect(cellOf(ed, "tr", 2, 1).text).toBe("Big small");
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K52 text typed in the new row is its own undo step, after the row's", async () => {
		const { ed, root } = await edit("tr", 2, 1);
		await tabKey(root);
		type(root, "new");
		await tabKey(root);
		expect(at(ed)).toEqual([3, 1]);
		key(editRoot(root) as HTMLElement, "Escape");
		await tick();
		expect(cellOf(ed, "tr", 3, 0).text).toBe("new");
		ed.undo();
		await tick();
		expect(cellOf(ed, "tr", 3, 0).text).toBe("");
		expect(rows(ed, "tr")).toBe(4);
		ed.undo();
		await tick();
		expect(rows(ed, "tr")).toBe(3);
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K52 counts a merged cell by where it starts, so a covered corner is not the last cell", async () => {
		const got = await open();
		const t = table(got.ed, "tm");
		/* Merge the two bottom right cells: (3,3) is now the last one. */
		Object.assign(t.cells[3]?.[3] as object, { colspan: 2 });
		Object.assign(t.cells[3]?.[4] as object, { covered: true });
		await got.ed.render();
		await dblCell(got.root, got.ed, "tm", 3, 3);
		await tabKey(got.root);
		expect(rows(got.ed, "tm")).toBe(5);
		expect(at(got.ed)).toEqual([4, 0]);
	});

	it("K52 a Tab that arrives before the new row is drawn does not move the focus away", async () => {
		const { ed, root } = await edit("tr", 2, 1);
		key(editRoot(root) as HTMLElement, "Tab");
		const e = key(document.activeElement as HTMLElement, "Tab");
		/* Not drawn yet: the editor itself holds the focus. */
		expect(e.target).toBe(root);
		expect(e.defaultPrevented).toBe(true);
		await tick();
		expect(rows(ed, "tr")).toBe(4);
		/* Once nothing is edited, Tab on the editor is the browser's again. */
		key(editRoot(root) as HTMLElement, "Escape");
		await tick();
		expect(key(root as HTMLElement, "Tab").defaultPrevented).toBe(false);
	});

	it("K52 the + Row button of the panel and Tab give the same table", async () => {
		const byTab = await edit("tr", 2, 1);
		await tabKey(byTab.root);
		key(editRoot(byTab.root) as HTMLElement, "Escape");
		await tick();
		const byButton = await open();
		byButton.ed.setSelection(["tr"]);
		await tab(byButton.root, "structure");
		await push("table-add-row", byButton.root);
		expect(table(byTab.ed, "tr")).toEqual(table(byButton.ed, "tr"));
	});
});

describe("K52 keys that are not a move", () => {
	it("K52 leaves a Tab of an input method to it", async () => {
		const { ed, root } = await edit("tr", 0, 0);
		expect((await press(root, { isComposing: true })).defaultPrevented).toBe(false);
		expect(at(ed)).toEqual([0, 0]);
	});

	it.each(["ctrlKey", "metaKey", "altKey"] as const)("K52 does not move with %s held", async (mod) => {
		const { ed, root } = await edit("tr", 0, 0);
		expect((await press(root, { [mod]: true })).defaultPrevented).toBe(true);
		expect(at(ed)).toEqual([0, 0]);
	});
});
