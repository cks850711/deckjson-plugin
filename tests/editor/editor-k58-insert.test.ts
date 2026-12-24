// @vitest-environment happy-dom
/* K58: with cells selected, the table tab can add a row above or below them and a column to their left
 * or right. */
import { describe, expect, it } from "vitest";
import type { EditorInstance } from "../../src/editor/index";
import { cellEdit, cellOf, cleanUp, dblCell, editRoot, input, open, role, shownText, tab, tick, typeAtCaret } from "./cell-edit-helpers";
import { cellSel, field, hit, press, selectTable, sweep, table } from "./table-cell-helpers";
import { mount } from "../../src/editor/index";

cleanUp();

const ROLES = ["table-row-above", "table-row-below", "table-col-left", "table-col-right"];
const texts = (ed: EditorInstance, id: string) => (field(ed, id, "text") as string[][]).map((r) => r.map((t) => t || ".").join(" "));
const sizes = (ed: EditorInstance, id: string) => {
	const t = table(ed, id) as unknown as { colW: number[]; rowH: number[] };
	return [t.colW.length, t.rowH.length];
};
const shownButtons = (root: Element) => ROLES.filter((r) => role(root, r));

/** `id` selected, its table tab open and the cells from `a` to `b` selected. */
async function selected(id: string, a: [number, number], b: [number, number] = a) {
	const got = await open();
	await selectTable(got.root, got.ed, id);
	await tab(got.root, "structure");
	if (a === b) await hit(got.root, got.ed, id, ...a);
	else await sweep(got.root, got.ed, id, a, b);
	return got;
}

describe("K58 the buttons", () => {
	it("K58 they are there while cells are selected, one or several, and only then", async () => {
		const { ed, root } = await open();
		await selectTable(root, ed, "ta");
		await tab(root, "structure");
		expect(shownButtons(root)).toEqual([]);
		await hit(root, ed, "ta", 1, 1);
		expect(shownButtons(root)).toEqual(ROLES);
		expect(ROLES.map((r) => role(root, r)?.textContent)).toEqual(["上方加列", "下方加列", "左側加欄", "右側加欄"]);
		await sweep(root, ed, "ta", [0, 0], [2, 2]);
		expect(shownButtons(root)).toEqual(ROLES);
		ed.setSelection([]);
		ed.setSelection(["ta"]);
		expect(shownButtons(root)).toEqual([]);
	});

	it("K58 they have English names", async () => {
		const root = document.createElement("div");
		document.body.appendChild(root);
		const zh = await open();
		const ed = await mount(root, { deck: structuredClone(zh.ed.deck), lang: "en", idPrefix: "e", zoom: 1 });
		ed.setSelection(["ta"]);
		ed.cellSel = { id: "ta", r0: 0, c0: 0, r1: 0, c1: 0 };
		await tab(root, "structure");
		expect(ROLES.map((r) => role(root, r)?.textContent)).toEqual(["Row above", "Row below", "Column left", "Column right"]);
		ed.destroy();
	});
});

describe("K58 adding beside the selected cell", () => {
	it.each([
		["table-row-above", ["00 01 02 03", ". . . .", "10 11 12 13", "20 21 22 23", "30 31 32 33"], [2, 2]],
		["table-row-below", ["00 01 02 03", "10 11 12 13", ". . . .", "20 21 22 23", "30 31 32 33"], [1, 2]],
		["table-col-left", ["00 01 . 02 03", "10 11 . 12 13", "20 21 . 22 23", "30 31 . 32 33"], [1, 3]],
		["table-col-right", ["00 01 02 . 03", "10 11 12 . 13", "20 21 22 . 23", "30 31 32 . 33"], [1, 2]],
	] as const)("K58 %s: there, the same cell stays selected, and one undo takes both back", async (button, want, cell) => {
		const { ed, root } = await selected("ta", [1, 2]);
		const before = JSON.stringify(ed.debugState().deck);
		await press(root, button);
		expect(texts(ed, "ta")).toEqual(want);
		const [r, c] = cell;
		expect(cellSel(ed)).toEqual({ r0: r, c0: c, r1: r, c1: c });
		expect(ed.debugState().selection).toEqual(["ta"]);
		expect(shownButtons(root)).toEqual(ROLES);
		ed.undo();
		await tick();
		expect(JSON.stringify(ed.debugState().deck)).toBe(before);
		expect(cellSel(ed)).toEqual({ r0: 1, c0: 2, r1: 1, c1: 2 });
		expect(ed.history.canUndo()).toBe(false);
		ed.redo();
		await tick();
		expect(texts(ed, "ta")).toEqual(want);
		expect(cellSel(ed)).toEqual({ r0: r, c0: c, r1: r, c1: c });
	});

	it("K58 pressed twice it adds two, each beside the same cell", async () => {
		const { ed, root } = await selected("ta", [1, 2]);
		await press(root, "table-row-above");
		await press(root, "table-row-above");
		expect(texts(ed, "ta").slice(0, 5)).toEqual(["00 01 02 03", ". . . .", ". . . .", "10 11 12 13", "20 21 22 23"]);
		expect(cellSel(ed)).toMatchObject({ r0: 3 });
	});

	it.each([
		["table-row-above", 1, "row", { r0: 2, c0: 1, r1: 3, c1: 2 }],
		["table-row-below", 3, "row", { r0: 1, c0: 1, r1: 2, c1: 2 }],
		["table-col-left", 1, "col", { r0: 1, c0: 2, r1: 2, c1: 3 }],
		["table-col-right", 3, "col", { r0: 1, c0: 1, r1: 2, c1: 2 }],
	] as const)("K58 with a block selected %s adds one, at the edge of the block", async (button, at, kind, sel) => {
		const { ed, root } = await selected("ta", [1, 1], [2, 2]);
		await press(root, button);
		expect(sizes(ed, "ta")).toEqual(kind === "row" ? [4, 5] : [5, 4]);
		const t = field(ed, "ta", "text");
		expect(kind === "row" ? t[at] : t.map((r) => r[at])).toEqual(["", "", "", ""]);
		expect(cellSel(ed)).toEqual(sel);
	});

	it("K58 without a selected cell the plus buttons add at the end, with one selected too", async () => {
		const { ed, root } = await selected("ta", [1, 2]);
		await press(root, "table-add-col");
		await press(root, "table-add-row");
		expect(texts(ed, "ta")).toEqual(["00 01 02 03 .", "10 11 12 13 .", "20 21 22 23 .", "30 31 32 33 .", ". . . . ."]);
		expect(cellSel(ed)).toEqual({ r0: 1, c0: 2, r1: 1, c1: 2 });
	});

	it("K58 beside a merged cell it goes outside the whole of it, and one it goes through grows", async () => {
		const { ed, root } = await selected("tm", [1, 1]); // M2: rows 1-2, columns 1-2
		expect(cellSel(ed)).toEqual({ r0: 1, c0: 1, r1: 2, c1: 2 });
		await press(root, "table-row-below");
		expect(texts(ed, "tm")[3]).toBe(". . . . .");
		await press(root, "table-row-above"); // through M3: column 3, rows 0-1
		expect(cellOf(ed, "tm", 0, 3)).toMatchObject({ rowspan: 3 });
		expect(field(ed, "tm", "covered")[1]).toEqual([false, false, false, true, false]);
		expect(cellOf(ed, "tm", 2, 1)).toMatchObject({ rowspan: 2, colspan: 2, text: "11" });
		await press(root, "table-col-left"); // through M1: row 0, columns 0-1
		expect(cellOf(ed, "tm", 0, 0)).toMatchObject({ colspan: 3 });
		expect(cellSel(ed)).toEqual({ r0: 2, c0: 2, r1: 3, c1: 3 });
	});
});

describe("K58 while a cell is edited", () => {
	it("K58 the column goes beside that cell, the edit goes on in it and keeps what was typed", async () => {
		const { ed, root } = await open();
		await selectTable(root, ed, "tr");
		await tab(root, "structure");
		await dblCell(root, ed, "tr", 1, 1);
		typeAtCaret("new");
		input(editRoot(root) as HTMLElement);
		expect(shownButtons(root)).toEqual(ROLES);
		await press(root, "table-col-left");
		await press(root, "table-row-above");
		expect(cellEdit(ed)).toMatchObject({ r: 2, c: 2 });
		expect(shownText(editRoot(root) as HTMLElement)).toBe("new");
		expect(cellOf(ed, "tr", 2, 2).text).toBe("new");
		expect(sizes(ed, "tr")).toEqual([3, 4]);
	});
});
