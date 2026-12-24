// @vitest-environment happy-dom
/* K55: one double-click on another cell or text box starts editing it, also while something else is
 * being edited. The mouse is played as a real browser delivers it: a press that is not cancelled moves
 * the focus to the editor, which is what ends an edit. */
import { describe, expect, it } from "vitest";
import type { EditorInstance } from "../../src/editor/index";
import { cellEdit, cellOf, cellPoint, cleanUp, editRoot, input, key, open, shownText, tick, typeAtCaret } from "./cell-edit-helpers";
import { boxOf, runs } from "./format-helpers";

cleanUp();

interface Spot {
	target: Element;
	x: number;
	y: number;
}

/** The middle of a cell; the node pressed is its td, never the block inside it (a press beside the text). */
function cell(ed: EditorInstance, id: string, r: number, c: number, at?: [number, number]): Spot {
	const [x, y] = cellPoint(ed, id, r, c, at);
	const target = (ed.doc as unknown as { elementsFromPoint: (x: number, y: number) => Element[] }).elementsFromPoint(x, y)[0];
	if (!target) throw new Error("no cell there");
	return { target, x, y };
}
const text = (root: Element): Spot => ({ target: boxOf(root, "t1").querySelector(".txt") ?? boxOf(root, "t1"), x: 750, y: 100 });

function press(ed: EditorInstance, s: Spot): void {
	const init = { bubbles: true, cancelable: true, clientX: s.x, clientY: s.y, pointerId: 1 };
	const inside = document.activeElement?.contains(s.target) === true && document.activeElement !== ed.root;
	const go = s.target.dispatchEvent(new PointerEvent("pointerdown", init));
	if (go && !inside) ed.focusEditor();
	ed.layout.slide.dispatchEvent(new PointerEvent("pointerup", init));
}

/** Double-clicks `at()`. `gap` waits between the two presses as a person does; without it the second
 *  press comes before the timer that ends the edit, as when a slow draw holds the page up. */
async function dbl(ed: EditorInstance, at: () => Spot, gap = true): Promise<void> {
	press(ed, at());
	if (gap) await new Promise((r) => setTimeout(r, 10));
	press(ed, at());
}

/** Types as the browser does: into whatever has the focus, and nowhere when that is not editable. */
function type(ed: EditorInstance, s: string): void {
	const a = document.activeElement as HTMLElement | null;
	if (!a?.hasAttribute("contenteditable")) return;
	typeAtCaret(s);
	input(a);
	ed.handleSelectionChange();
}

const said = (ed: EditorInstance): string => runs(ed, "t1").map((p) => p.map((r) => String(r.text)).join("")).join("/");
const at = (ed: EditorInstance) => {
	const e = cellEdit(ed);
	return e && [e.r, e.c];
};

/** An editor with cell (0, 0) of `tr` edited and "AAA" typed over its text. */
async function editing() {
	const got = await open();
	await dbl(got.ed, () => cell(got.ed, "tr", 0, 0));
	await tick();
	type(got.ed, "AAA");
	return got;
}

describe("K55 a double-click while something else is edited", () => {
	it.each([["with a pause between the presses", true], ["with the second press before the edit has ended", false]])("K55 another cell of the table is edited at once, %s, and both texts are kept", async (_n, gap) => {
		const { ed, root } = await editing();
		await dbl(ed, () => cell(ed, "tr", 1, 1), gap);
		type(ed, "BBB");
		await tick();
		expect(at(ed)).toEqual([1, 1]);
		expect(shownText(editRoot(root) as HTMLElement)).toBe("BBB");
		key(editRoot(root) as HTMLElement, "Escape");
		await tick();
		expect(cellOf(ed, "tr", 0, 0).text).toBe("AAA");
		expect(cellOf(ed, "tr", 1, 1).text).toBe("BBB");
		expect(ed.debugState().selection).toEqual(["tr"]);
		ed.undo();
		expect([cellOf(ed, "tr", 0, 0).text, cellOf(ed, "tr", 1, 1).text]).toEqual(["AAA", ""]);
		ed.undo();
		expect(cellOf(ed, "tr", 0, 0).text).toBe("Hello world");
	});

	it("K55 a cell of another table, with all its text selected", async () => {
		const { ed } = await editing();
		await dbl(ed, () => cell(ed, "ta", 2, 3));
		await tick();
		expect(cellEdit(ed)).toMatchObject({ id: "ta", r: 2, c: 3, sel: { o0: 0, o1: 2 } });
		expect(ed.debugState().selection).toEqual(["ta"]);
		expect(cellOf(ed, "tr", 0, 0).text).toBe("AAA");
	});

	it.each([[true], [false]])("K55 a text box, from a cell (pause: %s)", async (gap) => {
		const { ed, root } = await editing();
		await dbl(ed, () => text(root), gap);
		type(ed, "BBB");
		await tick();
		expect(ed.debugState().editing).toBe("t1");
		expect(cellEdit(ed)).toBeNull();
		expect(said(ed)).toBe("BBB");
		expect(cellOf(ed, "tr", 0, 0).text).toBe("AAA");
	});

	it.each([[true], [false]])("K55 a cell, from a text box (pause: %s)", async (gap) => {
		const { ed, root } = await open();
		await dbl(ed, () => text(root));
		await tick();
		type(ed, "AAA");
		await dbl(ed, () => cell(ed, "tr", 1, 1), gap);
		type(ed, "BBB");
		await tick();
		expect(at(ed)).toEqual([1, 1]);
		expect(shownText(editRoot(root) as HTMLElement)).toBe("BBB");
		expect(said(ed)).toBe("AAA");
	});

	it("K55 beside the text of the cell being edited: it is edited again with what was typed", async () => {
		const { ed, root } = await editing();
		await dbl(ed, () => ({ ...cell(ed, "tr", 0, 0, [0.9, 0.9]) }));
		await tick();
		expect(at(ed)).toEqual([0, 0]);
		expect(shownText(editRoot(root) as HTMLElement)).toBe("AAA");
		expect(cellEdit(ed)).toMatchObject({ sel: { o0: 0, o1: 3 } });
	});

	it("K55 on the text being edited the presses are the browser's: the edit goes on and nothing is selected again", async () => {
		const { ed, root } = await editing();
		const block = editRoot(root) as HTMLElement;
		const p = cell(ed, "tr", 0, 0);
		await dbl(ed, () => ({ ...p, target: block }));
		await tick();
		expect(editRoot(root)).toBe(block);
		expect(cellEdit(ed)).toMatchObject({ sel: { o0: 3, o1: 3 } });
		/* They do not count towards a double-click once the edit has ended. */
		key(block, "Escape");
		press(ed, p);
		await tick();
		expect(ed.debugState().editing).toBeNull();
	});

	it("K55 one press on another cell only ends the edit, as before", async () => {
		const { ed } = await editing();
		press(ed, cell(ed, "tr", 1, 1));
		await new Promise((r) => setTimeout(r, 10));
		expect(ed.debugState().editing).toBeNull();
		expect(ed.debugState().selection).toEqual(["tr"]);
		expect(cellOf(ed, "tr", 0, 0).text).toBe("AAA");
	});
});

describe("K55 keys sent before the page is drawn", () => {
	/* A chart makes a draw take about a second, and the next one waits for it. */
	const slow = (ed: EditorInstance): void => {
		const render = ed.render.bind(ed);
		ed.render = () => new Promise<void>((done) => setTimeout(() => void render().then(done), 30));
	};

	it("K55 the cell has the focus as soon as the second press has been handled, and keeps what is typed", async () => {
		const { ed, root } = await editing();
		slow(ed);
		await dbl(ed, () => cell(ed, "tr", 0, 1));
		expect((document.activeElement as HTMLElement).closest("td")?.dataset).toMatchObject({ r: "0", c: "1" });
		type(ed, "BBB");
		await new Promise((r) => setTimeout(r, 100));
		expect(shownText(editRoot(root) as HTMLElement)).toBe("BBB");
	});

	it("K55 the text box has the focus as soon as the second press has been handled, and keeps what is typed", async () => {
		const { ed, root } = await editing();
		slow(ed);
		await dbl(ed, () => text(root));
		expect(boxOf(root, "t1").contains(document.activeElement)).toBe(true);
		type(ed, "BBB");
		await new Promise((r) => setTimeout(r, 100));
		expect(said(ed)).toBe("BBB");
		expect(ed.debugState().editing).toBe("t1");
	});
});
