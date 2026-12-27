// @vitest-environment happy-dom
/* K74: a Tab in the last cell adds a row; Mod+Z takes it away again while the cells go on being edited. */
import { afterEach, describe, expect, it } from "vitest";
import type { EditorInstance } from "../../src/editor/index";
import { cellEdit, cellOf, cleanUp, dblCell, editRoot, input, key, open, role, select, shownText, table, tick, typeAtCaret } from "./cell-edit-helpers";

cleanUp();
afterEach(() => void Reflect.deleteProperty(document, "execCommand"));

/** The browser's own undo of the block, one character at a time: happy-dom has none. As in a browser, the steps
 *  of a block that is no longer on the page do nothing. */
function browser() {
	type Step = [block: HTMLElement, content: Node[]];
	const undos: Step[] = [];
	const redos: Step[] = [];
	const step = (block: HTMLElement): Step => [block, Array.from(block.childNodes, (n) => n.cloneNode(true))];
	const go = (from: typeof undos, to: typeof undos, inputType: string): boolean => {
		const s = from.pop();
		if (!s?.[0].isConnected) return false;
		to.push(step(s[0]));
		s[0].replaceChildren(...s[1]);
		input(s[0], { inputType });
		return true;
	};
	Object.defineProperty(document, "execCommand", { configurable: true, value: (cmd: string) => (cmd === "undo" ? go(undos, redos, "historyUndo") : go(redos, undos, "historyRedo")) });
	return {
		type(root: Element, s: string): void {
			for (const ch of s) {
				const block = editRoot(root) as HTMLElement;
				undos.push(step(block));
				redos.length = 0;
				typeAtCaret(ch);
				input(block, { inputType: "insertText" });
			}
		},
	};
}

async function edit(id = "tr", r = 2, c = 1) {
	const got = await open();
	const b = browser();
	await dblCell(got.root, got.ed, id, r, c);
	const { ed, root } = got;
	/** The key as the shell delivers it: what the editor does not use goes on to the browser. */
	const z = async (shiftKey = false) => {
		const e = new KeyboardEvent("keydown", { key: "z", metaKey: true, shiftKey, bubbles: true, cancelable: true });
		const used = ed.handleKey(e);
		expect(e.defaultPrevented).toBe(used);
		if (!used) (document as unknown as { execCommand: (c: string) => boolean }).execCommand(shiftKey ? "redo" : "undo");
		await tick();
	};
	const tab = async () => {
		key(editRoot(root) as HTMLElement, "Tab");
		await tick();
	};
	return { ed, root, z, tab, type: (s: string) => b.type(root, s) };
}

const rows = (ed: EditorInstance): number => table(ed, "tr").cells.length;
const at = (ed: EditorInstance): [number, number] | null => {
	const e = cellEdit(ed);
	return e && [e.r, e.c];
};
/** The cell being edited on screen, and that the keyboard is in it. */
function shown(root: Element): string {
	const block = editRoot(root) as HTMLElement;
	expect(document.activeElement).toBe(block);
	return shownText(block);
}

describe("K74 taking back the row a Tab added", () => {
	it("K74 Mod+Z right after the Tab removes the row and goes on editing the cell it came from", async () => {
		const { ed, root, z, tab } = await edit();
		await tab();
		expect(rows(ed)).toBe(4);
		await z();
		expect(rows(ed)).toBe(3);
		expect(ed.debugState().editing).toBe("tr");
		expect(at(ed)).toEqual([2, 1]);
		expect(shown(root)).toBe("Big small");
		expect(cellEdit(ed)?.sel).toEqual({ o0: 9, o1: 9 });
		expect(ed.debugState().selection).toEqual(["tr"]);
	});

	it("K74 what was typed before the Tab stays, and what is typed next goes on after it", async () => {
		const { ed, root, z, tab, type } = await edit();
		type("kept");
		await tab();
		await z();
		expect(rows(ed)).toBe(3);
		expect(shown(root)).toBe("kept");
		type("!");
		key(editRoot(root) as HTMLElement, "Escape");
		await tick();
		expect(cellOf(ed, "tr", 2, 1).text).toBe("kept!");
		ed.undo();
		await tick();
		expect(cellOf(ed, "tr", 2, 1).text).toBe("kept");
	});

	it("K74 text typed in the new row goes first, and only then the row", async () => {
		const { ed, root, z, tab, type } = await edit();
		await tab();
		type("ab");
		await z();
		expect(shown(root)).toBe("a");
		await z();
		expect(shown(root)).toBe("");
		expect(rows(ed)).toBe(4);
		expect(at(ed)).toEqual([3, 0]);
		await z();
		expect(rows(ed)).toBe(3);
		expect(at(ed)).toEqual([2, 1]);
		expect(shown(root)).toBe("Big small");
	});

	it("K74 redo brings the row back, then the text typed in it", async () => {
		const { ed, root, z, tab, type } = await edit();
		type("kept");
		await tab();
		type("ab");
		for (let i = 0; i < 3; i++) await z();
		expect(rows(ed)).toBe(3);
		await z(true);
		expect(rows(ed)).toBe(4);
		expect(at(ed)).toEqual([3, 0]);
		expect(shown(root)).toBe("");
		await z(true);
		expect(shown(root)).toBe("ab");
		expect(cellOf(ed, "tr", 2, 1).text).toBe("kept");
		/* And all the way back again. */
		await z();
		expect(shown(root)).toBe("");
		await z();
		expect(rows(ed)).toBe(3);
		expect(shown(root)).toBe("kept");
	});

	it("K74 redo in the new row first redoes what the browser took back", async () => {
		const { ed, root, z, tab, type } = await edit();
		await tab();
		type("ab");
		await z();
		await z(true);
		expect(shown(root)).toBe("ab");
		expect(rows(ed)).toBe(4);
	});

	it("K74 a line break in the new row does not stand in the way", async () => {
		const { ed, root, z, tab, type } = await edit();
		await tab();
		type("a");
		key(editRoot(root) as HTMLElement, "Enter");
		/* The browser has no step for the break, and its steps from before it are for another text. */
		Reflect.deleteProperty(document, "execCommand");
		Object.defineProperty(document, "execCommand", { configurable: true, value: () => false });
		await z();
		expect(shown(root)).toBe("");
		expect(rows(ed)).toBe(4);
		await z();
		expect(rows(ed)).toBe(3);
	});

	it("K74 from another cell of the new row, the cells are taken back one after the other", async () => {
		const { ed, root, z, tab, type } = await edit();
		await tab();
		type("new");
		await tab();
		expect(at(ed)).toEqual([3, 1]);
		await z();
		expect(at(ed)).toEqual([3, 0]);
		expect(shown(root)).toBe("");
		expect(rows(ed)).toBe(4);
		await z();
		expect(rows(ed)).toBe(3);
		expect(at(ed)).toEqual([2, 1]);
	});

	it("K74 two rows go one at a time", async () => {
		const { ed, z, tab } = await edit();
		for (let i = 0; i < 3; i++) await tab();
		expect(rows(ed)).toBe(5);
		await z();
		expect([rows(ed), at(ed)]).toEqual([4, [3, 1]]);
		await z();
		expect([rows(ed), at(ed)]).toEqual([3, [2, 1]]);
	});

	it("K74 a format given in the new row is taken back before the row", async () => {
		const { ed, root, z, tab, type } = await edit();
		await tab();
		type("ab");
		select(ed, editRoot(root) as HTMLElement, 0, 2);
		ed.handleKey(new KeyboardEvent("keydown", { key: "b", metaKey: true, cancelable: true }));
		await tick();
		for (let i = 0; i < 4 && rows(ed) === 4; i++) await z();
		expect(rows(ed)).toBe(3);
		expect(at(ed)).toEqual([2, 1]);
	});

	it("K74 Mod+Z that comes before the new row is drawn takes it back too", async () => {
		const { ed, root } = await edit();
		key(editRoot(root) as HTMLElement, "Tab");
		expect(ed.handleKey(new KeyboardEvent("keydown", { key: "z", metaKey: true, cancelable: true }))).toBe(true);
		await tick();
		expect(rows(ed)).toBe(3);
		expect(at(ed)).toEqual([2, 1]);
		expect(shown(root)).toBe("Big small");
	});

	it("K74 the undo and redo buttons do the same", async () => {
		const { ed, root, tab } = await edit();
		await tab();
		const btn = (r: string) => role(root, r) as unknown as HTMLButtonElement;
		expect([btn("tb-undo").disabled, btn("tb-redo").disabled]).toEqual([false, true]);
		btn("tb-undo").click();
		await tick();
		expect(rows(ed)).toBe(3);
		expect(at(ed)).toEqual([2, 1]);
		expect([btn("tb-undo").disabled, btn("tb-redo").disabled]).toEqual([true, false]);
		btn("tb-redo").click();
		await tick();
		expect(rows(ed)).toBe(4);
		expect(at(ed)).toEqual([3, 0]);
	});
});

describe("K74 what stays as it was", () => {
	it("K74 without a new row the key is the browser's, whatever was changed before", async () => {
		const { ed, tab } = await edit("tr", 0, 0);
		const z = () => ed.handleKey(new KeyboardEvent("keydown", { key: "z", metaKey: true, cancelable: true }));
		expect(z()).toBe(false);
		await tab();
		expect(z()).toBe(false);
		expect(at(ed)).toEqual([0, 1]);
	});

	it("K74 steps from before the cells were edited are left alone", async () => {
		const { ed, root, z, tab } = await edit();
		key(editRoot(root) as HTMLElement, "Escape");
		await tick();
		ed.commitUndo();
		(ed.elements().find((e) => e.id === "tr") as { x: number }).x = 610;
		await ed.render();
		await dblCell(root, ed, "tr", 2, 1);
		await tab();
		await z();
		expect(rows(ed)).toBe(3);
		await z();
		expect(table(ed, "tr").x).toBe(610);
		expect(at(ed)).toEqual([2, 1]);
	});

	it("K74 the row of an edit that has ended is not taken back from the next one", async () => {
		const { ed, root, z, tab } = await edit();
		await tab();
		key(editRoot(root) as HTMLElement, "Escape");
		await tick();
		await dblCell(root, ed, "tr", 0, 0);
		await z();
		expect(rows(ed)).toBe(4);
		expect(at(ed)).toEqual([0, 0]);
	});

	it("K74 an input method that is composing keeps the key", async () => {
		const { ed, root, tab } = await edit();
		await tab();
		const block = editRoot(root) as HTMLElement;
		block.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
		expect(ed.handleKey(new KeyboardEvent("keydown", { key: "z", metaKey: true, cancelable: true }))).toBe(false);
		expect(rows(ed)).toBe(4);
	});
});
