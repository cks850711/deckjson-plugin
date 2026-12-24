/* K59: a new column or row looks like the one beside it, is empty, and never takes a header's look down. */
import { describe, expect, it } from "vitest";
import { newTable } from "../../src/core/model/insert";
import { defCell, normCell, tableMerge } from "../../src/core/model/table";
import { tableInsertCol, tableInsertRow } from "../../src/core/model/table-insert";
import { tableAddCol, tableAddRow, type TableParts } from "../../src/core/model/table-structure";
import type { TableCell } from "../../src/core/model/types";

type Look = Partial<TableCell>;
const BLUE: Look = { bold: true, sizePt: 16, color: "FFFFFF", fill: "1F3864", align: "center" };
const RED: Look = { sizePt: 14, color: "C00000", fill: "FDECEA", align: "right", valign: "bottom", lineSpacing: 1.5 };
const GREEN: Look = { sizePt: 10, italic: true, color: "00B050", align: "center", valign: "top" };

/** One row per list, one cell per look, each with its place as its text. */
const table = (...rows: Look[][]): TableParts => ({
	colW: (rows[0] ?? []).map(() => 100),
	rowH: rows.map((_, r) => 30 + r),
	cells: rows.map((row, r) => row.map((look, c) => ({ ...defCell(), ...look, text: `${String(r)}${String(c)}` }))),
});
const empty = (look: Look = {}): TableCell => ({ ...defCell(), ...look });
const col = (t: TableParts, c: number) => t.cells.map((row) => row[c]);

describe("K59 a new column", () => {
	it("K59 takes the look of the cell to the left in every row, the header's too", () => {
		const t = table([BLUE, BLUE], [{}, RED], [{}, GREEN]);
		tableAddCol(t);
		expect(col(t, 2)).toEqual([empty(BLUE), empty(RED), empty(GREEN)]);
		tableInsertCol(t, 1);
		expect(col(t, 1)).toEqual([empty(BLUE), empty(), empty()]);
	});

	it("K59 at the very left it takes the look of the cell to the right", () => {
		const t = table([BLUE, {}], [RED, {}]);
		tableInsertCol(t, 0);
		expect(col(t, 0)).toEqual([empty(BLUE), empty(RED)]);
	});

	it("K59 beside a merged cell it takes the look of that one, not of a cell hidden under it", () => {
		const t = table([RED, GREEN, {}], [GREEN, GREEN, {}], [{}, {}, {}]);
		tableMerge(t, 0, 0, 2, 2);
		tableInsertCol(t, 2);
		expect(col(t, 2)).toEqual([empty(RED), empty(RED), empty()]);
	});
});

describe("K59 a new row", () => {
	it("K59 takes the look of the row above, cell by cell, and at the top of the one below", () => {
		const t = table([{}, {}], [RED, GREEN], [{}, {}]);
		tableInsertRow(t, 2);
		expect(t.cells[2]).toEqual([empty(RED), empty(GREEN)]);
		const top = table([RED, GREEN], [{}, {}]);
		tableInsertRow(top, 0);
		expect(top.cells[0]).toEqual([empty(RED), empty(GREEN)]);
	});

	it("K59 right under a header it takes the look and the height of the row below", () => {
		const t = table([BLUE, BLUE], [RED, GREEN]);
		tableInsertRow(t, 1);
		expect(t.cells[1]).toEqual([empty(RED), empty(GREEN)]);
		expect(t.rowH).toEqual([30, 31, 31]);
		expect(t.cells[0]?.map((c) => c.fill)).toEqual(["1F3864", "1F3864"]);
	});

	it("K59 under a header that is all there is it is plain, and the next one is too", () => {
		const t = table([BLUE, BLUE]);
		tableAddRow(t);
		tableAddRow(t);
		expect(t.cells.slice(1)).toEqual([[empty(), empty()], [empty(), empty()]]);
	});

	it.each([
		["only bold", { bold: true }],
		["only a background", { fill: "EEF2F8" }],
	])("K59 a first row that is %s is a header", (_n, look) => {
		const t = table([look, look]);
		tableAddRow(t);
		expect(t.cells[1]).toEqual([empty(), empty()]);
	});

	it("K59 a header with an empty corner is still a header", () => {
		const t = table([{}, BLUE, BLUE], [RED, {}, {}]);
		(t.cells[0]?.[0] as TableCell).text = "";
		tableInsertRow(t, 1);
		expect(t.cells[1]).toEqual([empty(RED), empty(), empty()]);
	});

	it("K59 a first row like any other, or one with a single bold cell, is no header: its look goes on", () => {
		const t = table([RED, { ...GREEN, bold: true }].map((x) => ({ ...x, fill: null })));
		tableAddRow(t);
		expect(t.cells[1]).toEqual([empty({ ...RED, fill: null }), empty({ ...GREEN, bold: true })]);
	});

	it("K59 white, which a pasted table has on every cell, is not a header's background", () => {
		const t = table([{ fill: "FFFFFF", sizePt: 11 }, { fill: "ffffff", sizePt: 11 }]);
		tableAddRow(t);
		expect(t.cells[1]).toEqual([empty({ fill: "FFFFFF", sizePt: 11 }), empty({ fill: "ffffff", sizePt: 11 })]);
	});

	it("K59 a header of two rows held together by a merged cell is one header", () => {
		const t = table([BLUE, BLUE, BLUE], [BLUE, BLUE, BLUE], [RED, GREEN, GREEN]);
		tableMerge(t, 0, 0, 1, 2);
		tableMerge(t, 0, 1, 2, 1);
		tableInsertRow(t, 2);
		expect(t.cells[2]).toEqual([empty(RED), empty(GREEN), empty(GREEN)]);
	});

	it("K59 a title merged down the whole side does not make the last row a header", () => {
		const t = table([BLUE, BLUE], [BLUE, RED], [BLUE, GREEN]);
		tableMerge(t, 0, 0, 1, 3);
		tableAddRow(t);
		expect(t.cells[3]).toEqual([empty(BLUE), empty(GREEN)]);
	});
});

describe("K59 what is copied", () => {
	it("K59 a style all the text of a cell has counts as the cell's, one that only part of it has does not", () => {
		const t = table([{}, {}], [{}, {}]);
		const [a, b] = t.cells[1] as [TableCell, TableCell];
		a.runs = [{ text: "x", bold: true, color: "C00000" }, { text: "y", bold: true, color: "C00000", sub: true }] as TableCell["runs"];
		b.runs = [{ text: "x", bold: true }, { text: "y" }] as TableCell["runs"];
		for (const c of [a, b]) normCell(c as never, {} as never);
		tableAddRow(t);
		expect(t.cells[2]).toEqual([empty({ bold: true, color: "C00000" }), empty()]);
	});

	it("K59 no text, no spans and no border come along, and the cells share nothing", () => {
		const t = table([{}, {}], [RED, RED]);
		const src = t.cells[1]?.[1] as TableCell;
		src.border = { t: { pt: 2, color: "C00000" } };
		tableAddRow(t);
		tableAddCol(t);
		expect(t.cells[2]?.[1]).toEqual(empty(RED));
		expect(new Set(t.cells.flat()).size).toBe(9);
	});

	it("K59 the table the editor inserts: the new header cell looks like the others, new rows are plain", () => {
		const t = newTable("x", (s) => s) as unknown as TableParts;
		tableAddCol(t);
		tableInsertRow(t, 1);
		tableAddRow(t);
		expect(t.cells[0]?.[3]).toEqual(empty({ bold: true, fill: "EEF2F8", align: "center" }));
		expect([...(t.cells[1] ?? []), ...(t.cells[4] ?? [])]).toEqual(Array.from({ length: 8 }, () => empty()));
	});
});
