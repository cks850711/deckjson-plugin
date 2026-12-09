/* Tests added after the stage 3b mutation run: the highlighted range of a table and what merging does (K20). */
import { describe, expect, it } from "vitest";
import { anchorCell, mergeKind, mergeSel, normalizeCellSel, scopedCells, unmergeSel, type CellSel } from "../../src/core/model/table-cells";
import { defCell, tableMerge } from "../../src/core/model/table";
import type { TableCell } from "../../src/core/model/types";

const cell = (text: string): TableCell => ({ ...defCell(), text });
const table = (rows: number, cols: number) => ({
	id: "t",
	colW: Array<number>(cols).fill(100),
	rowH: Array<number>(rows).fill(30),
	cells: Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => cell(`${String(r)}${String(c)}`))),
});
const sel = (r0: number, c0: number, r1: number, c1: number): CellSel => ({ id: "t", r0, c0, r1, c1 });
const spans = (t: ReturnType<typeof table>) => t.cells.map((row) => row.map((c) => (c.covered ? "x" : `${String(c.colspan)}${String(c.rowspan)}`)).join(" "));

describe("a range that has to grow more than once", () => {
	/* A block met later in the scan can reach a block the scan already passed, so one pass is not enough. */
	it("S3b-mut K20 growing upward over one merged cell then takes in the one above it", () => {
		const t = table(7, 4);
		tableMerge(t, 1, 0, 1, 2); /* rows 1-2, column 0: scanned before the next one */
		tableMerge(t, 2, 2, 1, 3); /* rows 2-4, column 2: touches the range, reaches up to row 2 */
		expect(normalizeCellSel(t, 4, 0, 4, 2)).toEqual(sel(1, 0, 4, 2));
	});

	it("S3b-mut K20 growing to the left over one merged cell then takes in the one to its left", () => {
		const t = table(5, 5);
		tableMerge(t, 2, 0, 2, 1); /* row 2, columns 0-1 */
		tableMerge(t, 3, 1, 3, 1); /* row 3, columns 1-3: touches the range, reaches left to column 1 */
		expect(normalizeCellSel(t, 2, 3, 3, 3)).toEqual(sel(2, 0, 3, 3));
	});

	it("S3b-mut K20 growing to the right over one merged cell then takes in the one above and to the right", () => {
		const t = table(5, 5);
		tableMerge(t, 2, 2, 2, 1); /* row 2, columns 2-3: only touches once the range reaches column 2 */
		tableMerge(t, 3, 0, 3, 1); /* row 3, columns 0-2 */
		expect(normalizeCellSel(t, 2, 0, 3, 0)).toEqual(sel(2, 0, 3, 3));
	});

	it("S3b-mut K20 a covered cell that still carries a span is not a merged cell of its own", () => {
		const t = table(4, 4);
		const c = t.cells[0]?.[1];
		if (!c) throw new Error("no cell");
		c.covered = true;
		c.colspan = 3;
		expect(normalizeCellSel(t, 0, 0, 0, 0)).toEqual(sel(0, 0, 0, 0));
	});

	it("S3b-mut K20 a cell that spans only along one axis is a merged cell", () => {
		const t = table(4, 4);
		tableMerge(t, 1, 1, 1, 2);
		expect(normalizeCellSel(t, 2, 1, 2, 1)).toEqual(sel(1, 1, 2, 1));
		const u = table(4, 4);
		tableMerge(u, 1, 1, 2, 1);
		expect(normalizeCellSel(u, 1, 2, 1, 2)).toEqual(sel(1, 1, 1, 2));
	});

	it("S3b-mut K20 cells beyond the declared rows and columns do not count, and missing rows do not stop it", () => {
		const t = table(2, 2);
		t.cells.push([cell("20"), cell("21")]);
		const extra = t.cells[2]?.[0];
		if (extra) {
			extra.colspan = 2;
			extra.rowspan = 2;
		}
		t.cells[0]?.push(cell("02"));
		const first = t.cells[0]?.[2];
		if (first) {
			first.colspan = 2;
			first.rowspan = 2;
		}
		expect(normalizeCellSel(t, 1, 1, 1, 1)).toEqual(sel(1, 1, 1, 1));
		const short = table(3, 2);
		short.cells.length = 1;
		expect(normalizeCellSel(short, 0, 0, 2, 1)).toEqual(sel(0, 0, 2, 1));
	});
});

describe("what the merge button does", () => {
	it("S3b-mut K20 exactly one merged cell can be unmerged; a bigger or smaller range merges", () => {
		const wide = table(3, 4);
		tableMerge(wide, 0, 1, 2, 1);
		expect(mergeKind(wide, sel(0, 1, 0, 2))).toBe("unmerge");
		expect(mergeKind(wide, sel(0, 1, 1, 2))).toBe("merge");
		expect(mergeKind(wide, sel(0, 1, 0, 3))).toBe("merge");
		const tall = table(4, 3);
		tableMerge(tall, 1, 0, 1, 2);
		expect(mergeKind(tall, sel(1, 0, 2, 0))).toBe("unmerge");
		expect(mergeKind(tall, sel(1, 0, 2, 1))).toBe("merge");
		expect(mergeKind(tall, sel(1, 0, 3, 0))).toBe("merge");
	});

	it("S3b-mut K20 a single plain cell does nothing and any two cells merge", () => {
		const t = table(3, 3);
		expect(mergeKind(t, sel(1, 1, 1, 1))).toBeNull();
		expect(mergeKind(t, sel(1, 1, 1, 2))).toBe("merge");
		expect(mergeKind(t, sel(1, 1, 2, 1))).toBe("merge");
		expect(mergeKind(t, sel(0, 0, 2, 2))).toBe("merge");
	});

	it("S3b-mut K20 a range outside the table has no merged cell to unmerge", () => {
		const t = table(2, 2);
		expect(mergeKind(t, sel(5, 5, 5, 5))).toBeNull();
		expect(mergeKind(t, sel(5, 5, 6, 6))).toBe("merge");
	});

	it("S3b-mut K20 a range that starts away from the corner merges from its own top left cell", () => {
		const t = table(4, 4);
		mergeSel(t, sel(1, 1, 2, 2));
		expect(spans(t)).toEqual(["11 11 11 11", "11 22 x 11", "11 x x 11", "11 11 11 11"]);
		const row = table(3, 4);
		mergeSel(row, sel(1, 1, 1, 2));
		expect(spans(row)).toEqual(["11 11 11 11", "11 21 x 11", "11 11 11 11"]);
		const two = table(3, 3);
		mergeSel(two, sel(0, 1, 1, 1));
		expect(spans(two)).toEqual(["11 12 11", "11 x 11", "11 11 11"]);
		const col = table(4, 3);
		mergeSel(col, sel(1, 2, 3, 2));
		expect(spans(col)).toEqual(["11 11 11", "11 11 13", "11 11 x", "11 11 x"]);
	});

	it("S3b-mut K20 merging a single cell leaves a merged cell that starts there as it is", () => {
		const t = table(3, 3);
		tableMerge(t, 0, 0, 2, 2);
		mergeSel(t, sel(0, 0, 0, 0));
		expect(spans(t)[0]).toBe("22 x 11");
	});

	it("S3b-mut K20 unmerging brings the covered cells back and shrinks the range to the anchor", () => {
		const t = table(3, 3);
		tableMerge(t, 1, 1, 2, 2);
		expect(unmergeSel(t, sel(1, 1, 2, 2))).toEqual(sel(1, 1, 1, 1));
		expect(spans(t)).toEqual(["11 11 11", "11 11 11", "11 11 11"]);
	});
});

describe("which cells a style reaches", () => {
	it("S3b-mut K20 a highlight on cells that are all covered falls back to the whole table", () => {
		const t = table(2, 3);
		tableMerge(t, 0, 0, 2, 1);
		const all = scopedCells(t, sel(0, 1, 0, 1)).map((c) => c.text);
		expect(all).toEqual(["00", "02", "10", "11", "12"]);
	});

	it("S3b-mut K20 a highlight outside the table falls back to the whole table", () => {
		const t = table(2, 2);
		expect(scopedCells(t, sel(4, 4, 5, 5))).toHaveLength(4);
	});

	it("S3b-mut K20 a highlight that is partly outside gives only the cells that exist", () => {
		const t = table(2, 2);
		t.cells.length = 1;
		expect(scopedCells(t, sel(0, 0, 1, 0)).map((c) => c.text)).toEqual(["00"]);
	});

	it("S3b-mut K20 the panel reads the cell at the highlight's corner, and nothing when that is outside", () => {
		const t = table(3, 3);
		expect(anchorCell(t, sel(1, 2, 2, 2))?.text).toBe("12");
		expect(anchorCell(t, sel(7, 0, 7, 0))).toBeUndefined();
	});

	it("S3b-mut K20 with no highlight the panel reads the first cell, even when no cell is uncovered or none exists", () => {
		const t = table(2, 2);
		expect(anchorCell(t, null)?.text).toBe("00");
		const covered = table(1, 2);
		for (const c of covered.cells.flat()) c.covered = true;
		expect(anchorCell(covered, null)?.text).toBe("00");
		expect(anchorCell({ colW: [], rowH: [], cells: [] }, null)).toBeUndefined();
	});
});
