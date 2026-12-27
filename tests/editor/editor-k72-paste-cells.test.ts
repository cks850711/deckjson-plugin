// @vitest-environment happy-dom
/* K72: copy, cut and paste of table cells. With cells selected, what is copied is those cells, and a paste goes
 * into the table from the selected cell on; with no cell selected a paste adds a table as before. */
import { describe, expect, it } from "vitest";
import type { EditorInstance } from "../../src/editor/index";
import { cellEdit, dblCell, editRoot, open as openWithTr, shownText } from "./cell-edit-helpers";
import { clipEvent, copyOut, ELLIPSE, pasteIn, wrap, type Rec } from "./clipboard-helpers";
import { sleep, table as html, td } from "./paste-table-helpers";
import { cellSel, cleanUp, hit, open, selectTable, sweep, table, tick } from "./table-cell-helpers";

cleanUp();

const texts = (ed: EditorInstance, id: string): string[][] => table(ed, id).cells.map((row) => row.map((c) => (c.covered ? "." : String(c.text))));
const count = (ed: EditorInstance): number => ed.elements().length;
const els = (ed: EditorInstance): Rec[] => ed.elements() as unknown as Rec[];
const read = (text: string): Rec[] => (JSON.parse(text) as { elements: Rec[] }).elements;

/** An editor with table `id` selected and the cells from `a` to `b` highlighted. */
async function highlighted(id: string, a: [number, number], b: [number, number] = a) {
	const got = await open();
	await selectTable(got.root, got.ed, id);
	if (a[0] === b[0] && a[1] === b[1]) await hit(got.root, got.ed, id, ...a);
	else await sweep(got.root, got.ed, id, a, b);
	expect(cellSel(got.ed)).not.toBeNull();
	return got;
}

/** Pastes html and waits until `done`: the table is measured first. */
async function pasteHtml(root: Element, markup: string, done: () => boolean): Promise<Event> {
	const e = clipEvent("paste", { "text/html": markup, "text/plain": "x" });
	root.dispatchEvent(e);
	for (let i = 0; i < 200 && !done(); i++) await sleep(5);
	await tick();
	return e;
}

describe("K72 cells into cells", () => {
	it("K72 several cells copied and pasted at another cell go in from that cell on, as one undo step", async () => {
		const { ed, root } = await highlighted("ta", [0, 0], [1, 1]);
		const before = structuredClone(ed.debugState().deck);
		const { text } = copyOut(root);
		expect(read(text)).toHaveLength(1);
		expect(read(text)[0]).toMatchObject({ type: "table", colW: [100, 100], rowH: [40, 40] });
		await hit(root, ed, "ta", 2, 2);
		const n = count(ed);
		const e = await pasteIn(root, text);
		expect(e.defaultPrevented).toBe(true);
		expect(count(ed)).toBe(n);
		expect(texts(ed, "ta")).toEqual([["00", "01", "02", "03"], ["10", "11", "12", "13"], ["20", "21", "00", "01"], ["30", "31", "10", "11"]]);
		expect(ed.debugState().selection).toEqual(["ta"]);
		expect(cellSel(ed)).toEqual({ r0: 2, c0: 2, r1: 3, c1: 3 });
		ed.undo();
		await tick();
		expect(ed.debugState().deck).toEqual(before);
		ed.redo();
		await tick();
		expect(texts(ed, "ta")[3]).toEqual(["30", "31", "10", "11"]);
	});

	it("K72 with several cells highlighted the paste starts at the first of them", async () => {
		const { ed, root } = await highlighted("ta", [0, 0], [0, 1]);
		const { text } = copyOut(root);
		await sweep(root, ed, "ta", [3, 3], [2, 1]);
		await pasteIn(root, text);
		expect(texts(ed, "ta").slice(2)).toEqual([["20", "00", "01", "23"], ["30", "31", "32", "33"]]);
	});

	it("K72 cells go into another table, and columns and rows are added for what reaches past it", async () => {
		const { ed, root } = await highlighted("ta", [0, 0], [1, 1]);
		const { text } = copyOut(root);
		await selectTable(root, ed, "tm");
		await hit(root, ed, "tm", 3, 4);
		await pasteIn(root, text);
		expect(texts(ed, "tm").map((r) => r.slice(4))).toEqual([["04", ""], ["14", ""], [".", ""], ["00", "01"], ["10", "11"]]);
		expect(cellSel(ed)).toEqual({ r0: 3, c0: 4, r1: 4, c1: 5 });
		ed.undo();
		await tick();
		expect(texts(ed, "tm")).toHaveLength(4);
		expect(cellSel(ed)).toEqual({ r0: 3, c0: 4, r1: 3, c1: 4 });
	});

	it("K72 undo of a paste that split merged cells selects no part of one", async () => {
		const { ed, root } = await highlighted("ta", [0, 0], [0, 1]);
		const { text } = copyOut(root);
		await selectTable(root, ed, "tm");
		await hit(root, ed, "tm", 1, 0);
		await pasteIn(root, text);
		expect(cellSel(ed)).toEqual({ r0: 1, c0: 0, r1: 1, c1: 1 });
		ed.undo();
		await tick();
		expect(table(ed, "tm").cells[1]?.[1]).toMatchObject({ colspan: 2, rowspan: 2 });
		expect(cellSel(ed)).toEqual({ r0: 1, c0: 0, r1: 1, c1: 0 });
		ed.redo();
		await tick();
		expect(cellSel(ed)).toEqual({ r0: 1, c0: 0, r1: 1, c1: 1 });
		ed.undo();
		await tick();
		expect(cellSel(ed)).toEqual({ r0: 1, c0: 0, r1: 1, c1: 0 });
	});

	it("K72 a whole table copied goes into the cells too when a cell is selected", async () => {
		const { ed, root } = await open();
		await selectTable(root, ed, "ta");
		const { text } = copyOut(root);
		expect((read(text)[0] as { colW: number[] }).colW).toHaveLength(4);
		await selectTable(root, ed, "tm");
		await hit(root, ed, "tm", 0, 4);
		const n = count(ed);
		await pasteIn(root, text);
		expect(count(ed)).toBe(n);
		expect(texts(ed, "tm")[0]?.slice(4)).toEqual(["00", "01", "02", "03"]);
	});

	it("K72 cut empties the cells it copied and leaves the table", async () => {
		const { ed, root } = await highlighted("ta", [0, 0], [0, 1]);
		const { text } = copyOut(root, "cut");
		await tick();
		expect(texts(ed, "ta")[0]).toEqual(["", "", "02", "03"]);
		await hit(root, ed, "ta", 3, 0);
		await pasteIn(root, text);
		expect(texts(ed, "ta")[3]).toEqual(["00", "01", "32", "33"]);
		ed.undo();
		ed.undo();
		await tick();
		expect(texts(ed, "ta")[0]).toEqual(["00", "01", "02", "03"]);
		expect(ed.history.canUndo()).toBe(false);
	});
});

describe("K72 what still adds an element", () => {
	it("K72 with only the table selected the copied cells come as a table of their own", async () => {
		const { ed, root } = await highlighted("ta", [1, 1], [2, 2]);
		const { text } = copyOut(root);
		await selectTable(root, ed, "tm");
		const n = count(ed);
		await pasteIn(root, text);
		expect(count(ed)).toBe(n + 1);
		expect(els(ed).at(-1)).toMatchObject({ type: "table", colW: [100, 100], rowH: [40, 40] });
	});

	it("K72 with nothing or something else selected too, beside the table it came from", async () => {
		for (const ids of [[], ["t1"]]) {
			const { ed, root } = await highlighted("ta", [1, 1], [2, 2]);
			const { text } = copyOut(root);
			ed.setSelection(ids);
			const n = count(ed);
			await pasteIn(root, text);
			expect(count(ed)).toBe(n + 1);
			expect(els(ed).at(-1)).toMatchObject({ x: 116, y: 56 });
		}
	});

	it("K72 something that is not one table is added to the page, cell selected or not", async () => {
		for (const list of [[ELLIPSE], [ELLIPSE, { type: "table", x: 0, y: 0, colW: [50], rowH: [20], cells: [[{ text: "q" }]] }]]) {
			const { ed, root } = await highlighted("ta", [0, 0]);
			const n = count(ed);
			await pasteIn(root, wrap(list));
			expect(count(ed)).toBe(n + list.length);
			expect(texts(ed, "ta")[0]?.[0]).toBe("00");
		}
	});
});

describe("K72 cells from outside", () => {
	const t2 = { type: "table", x: 0, y: 0, colW: [50, 50], rowH: [20], cells: [[{ text: "p" }, { text: "q" }]] };

	it("K72 a table from a spreadsheet goes into the cells, at the one fixed size and on white", async () => {
		const { ed, root } = await highlighted("ta", [2, 2]);
		const n = count(ed);
		const e = await pasteHtml(root, html([[td("A"), td("B")], [td("C", 'colspan="2"')]]), () => texts(ed, "ta")[2]?.[2] === "A");
		expect(e.defaultPrevented).toBe(true);
		expect(count(ed)).toBe(n);
		expect(texts(ed, "ta").slice(2)).toEqual([["20", "21", "A", "B"], ["30", "31", "C", "."]]);
		expect(table(ed, "ta").cells[2]?.[2]).toMatchObject({ sizePt: 10.5, fill: "FFFFFF" });
		expect(cellSel(ed)).toEqual({ r0: 2, c0: 2, r1: 3, c1: 3 });
		ed.undo();
		await tick();
		expect(texts(ed, "ta")[2]).toEqual(["20", "21", "22", "23"]);
	});

	it("K72 the table being gone by the time the paste is measured, it comes as a table of its own", async () => {
		const { ed, root } = await highlighted("ta", [1, 1]);
		root.dispatchEvent(clipEvent("paste", { "text/html": html([[td("A")]]) }));
		ed.commitUndo();
		ed.elements().splice(0, 1);
		ed.setSelection([]);
		const n = count(ed);
		for (let i = 0; i < 200 && count(ed) === n; i++) await sleep(5);
		expect(count(ed)).toBe(n + 1);
	});

	it("K72 scripts in links are taken off, a table that is no table is refused and nothing changes", async () => {
		const { ed, root } = await highlighted("ta", [0, 0]);
		await pasteIn(root, wrap([{ ...t2, cells: [[{ text: "p", runs: [{ text: "p", link: { url: "javascript:alert(1)" } }] }, { text: "q" }]] }]));
		expect(texts(ed, "ta")[0]?.slice(0, 2)).toEqual(["p", "q"]);
		expect(JSON.stringify(ed.debugState().deck)).not.toContain("javascript");
		const before = JSON.stringify(ed.debugState().deck);
		const steps = ed.history.top();
		await pasteIn(root, wrap([{ type: "table", x: 0, y: 0, cells: "no" }]));
		expect(JSON.stringify(ed.debugState().deck)).toBe(before);
		expect(ed.history.top()).toBe(steps);
	});

	it("K72 far too many columns are refused", async () => {
		const { ed, root } = await highlighted("ta", [0, 0]);
		const before = JSON.stringify(ed.debugState().deck);
		const n = 300;
		await pasteIn(root, wrap([{ ...t2, colW: Array<number>(n).fill(10), cells: [Array.from({ length: n }, () => ({ text: "x" }))] }]));
		expect(JSON.stringify(ed.debugState().deck)).toBe(before);
		expect(ed.history.canUndo()).toBe(false);
	});
});

describe("K72 while a cell is edited", () => {
	it("K72 copied cells go into the text as text, tabs between them, never as code", async () => {
		const { ed, root } = await openWithTr();
		await selectTable(root, ed, "ta");
		await sweep(root, ed, "ta", [0, 0], [1, 1]);
		const { text } = copyOut(root);
		await dblCell(root, ed, "tr", 0, 0);
		const block = editRoot(root) as HTMLElement;
		block.dispatchEvent(clipEvent("paste", { "text/plain": text }));
		expect(shownText(block)).toBe("00\t01\n10\t11");
		expect(cellEdit(ed)).toMatchObject({ r: 0, c: 0 });
	});
});
