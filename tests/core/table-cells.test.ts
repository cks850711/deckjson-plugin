import { describe, expect, it } from "vitest";
import { anchorCell, mergeKind, mergeSel, normalizeCellSel, scopedCells, setCellStyle, unmergeSel, type CellSel } from "../../src/core/model/table-cells";
import { MD_DEF } from "../../src/core/model/text";
import { applyBorder, defCell, tableMerge, type BorderMode } from "../../src/core/model/table";
import type { BorderLine, TableCell } from "../../src/core/model/types";

const cell = (text: string): TableCell => ({ ...defCell(), text });
const grid = (rows: number, cols: number): TableCell[][] => Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => cell(`${String(r)}${String(c)}`)));
/** A table of `rows` x `cols` cells, each 100 x 30. */
const table = (rows: number, cols: number) => ({ id: "t", colW: Array<number>(cols).fill(100), rowH: Array<number>(rows).fill(30), cells: grid(rows, cols), border: null as BorderLine | null });
const sel = (r0: number, c0: number, r1: number, c1: number): CellSel => ({ id: "t", r0, c0, r1, c1 });
const at = (t: ReturnType<typeof table>, r: number, c: number): TableCell => {
	const x = t.cells[r]?.[c];
	if (!x) throw new Error(`no cell ${String(r)},${String(c)}`);
	return x;
};
const RED: BorderLine = { pt: 2, color: "E63946" };

/** 5 x 5 with a block across row 0 (cols 0-1), a 2 x 2 block at (1,1) and a block down column 4 (rows 0-1). */
function merged() {
	const t = table(5, 5);
	tableMerge(t, 0, 0, 2, 1);
	tableMerge(t, 1, 1, 2, 2);
	tableMerge(t, 0, 4, 1, 2);
	return t;
}

describe("K20 the highlighted range", () => {
	it("K20 the range is the rectangle between the two cells, whichever corner the drag started in", () => {
		const t = table(4, 4);
		expect(normalizeCellSel(t, 0, 1, 2, 2)).toEqual(sel(0, 1, 2, 2));
		expect(normalizeCellSel(t, 2, 2, 0, 1)).toEqual(sel(0, 1, 2, 2));
		expect(normalizeCellSel(t, 1, 1, 1, 1)).toEqual(sel(1, 1, 1, 1));
	});

	it("K20 a range that leaves the table is cut to it", () => {
		const t = table(3, 3);
		expect(normalizeCellSel(t, -2, -1, 9, 9)).toEqual(sel(0, 0, 2, 2));
	});

	it("K20 a range that touches part of a merged cell grows to the whole merged cell", () => {
		const t = merged();
		expect(normalizeCellSel(t, 1, 0, 1, 1)).toEqual(sel(1, 0, 2, 2));
		expect(normalizeCellSel(t, 0, 0, 0, 0)).toEqual(sel(0, 0, 0, 1));
	});

	it("K20 growing over one merged cell can pull in the next one", () => {
		const t = merged();
		/* (0,1) to (1,1) touches M1 and M2, and M2's reach touches nothing more. */
		expect(normalizeCellSel(t, 0, 1, 1, 1)).toEqual(sel(0, 0, 2, 2));
		/* (0,0) to (1,0) takes M1, whose width reaches column 1, and the grown range then touches M2. */
		expect(normalizeCellSel(t, 0, 0, 1, 0)).toEqual(sel(0, 0, 2, 2));
	});

	it("K20 a range that only borders a merged cell is left as it is", () => {
		const t = merged();
		expect(normalizeCellSel(t, 3, 0, 3, 3)).toEqual(sel(3, 0, 3, 3));
		expect(normalizeCellSel(t, 0, 2, 0, 3)).toEqual(sel(0, 2, 0, 3));
	});

	it("K20 a drag to the covered part of a merged cell counts as that merged cell", () => {
		const t = merged();
		expect(normalizeCellSel(t, 4, 4, 1, 4)).toEqual(sel(0, 4, 4, 4));
	});

	it("K20 the range grows over a chain of merged cells", () => {
		const t = table(4, 4);
		tableMerge(t, 0, 1, 1, 2); /* A: column 1, rows 0-1 */
		tableMerge(t, 0, 2, 2, 1); /* B: row 0, columns 2-3 */
		tableMerge(t, 1, 3, 1, 2); /* C: column 3, rows 1-2 */
		/* Cells (1,1) and (1,2) touch only A; with A the range reaches (0,2), which B owns; with B it reaches (1,3), which C owns. */
		expect(normalizeCellSel(t, 1, 1, 1, 2)).toEqual(sel(0, 1, 2, 3));
	});
});

describe("K20 merging and unmerging", () => {
	it("K20 the button is merge for two cells or more, unmerge for exactly one merged cell, none for a plain single cell", () => {
		const t = merged();
		expect(mergeKind(t, sel(2, 0, 2, 0))).toBeNull();
		expect(mergeKind(t, sel(2, 0, 3, 0))).toBe("merge");
		expect(mergeKind(t, sel(0, 0, 0, 1))).toBe("unmerge");
		expect(mergeKind(t, sel(1, 1, 2, 2))).toBe("unmerge");
		expect(mergeKind(t, sel(0, 0, 2, 2))).toBe("merge");
	});

	it("K20 merging keeps the top left cell, marks the others covered and leaves their text where it is", () => {
		const t = table(3, 3);
		mergeSel(t, sel(0, 0, 1, 1));
		expect([at(t, 0, 0).colspan, at(t, 0, 0).rowspan, at(t, 0, 0).covered]).toEqual([2, 2, false]);
		expect([at(t, 0, 1).covered, at(t, 1, 0).covered, at(t, 1, 1).covered]).toEqual([true, true, true]);
		expect([at(t, 0, 1).text, at(t, 1, 1).text]).toEqual(["01", "11"]);
		expect(at(t, 2, 2).covered).toBe(false);
	});

	it("K20 merging a range with older merges inside it replaces them with the new block", () => {
		const t = merged();
		mergeSel(t, sel(0, 0, 2, 2));
		expect([at(t, 0, 0).colspan, at(t, 0, 0).rowspan]).toEqual([3, 3]);
		expect([at(t, 1, 1).colspan, at(t, 1, 1).rowspan, at(t, 1, 1).covered]).toEqual([1, 1, true]);
	});

	it("K20 merging a single cell or an unmerged range of one cell changes nothing", () => {
		const t = table(2, 2);
		mergeSel(t, sel(0, 0, 0, 0));
		expect(t.cells.flat().every((c) => !c.covered && c.colspan === 1 && c.rowspan === 1)).toBe(true);
	});

	it("K20 unmerging gives every covered cell back and shrinks the range to the anchor", () => {
		const t = merged();
		const next = unmergeSel(t, sel(1, 1, 2, 2));
		expect(next).toEqual(sel(1, 1, 1, 1));
		expect(t.cells.flat().filter((c) => c.covered).map((c) => c.text)).toEqual(["01", "14"]);
		expect([at(t, 1, 1).colspan, at(t, 1, 1).rowspan]).toEqual([1, 1]);
	});
});

describe("K20 which cells a style reaches", () => {
	it("K20 a highlight reaches the cells in it that are not covered, a merged cell once", () => {
		const t = merged();
		expect(scopedCells(t, sel(1, 1, 2, 2))).toEqual([at(t, 1, 1)]);
		expect(scopedCells(t, sel(2, 0, 3, 1))).toHaveLength(3);
		expect(scopedCells(t, sel(0, 0, 4, 4))).toHaveLength(25 - 1 - 3 - 1);
	});

	it("K20 with no highlight a style reaches the whole table, minus the covered cells", () => {
		const t = merged();
		expect(scopedCells(t, null)).toHaveLength(20);
		expect(scopedCells(table(2, 3), null)).toHaveLength(6);
	});

	it("K20 the cell the panel reads is the highlight's first, else the table's first uncovered cell", () => {
		const t = merged();
		expect(anchorCell(t, sel(2, 0, 3, 1))).toBe(at(t, 2, 0));
		expect(anchorCell(t, null)).toBe(at(t, 0, 0));
		const u = table(1, 2);
		at(u, 0, 0).covered = true;
		expect(anchorCell(u, null)).toBe(at(u, 0, 1));
	});

	it("K20 setting a cell style also drops that key from the cell's runs", () => {
		const c = cell("ab");
		c.runs = [{ text: "a", bold: true }, { text: "b", sizePt: 20 }] as TableCell["runs"];
		setCellStyle(c, "bold", true, MD_DEF);
		expect(c.bold).toBe(true);
		expect(c.runs?.map((r) => [r.text, r.bold])).toEqual([["a", undefined], ["b", undefined]]);
		setCellStyle(c, "sizePt", 14, MD_DEF);
		expect(c.sizePt).toBe(14);
		expect(c.runs).toBeUndefined();
		expect(c.text).toBe("ab");
	});
});

const sideOf = (t: ReturnType<typeof table>, r: number, c: number, s: "t" | "r" | "b" | "l"): BorderLine | null | undefined => at(t, r, c).border?.[s];
const apply = (t: ReturnType<typeof table>, range: CellSel | null, mode: BorderMode, line: BorderLine | null = RED): void => applyBorder(t, range, mode, mode === "none" ? null : line);

describe("K20 borders", () => {
	it("K20 all borders on a range write every side of every cell in it and the facing sides of the cells outside it", () => {
		const t = table(4, 4);
		apply(t, sel(1, 1, 2, 2), "all");
		for (const [r, c] of [[1, 1], [1, 2], [2, 1], [2, 2]] as const) for (const s of ["t", "r", "b", "l"] as const) expect(sideOf(t, r, c, s)).toEqual(RED);
		expect(sideOf(t, 0, 1, "b")).toEqual(RED);
		expect(sideOf(t, 3, 2, "t")).toEqual(RED);
		expect(sideOf(t, 1, 0, "r")).toEqual(RED);
		expect(sideOf(t, 2, 3, "l")).toEqual(RED);
		/* Only the facing side: nothing else on those neighbours, and nothing on cells further away. */
		expect(at(t, 0, 1).border).toEqual({ b: RED });
		expect(at(t, 0, 0).border).toBeUndefined();
		expect(at(t, 3, 3).border).toBeUndefined();
	});

	it("K20 an outer border leaves the lines inside the range alone, an inner border leaves the outside alone", () => {
		const t = table(4, 4);
		apply(t, sel(1, 1, 2, 2), "outer");
		expect(sideOf(t, 1, 1, "r")).toBeUndefined();
		expect(sideOf(t, 1, 1, "t")).toEqual(RED);
		expect(sideOf(t, 2, 2, "b")).toEqual(RED);
		const u = table(4, 4);
		apply(u, sel(1, 1, 2, 2), "inner");
		expect(sideOf(u, 1, 1, "r")).toEqual(RED);
		expect(sideOf(u, 1, 2, "l")).toEqual(RED);
		expect(sideOf(u, 1, 1, "b")).toEqual(RED);
		expect(sideOf(u, 1, 1, "t")).toBeUndefined();
		expect(sideOf(u, 0, 1, "b")).toBeUndefined();
	});

	it("K20 top, bottom, left and right write one edge of the range and the facing side across it", () => {
		const top = table(3, 3);
		apply(top, sel(2, 0, 2, 2), "top");
		expect(top.cells.map((r) => r.map((c) => c.border?.t ?? c.border?.b ?? null))).toEqual([[null, null, null], [RED, RED, RED], [RED, RED, RED]]);
		const left = table(3, 3);
		apply(left, sel(0, 2, 2, 2), "left");
		expect(sideOf(left, 1, 2, "l")).toEqual(RED);
		expect(sideOf(left, 1, 1, "r")).toEqual(RED);
		expect(sideOf(left, 1, 2, "r")).toBeUndefined();
		const bottom = table(3, 3);
		apply(bottom, sel(0, 0, 0, 2), "bottom");
		expect(sideOf(bottom, 1, 1, "t")).toEqual(RED);
		const right = table(3, 3);
		apply(right, sel(0, 0, 2, 0), "right");
		expect(sideOf(right, 2, 1, "l")).toEqual(RED);
	});

	it("K20 none writes null (no line) over the range and its facing sides, and null is not the same as no value", () => {
		const t = table(3, 3);
		apply(t, null, "all");
		apply(t, sel(1, 1, 1, 1), "none");
		expect(at(t, 1, 1).border).toEqual({ t: null, r: null, b: null, l: null });
		expect(sideOf(t, 0, 1, "b")).toBeNull();
		expect(sideOf(t, 1, 2, "l")).toBeNull();
		expect(sideOf(t, 0, 0, "r")).toEqual(RED);
	});

	it("K20 a border does not write a cell that a merged cell covers, on either side of the line", () => {
		const t = table(3, 3);
		tableMerge(t, 1, 0, 3, 1); /* row 1 is one merged cell */
		apply(t, sel(0, 0, 0, 2), "bottom");
		expect(at(t, 1, 0).border).toEqual({ t: RED });
		expect(at(t, 1, 1).covered).toBe(true);
		expect(at(t, 1, 1).border).toBeUndefined();
		expect(at(t, 1, 2).border).toBeUndefined();
		expect(at(t, 0, 1).border).toEqual({ b: RED });
	});

	it("K20 a range that holds a merged cell writes the merged cell and never the cells it covers", () => {
		const t = table(3, 3);
		tableMerge(t, 0, 0, 2, 2);
		apply(t, sel(0, 0, 2, 2), "all");
		expect(at(t, 0, 0).border).toEqual({ t: RED, r: RED, b: RED, l: RED });
		for (const [r, c] of [[0, 1], [1, 0], [1, 1]] as const) {
			expect(at(t, r, c).covered).toBe(true);
			expect(at(t, r, c).border).toBeUndefined();
		}
	});

	it("K20 the line is written as its own copy on each side, and a dash only when it is on", () => {
		const t = table(2, 2);
		apply(t, sel(0, 0, 0, 1), "bottom", { pt: 1, color: "000000" });
		expect(sideOf(t, 0, 0, "b")).not.toBe(sideOf(t, 1, 0, "t"));
		expect(sideOf(t, 0, 0, "b")).toEqual({ pt: 1, color: "000000" });
		apply(t, sel(1, 0, 1, 0), "all", { pt: 1, color: "000000", dash: true });
		expect(sideOf(t, 1, 0, "l")).toEqual({ pt: 1, color: "000000", dash: true });
	});

	it("K20 all borders with no highlight also set the table's own border, none clears it, and a partial range leaves it", () => {
		const t = table(3, 3);
		apply(t, null, "all");
		expect(t.border).toEqual(RED);
		expect(sideOf(t, 0, 0, "t")).toEqual(RED);
		apply(t, sel(0, 0, 2, 2), "none");
		expect(t.border).toBeNull();
		const u = table(3, 3);
		u.border = { pt: 1, color: "111111" };
		apply(u, sel(0, 0, 1, 1), "all");
		apply(u, sel(0, 0, 1, 1), "none");
		expect(u.border).toEqual({ pt: 1, color: "111111" });
		apply(u, null, "outer");
		expect(u.border).toEqual({ pt: 1, color: "111111" });
		expect(sideOf(u, 0, 0, "t")).toEqual(RED);
		expect(sideOf(u, 1, 1, "t")).toBeNull();
	});

	it("K20 a later border overwrites the earlier one on the shared side, from either cell", () => {
		const t = table(2, 2);
		apply(t, sel(0, 0, 0, 0), "all", { pt: 1, color: "111111" });
		apply(t, sel(0, 1, 0, 1), "left", { pt: 3, color: "222222" });
		expect(sideOf(t, 0, 0, "r")).toEqual({ pt: 3, color: "222222" });
		expect(sideOf(t, 0, 1, "l")).toEqual({ pt: 3, color: "222222" });
	});
});
