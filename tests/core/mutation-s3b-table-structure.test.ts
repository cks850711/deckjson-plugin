/* Tests added after the stage 3b mutation run: deleting columns and rows of a table and where its handles go (K19). */
import { describe, expect, it } from "vitest";
import type { SnapGuides } from "../../src/core/model/snap";
import { rowDragHeight, tableDeleteCol, tableDeleteRow, tableEdges, type TableParts } from "../../src/core/model/table-structure";
import { defCell, tableMerge } from "../../src/core/model/table";
import type { TableCell } from "../../src/core/model/types";

const guides: SnapGuides = { stage: { w: 1280, h: 720 }, zones: [] };
const cell = (text: string): TableCell => ({ ...defCell(), text });
const table = (cols: number, rows: number): TableParts => ({
	colW: Array<number>(cols).fill(100),
	rowH: Array<number>(rows).fill(30),
	cells: Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => cell(`${String(r)}${String(c)}`))),
});
const spans = (t: TableParts): string[] => t.cells.map((row) => row.map((c) => (c.covered ? "x" : `${String(c.colspan)}${String(c.rowspan)}:${c.text}`)).join(" "));

describe("deleting a column", () => {
	it("S3b-mut K19 a merged cell to the left of the deleted column, or to the right of it, keeps its width", () => {
		const left = table(5, 1);
		tableMerge(left, 0, 0, 2, 1); /* columns 0-1 */
		tableDeleteCol(left, 3);
		expect(spans(left)[0]).toBe("21:00 x 11:02 11:04");
		const right = table(5, 1);
		tableMerge(right, 0, 3, 2, 1); /* columns 3-4 */
		tableDeleteCol(right, 1);
		expect(spans(right)[0]).toBe("11:00 11:02 21:03 x");
	});

	it("S3b-mut K19 a merged cell that ends just before the deleted column is not cut", () => {
		const t = table(4, 1);
		tableMerge(t, 0, 0, 2, 1);
		tableDeleteCol(t, 2);
		expect(spans(t)[0]).toBe("21:00 x 11:03");
	});

	it("S3b-mut K19 a merged cell the column cuts through is one column narrower, and one that starts in it moves on with its text", () => {
		const through = table(4, 1);
		tableMerge(through, 0, 0, 3, 1);
		tableDeleteCol(through, 1);
		expect(spans(through)[0]).toBe("21:00 x 11:03");
		const starts = table(4, 1);
		tableMerge(starts, 0, 1, 2, 1);
		tableDeleteCol(starts, 1);
		expect(spans(starts)[0]).toBe("11:00 11:01 11:03");
		const startsWide = table(5, 1);
		tableMerge(startsWide, 0, 1, 3, 1);
		tableDeleteCol(startsWide, 1);
		expect(spans(startsWide)[0]).toBe("11:00 21:01 x 11:04");
	});

	it("S3b-mut K19 a covered cell, a plain cell and an index outside the table change nothing but the removed column", () => {
		const t = table(3, 2);
		tableDeleteCol(t, -1);
		tableDeleteCol(t, 3);
		expect(t.colW).toHaveLength(3);
		const single = table(1, 1);
		tableDeleteCol(single, 0);
		expect(single.colW).toHaveLength(1);
		tableDeleteCol(t, 2);
		expect(t.colW).toHaveLength(2);
		expect(spans(t)).toEqual(["11:00 11:01", "11:10 11:11"]);
	});

	it("S3b-mut K19 a covered cell that still carries a span is not treated as a merged cell", () => {
		const t = table(3, 1);
		const c = t.cells[0]?.[0];
		if (!c) throw new Error("no cell");
		c.covered = true;
		c.colspan = 3;
		tableDeleteCol(t, 1);
		expect(t.cells[0]?.[0]?.colspan).toBe(3);
	});
});

describe("deleting a row", () => {
	it("S3b-mut K19 a merged cell above or below the deleted row keeps its height", () => {
		const above = table(1, 5);
		tableMerge(above, 0, 0, 1, 2);
		tableDeleteRow(above, 3);
		expect(above.cells.map((r) => [r[0]?.rowspan, r[0]?.covered])).toEqual([[2, false], [1, true], [1, false], [1, false]]);
		const below = table(1, 5);
		tableMerge(below, 3, 0, 1, 2);
		tableDeleteRow(below, 1);
		expect(below.cells.map((r) => [r[0]?.rowspan, r[0]?.covered])).toEqual([[1, false], [1, false], [2, false], [1, true]]);
	});

	it("S3b-mut K19 a merged cell that ends just before the deleted row is not cut", () => {
		const t = table(1, 4);
		tableMerge(t, 0, 0, 1, 2);
		tableDeleteRow(t, 2);
		expect(t.cells.map((r) => [r[0]?.rowspan, r[0]?.covered])).toEqual([[2, false], [1, true], [1, false]]);
	});

	it("S3b-mut K19 a merged cell the row cuts through is one row shorter, and one that starts in it moves down with its text", () => {
		const through = table(1, 4);
		tableMerge(through, 0, 0, 1, 3);
		tableDeleteRow(through, 1);
		expect(through.cells.map((r) => [r[0]?.rowspan, r[0]?.covered, r[0]?.text])).toEqual([[2, false, "00"], [1, true, "20"], [1, false, "30"]]);
		const starts = table(2, 4);
		tableMerge(starts, 1, 0, 1, 2);
		tableDeleteRow(starts, 1);
		expect(starts.cells.map((r) => [r[0]?.rowspan, r[0]?.covered, r[0]?.text])).toEqual([[1, false, "00"], [1, false, "10"], [1, false, "30"]]);
	});

	it("S3b-mut K19 a merged cell that would move below the last row is dropped with its row, without an error", () => {
		const t = table(1, 2);
		const last = t.cells[1]?.[0];
		if (!last) throw new Error("no cell");
		last.rowspan = 2;
		expect(() => {
			tableDeleteRow(t, 1);
		}).not.toThrow();
		expect(t.rowH).toHaveLength(1);
	});

	it("S3b-mut K19 an index outside the table and the last row change nothing", () => {
		const t = table(2, 3);
		tableDeleteRow(t, -1);
		tableDeleteRow(t, 3);
		expect(t.rowH).toHaveLength(3);
		const single = table(2, 1);
		tableDeleteRow(single, 0);
		expect(single.rowH).toHaveLength(1);
	});

	it("S3b-mut K19 a table whose cell list is shorter than its row list is still handled", () => {
		const t = table(2, 3);
		t.cells.length = 1;
		expect(() => {
			tableDeleteRow(t, 0);
		}).not.toThrow();
		expect(t.rowH).toHaveLength(2);
	});
});

describe("dragging a row handle and where the rows are", () => {
	it("S3b-mut K19 the bottom edge of the row snaps, counted from the table's top and the rows above it", () => {
		const el = { x: 100, y: 60, colW: [100], rowH: [100, 50], cells: [] as TableCell[][] };
		/* The bottom edge would be at 60 + 100 + 50 + 508 = 718 and snaps to the stage's bottom edge, 720. */
		expect(rowDragHeight(el, 1, 50, 508, guides, 1)).toBe(560);
		expect(rowDragHeight(el, 0, 100, 0, guides, 1)).toBe(100);
	});

	it("S3b-mut K19 the drawn rows are used only when every one of them has a height", () => {
		const el: TableParts = { colW: [10, 20], rowH: [30, 40], cells: [] };
		const all = tableEdges(el, [{ top: 0, h: 35 }, { top: 35, h: 45 }]);
		expect(all.rowTop).toEqual([0, 35]);
		expect(all.rowH).toEqual([35, 45]);
		const partly = tableEdges(el, [{ top: 0, h: 35 }, { top: 35, h: 0 }]);
		expect(partly.rowTop).toEqual([0, 30]);
		expect(partly.rowH).toEqual([30, 40]);
		expect(partly.colLeft).toEqual([0, 10]);
	});
});
