// @vitest-environment happy-dom
/* K75: while text is edited, a double-click selects the word under the pointer and a triple-click the paragraph. The
 * browser selects both (it knows the words of each language) while the button goes down; happy-dom does not, so the
 * tests set the selection Chrome makes and look at what the editor leaves of it. */
import { describe, expect, it } from "vitest";
import { cellEdit, cleanUp, dblCell, editRoot, open, select } from "./cell-edit-helpers";
import { cleanUpBlocks, editing, para, presses, setRange, tick } from "./text-block-helpers";

cleanUpBlocks();
cleanUp();

const release = (n: Element, detail: number) => n.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true, detail, button: 0 }));
const THREE = [para("Hello brave world"), para("second line"), para("")];

describe("K75 double-click while text is edited", () => {
	it.each(["t1", "s1"])("K75 the first double-click on %s starts editing with all the text selected", async (id) => {
		const h = await editing(THREE, id);
		expect(h.ed.debugState()).toMatchObject({ editing: id, textSel: { p0: 0, o0: 0, p1: 2, o1: 0 } });
	});

	it.each(["t1", "s1"])("K75 another one on the text of %s is left to the browser, and the word it selects stays selected", async (id) => {
		const h = await editing(THREE, id);
		const area = h.area();
		for (const e of presses(h.textOf(0).parentElement as Element, 2)) expect(e.defaultPrevented).toBe(false);
		setRange(h.textOf(0), 6, h.textOf(0), 11);
		release(area, 2);
		h.ed.handleSelectionChange();
		await tick();
		await h.ed.render();
		expect(h.area().textContent).toBe("Hello brave worldsecond line");
		expect(String(document.getSelection())).toBe("brave");
		expect(h.ed.debugState()).toMatchObject({ editing: id, textSel: { p0: 0, o0: 6, p1: 0, o1: 11 } });
	});
});

describe("K75 triple-click while text is edited", () => {
	it.each(["t1", "s1"])("K75 in %s it selects the paragraph and not the start of the next one", async (id) => {
		const h = await editing(THREE, id);
		/* Chrome puts the end of the selection at the start of the next paragraph. */
		setRange(h.textOf(0), 0, h.lines()[1], 0);
		release(h.area(), 3);
		expect(h.ed.debugState().textSel).toEqual({ p0: 0, o0: 0, p1: 0, o1: 17 });
		expect(String(document.getSelection())).toBe("Hello brave world");
	});

	it("K75 a drag that goes on over the next paragraph keeps both, and an empty paragraph gives a caret", async () => {
		const h = await editing([...THREE, para("last")]);
		setRange(h.textOf(0), 0, h.lines()[2], 0);
		release(h.area(), 3);
		expect(h.ed.debugState().textSel).toEqual({ p0: 0, o0: 0, p1: 1, o1: 11 });
		setRange(h.lines()[2] as HTMLElement, 0, h.lines()[3], 0);
		release(h.area(), 3);
		expect(h.ed.debugState().textSel).toEqual({ p0: 2, o0: 0, p1: 2, o1: 0 });
	});

	it("K75 the last paragraph, a selection made with two clicks and one inside a paragraph stay as they are", async () => {
		const h = await editing([para("one two"), para("three")]);
		setRange(h.textOf(1), 0, h.textOf(1), 5);
		release(h.area(), 3);
		expect(String(document.getSelection())).toBe("three");
		setRange(h.textOf(0), 0, h.textOf(1), 0);
		release(h.area(), 2);
		const s = document.getSelection() as Selection;
		expect([s.focusNode, s.focusOffset]).toEqual([h.textOf(1), 0]);
	});
});

describe("K75 in a table cell", () => {
	/* Cell (2, 0) of `tr` is "line one\nline two". */
	it("K75 a triple-click selects the line and not the break after it", async () => {
		const { ed, root } = await open();
		await dblCell(root, ed, "tr", 2, 0);
		expect(cellEdit(ed)?.sel).toEqual({ o0: 0, o1: 17 });
		const area = editRoot(root) as HTMLElement;
		select(ed, area, 0, 9);
		release(area, 3);
		expect(cellEdit(ed)?.sel).toEqual({ o0: 0, o1: 8 });
		select(ed, area, 9, 17);
		release(area, 3);
		expect(cellEdit(ed)?.sel).toEqual({ o0: 9, o1: 17 });
	});

	it("K75 a double-click is left to the browser", async () => {
		const { ed, root } = await open();
		await dblCell(root, ed, "tr", 0, 0);
		const area = editRoot(root) as HTMLElement;
		for (const e of presses(area, 2)) expect(e.defaultPrevented).toBe(false);
		select(ed, area, 6, 11);
		release(area, 2);
		await ed.render();
		expect(cellEdit(ed)?.sel).toEqual({ o0: 6, o1: 11 });
		expect(String(document.getSelection())).toBe("world");
	});
});
