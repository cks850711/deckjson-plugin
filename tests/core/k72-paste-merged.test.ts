/* K72: a copied range with merged cells in it, put on a merged cell. The range is one cell only when a single
 * merged cell is all of it; a merged cell that merely ends in its last corner (a total below two columns) is not. */
import { describe, expect, it } from "vitest";
import { defCell, type CellRange } from "../../src/core/model/table";
import { mergeSel } from "../../src/core/model/table-cells";
import { clearCells, cutOut, pasteCells } from "../../src/core/model/table-paste";
import type { TableCell, TableElement } from "../../src/core/model/types";

const table = (mark: string, rows: number, cols: number): TableElement =>
	({
		id: mark, type: "table", x: 0, y: 0, colW: Array<number>(cols).fill(50), rowH: Array<number>(rows).fill(20), border: null,
		cells: Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_x, c): TableCell => ({ ...defCell(), text: `${mark}${String(r)}${String(c)}` }))),
	}) as unknown as TableElement;
const range = (r0: number, c0: number, r1: number, c1: number): CellRange => ({ r0, c0, r1, c1 });
const merged = (t: TableElement, ...at: CellRange[]): TableElement => {
	for (const g of at) mergeSel(t, g);
	return t;
};
const texts = (t: TableElement): string[][] => t.cells.map((row) => row.map((c) => (c.covered ? "" : c.text)));
/** Text and span of every cell that is not covered, by its place counted from (r, c). */
const seen = (t: TableElement, g: CellRange): string[] =>
	t.cells.slice(g.r0, g.r1 + 1).flatMap((row, i) => row.slice(g.c0, g.c1 + 1).flatMap((c, j) => (c.covered ? [] : [`${String(i)},${String(j)} ${c.text} ${String(c.rowspan)}x${String(c.colspan)}`])));

describe("K72 a range whose merged cell ends in its last corner", () => {
	const source = (): TableElement => merged(table("s", 2, 2), range(1, 0, 1, 1));
	const want = [["s00", "s01", "e02"], ["s10", "", "e12"], ["e20", "e21", "e22"]];

	it("K72 on cells that are not merged all of it is there", () => {
		const t = table("e", 3, 3);
		pasteCells(t, 0, 0, source());
		expect(texts(t)).toEqual(want);
	});

	it("K72 on a merged cell all of it is there too", () => {
		const t = merged(table("e", 3, 3), range(0, 0, 0, 1));
		pasteCells(t, 0, 0, source());
		expect(texts(t)).toEqual(want);
	});
});

describe("K72 merged cells anywhere in the range", () => {
	const all = range(0, 0, 2, 2);
	const places: [string, CellRange[]][] = [
		["the first row", [range(0, 0, 0, 2)]],
		["the end of the first row", [range(0, 1, 0, 2)]],
		["the first column", [range(0, 0, 2, 0)]],
		["the middle", [range(1, 1, 1, 2)]],
		["the last row", [range(2, 0, 2, 2)]],
		["the end of the last row", [range(2, 1, 2, 2)]],
		["the last column", [range(0, 2, 2, 2)]],
		["the last corner, in both directions", [range(1, 1, 2, 2)]],
		["the first corner and the last one", [range(0, 0, 0, 1), range(2, 1, 2, 2)]],
		["everything", [all]],
		["nowhere", []],
	];
	const targets: [string, CellRange[]][] = [
		["a plain cell", []],
		["a cell merged across", [range(1, 1, 1, 2)]],
		["a cell merged down", [range(1, 1, 2, 1)]],
		["a cell merged both ways", [range(1, 1, 3, 3)]],
	];

	for (const [from, spans] of places) for (const [onto, own] of targets) {
		it(`K72 cut from ${from}, put on ${onto}: every text is in the table again`, () => {
			const src = merged(table("s", 3, 3), ...spans);
			const before = seen(src, all);
			const copy = cutOut(src, all); // the whole table is the range
			clearCells(src, all);
			expect(texts(src).flat().join("")).toBe("");

			const t = merged(table("e", 5, 5), ...own);
			const got = pasteCells(t, 1, 1, copy);
			// One cell stays one cell: it goes into the merged cell it is put on
			if (from === "everything" && own[0]) {
				expect(got).toEqual(own[0]);
				expect(t.cells[1]?.[1]).toMatchObject({ text: "s00", rowspan: own[0].r1, colspan: own[0].c1 });
				return;
			}
			expect(got).toEqual(range(1, 1, 3, 3));
			expect(seen(t, range(1, 1, 3, 3))).toEqual(before);
			t.cells.forEach((row, r) => row.forEach((c, j) => {
				if (r < 1 || r > 3 || j < 1 || j > 3) expect(c).toMatchObject({ text: `e${String(r)}${String(j)}`, covered: false });
			}));
		});
	}

	it("K72 the same for a part of a larger table", () => {
		const src = merged(table("s", 5, 4), range(3, 1, 3, 2));
		const g = range(1, 1, 3, 2);
		const t = merged(table("e", 4, 4), range(0, 0, 1, 1));
		pasteCells(t, 0, 0, cutOut(src, g));
		clearCells(src, g);
		expect(texts(t)).toEqual([["s11", "s12", "e02", "e03"], ["s21", "s22", "e12", "e13"], ["s31", "", "e22", "e23"], ["e30", "e31", "e32", "e33"]]);
		expect(texts(src)).toEqual([["s00", "s01", "s02", "s03"], ["s10", "", "", "s13"], ["s20", "", "", "s23"], ["s30", "", "", "s33"], ["s40", "s41", "s42", "s43"]]);
	});
});
