import { describe, expect, it } from "vitest";
import { defCell } from "../../src/core/model/table";
import {
	FIT_PAD,
	MIN_COL_W,
	MIN_ROW_H,
	colDragWidth,
	fittedRowHeights,
	rowDragHeight,
	tableAddCol,
	tableAddRow,
	tableDeleteCol,
	tableDeleteRow,
	tableEdges,
	type TableParts,
} from "../../src/core/model/table-structure";
import type { SnapGuides } from "../../src/core/model/snap";
import type { TableCell } from "../../src/core/model/types";

const guides: SnapGuides = { stage: { w: 1280, h: 720 }, zones: [] };
const cell = (text: string): TableCell => ({ ...defCell(), text });
const grid = (rows: number, cols: number): TableCell[][] => Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => cell(`${String(r)}${String(c)}`)));
const table = (colW: number[], rowH: number[]): TableParts & { x: number; y: number } => ({ x: 100, y: 60, colW, rowH, cells: grid(rowH.length, colW.length) });
const texts = (t: TableParts): string[][] => t.cells.map((row) => row.map((c) => (c.covered ? "~" : c.text)));

describe("K19 adding a column or a row", () => {
	it("K19 a new column is as wide as the last one and every row gets a default cell", () => {
		const t = table([100, 120], [30, 40]);
		tableAddCol(t);
		expect(t.colW).toEqual([100, 120, 120]);
		expect(t.cells.map((r) => r.length)).toEqual([3, 3]);
		expect(t.cells[0]?.[2]).toEqual(defCell());
	});

	it("K19 a new row is as tall as the last one and has a default cell in every column", () => {
		const t = table([100, 120], [30, 40]);
		tableAddRow(t);
		expect(t.rowH).toEqual([30, 40, 40]);
		expect(t.cells).toHaveLength(3);
		expect(t.cells[2]).toEqual([defCell(), defCell()]);
	});

	it("K19 a table with no columns or rows left falls back to 100 wide and 26 tall", () => {
		const t: TableParts = { colW: [], rowH: [], cells: [] };
		tableAddCol(t);
		tableAddRow(t);
		expect(t.colW).toEqual([100]);
		expect(t.rowH).toEqual([26]);
	});

	it("K19 the new cells are not shared with each other", () => {
		const t = table([100], [30]);
		tableAddCol(t);
		tableAddCol(t);
		const a = t.cells[0]?.[1];
		const b = t.cells[0]?.[2];
		expect(a).not.toBe(b);
		if (a) a.text = "x";
		expect(b?.text).toBe("");
	});
});

describe("K19 deleting a column or a row", () => {
	it("K19 deleting a column drops its width and its cells and leaves the other widths alone", () => {
		const t = table([100, 120, 140], [30, 30]);
		tableDeleteCol(t, 1);
		expect(t.colW).toEqual([100, 140]);
		expect(texts(t)).toEqual([["00", "02"], ["10", "12"]]);
	});

	it("K19 deleting a row drops its height and its cells", () => {
		const t = table([100, 100], [30, 40, 50]);
		tableDeleteRow(t, 0);
		expect(t.rowH).toEqual([40, 50]);
		expect(texts(t)).toEqual([["10", "11"], ["20", "21"]]);
	});

	it("K19 the last column and the last row cannot be deleted", () => {
		const t = table([100], [30]);
		tableDeleteCol(t, 0);
		tableDeleteRow(t, 0);
		expect(t.colW).toEqual([100]);
		expect(t.rowH).toEqual([30]);
		expect(texts(t)).toEqual([["00"]]);
	});

	it("K19 a column that cuts through a merged cell shrinks its span", () => {
		const t = table([100, 100, 100], [30, 30]);
		const m = t.cells[0]?.[0];
		if (!m) throw new Error("no cell");
		Object.assign(m, { colspan: 3 });
		for (const c of [1, 2]) Object.assign(t.cells[0]?.[c] ?? {}, { covered: true });
		tableDeleteCol(t, 1);
		expect(t.cells[0]?.[0]?.colspan).toBe(2);
		expect(t.cells[0]).toHaveLength(2);
	});

	it("K19 deleting the column a merged cell starts in moves the cell to the next column with one column less", () => {
		const t = table([100, 100, 100], [30, 30]);
		const m = t.cells[0]?.[1];
		if (!m) throw new Error("no cell");
		Object.assign(m, { colspan: 2, text: "M" });
		Object.assign(t.cells[0]?.[2] ?? {}, { covered: true });
		tableDeleteCol(t, 1);
		expect(t.cells[0]?.[1]).toMatchObject({ text: "M", colspan: 1, covered: false });
		expect(t.colW).toEqual([100, 100]);
	});

	it("K19 a row that cuts through a merged cell shrinks its span, and the row it starts in hands it down", () => {
		const t = table([100, 100], [30, 30, 30]);
		Object.assign(t.cells[0]?.[0] ?? {}, { rowspan: 3, text: "M" });
		for (const r of [1, 2]) Object.assign(t.cells[r]?.[0] ?? {}, { covered: true });
		tableDeleteRow(t, 1);
		expect(t.cells[0]?.[0]?.rowspan).toBe(2);
		tableDeleteRow(t, 0);
		expect(t.cells[0]?.[0]).toMatchObject({ text: "M", rowspan: 1, covered: false });
		expect(t.rowH).toEqual([30]);
	});
});

describe("K19 dragging the handles of a table", () => {
	it("K19 a column takes the width the pointer leaves its right edge at", () => {
		const t = table([130, 130, 130, 130], [40]);
		expect(colDragWidth(t, 1, 130, 40, guides, 1)).toBe(170);
		expect(colDragWidth(t, 1, 130, -30, guides, 1)).toBe(100);
	});

	it("K19 a column cannot be narrower than 16 px and a row not shorter than 12 px", () => {
		const t = table([130, 130], [40, 40]);
		expect(colDragWidth(t, 0, 130, -999, guides, 1)).toBe(MIN_COL_W);
		expect(rowDragHeight(t, 0, 40, -999, guides, 1)).toBe(MIN_ROW_H);
		expect([MIN_COL_W, MIN_ROW_H]).toEqual([16, 12]);
	});

	it("K19 the right edge of a column sticks to the slide's centre line within 6 px", () => {
		const t = { ...table([130, 130, 130, 130], [40]), x: 100 };
		/* The last column's right edge is at 100 + 520 = 620; the centre line is at 640. */
		expect(colDragWidth(t, 3, 130, 15, guides, 1)).toBe(640 - (100 + 390));
		expect(colDragWidth(t, 3, 130, 10, guides, 1)).toBe(140);
	});

	it("K19 the bottom edge of a row sticks to the centre line within 6 px", () => {
		const t = { ...table([100], [40, 40, 40]), y: 300 };
		/* Row 0's bottom edge is at 340; the centre line is at 360. */
		expect(rowDragHeight(t, 0, 40, 17, guides, 1)).toBe(60);
		expect(rowDragHeight(t, 0, 40, 5, guides, 1)).toBe(45);
	});

	it("K19 the width is rounded to a whole pixel", () => {
		const t = table([100, 100], [40]);
		expect(colDragWidth(t, 0, 100, 10.6, guides, 1)).toBe(111);
	});
});

describe("K19 the places of the handles", () => {
	it("K19 columns are cut by their widths and rows by the drawn row heights when there are some", () => {
		const t = table([100, 120], [30, 40]);
		expect(tableEdges(t, null)).toEqual({ colLeft: [0, 100], colW: [100, 120], rowTop: [0, 30], rowH: [30, 40] });
		expect(tableEdges(t, [{ top: 0, h: 36 }, { top: 36, h: 40 }])).toEqual({ colLeft: [0, 100], colW: [100, 120], rowTop: [0, 36], rowH: [36, 40] });
	});

	it("K19 drawn rows that are not all there (or not drawn at all) are ignored", () => {
		const t = table([100], [30, 40]);
		expect(tableEdges(t, [{ top: 0, h: 36 }]).rowH).toEqual([30, 40]);
		expect(tableEdges(t, [{ top: 0, h: 0 }, { top: 0, h: 0 }]).rowH).toEqual([30, 40]);
	});
});

describe("K19 fitting the rows to their content", () => {
	it("K19 every row gets what its content needs plus 10 px, and never less than 12 px", () => {
		expect(FIT_PAD).toBe(10);
		expect(fittedRowHeights([20, 60, 1])).toEqual([30, 70, 12]);
	});
});
