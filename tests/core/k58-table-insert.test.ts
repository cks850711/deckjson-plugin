/* K58: a column or a row put in between the others, and what happens to the merged cells it goes through. */
import { describe, expect, it } from "vitest";
import { defCell, tableMerge } from "../../src/core/model/table";
import { tableInsertCol, tableInsertRow } from "../../src/core/model/table-insert";
import type { TableParts } from "../../src/core/model/table-structure";

const table = (cols: number, rows: number): TableParts => ({
	colW: Array.from({ length: cols }, (_, c) => 100 + c),
	rowH: Array.from({ length: rows }, (_, r) => 30 + r),
	cells: Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => ({ ...defCell(), text: `${String(r)}${String(c)}` }))),
});
/** Each cell as its text, "." when new; a merged one with its span, a covered one as "x". */
const shown = (t: TableParts): string[] =>
	t.cells.map((row) => row.map((c) => (c.covered ? "x" : (c.text || ".") + (c.colspan * c.rowspan > 1 ? `[${String(c.colspan)}x${String(c.rowspan)}]` : ""))).join(" "));

/** Fails unless every cell is covered by exactly one merged cell or by none, as its flag says. */
function sound(t: TableParts): void {
	const hits = t.cells.map((row) => row.map(() => 0));
	t.cells.forEach((row, r) => {
		expect(row).toHaveLength(t.colW.length);
		row.forEach((c, i) => {
			if (c.covered) return;
			expect(r + c.rowspan).toBeLessThanOrEqual(t.rowH.length);
			expect(i + c.colspan).toBeLessThanOrEqual(t.colW.length);
			for (let y = r; y < r + c.rowspan; y++) for (let x = i; x < i + c.colspan; x++) (hits[y] as number[])[x] = (hits[y]?.[x] ?? 0) + 1;
		});
	});
	expect(t.cells).toHaveLength(t.rowH.length);
	expect(hits.flat().every((n) => n === 1)).toBe(true);
}

describe("K58 inserting into a table without merged cells", () => {
	it("K58 a column goes in at its place, as wide as the one to its left, or to its right at the start", () => {
		const t = table(3, 2);
		tableInsertCol(t, 2);
		expect(shown(t)).toEqual(["00 01 . 02", "10 11 . 12"]);
		expect(t.colW).toEqual([100, 101, 101, 102]);
		tableInsertCol(t, 0);
		expect(shown(t)).toEqual([". 00 01 . 02", ". 10 11 . 12"]);
		expect(t.colW).toEqual([100, 100, 101, 101, 102]);
		tableInsertCol(t, 5);
		expect(t.colW).toEqual([100, 100, 101, 101, 102, 102]);
		sound(t);
	});

	it("K58 a row goes in at its place, as tall as the one above, or below at the top", () => {
		const t = table(2, 3);
		tableInsertRow(t, 2);
		tableInsertRow(t, 0);
		expect(shown(t)).toEqual([". .", "00 01", "10 11", ". .", "20 21"]);
		expect(t.rowH).toEqual([30, 30, 31, 31, 32]);
		sound(t);
	});

	it("K58 the new cells are not shared with each other", () => {
		const t = table(2, 2);
		tableInsertCol(t, 1);
		tableInsertRow(t, 1);
		expect(new Set(t.cells.flat()).size).toBe(9);
	});
});

describe("K58 inserting where cells are merged", () => {
	const block = (): TableParts => {
		const t = table(4, 4);
		tableMerge(t, 1, 1, 2, 2);
		return t;
	};

	it("K58 a column through a merged cell makes it wider, and its new cells are covered", () => {
		const t = block();
		tableInsertCol(t, 2);
		expect(shown(t)).toEqual(["00 01 . 02 03", "10 11[3x2] x x 13", "20 x x x 23", "30 31 . 32 33"]);
		sound(t);
	});

	it("K58 a row through a merged cell makes it taller, and its new cells are covered", () => {
		const t = block();
		tableInsertRow(t, 2);
		expect(shown(t)).toEqual(["00 01 02 03", "10 11[2x3] x 13", ". x x .", "20 x x 23", "30 31 32 33"]);
		sound(t);
	});

	it("K58 at the edges of a merged cell nothing is widened", () => {
		for (const at of [1, 3]) {
			const c = block();
			tableInsertCol(c, at);
			expect(c.cells.flat().filter((x) => x.colspan === 2 && x.rowspan === 2)).toHaveLength(1);
			expect(c.cells.map((row) => row[at]?.covered)).toEqual([false, false, false, false]);
			sound(c);
			const r = block();
			tableInsertRow(r, at);
			expect(r.cells.flat().filter((x) => x.colspan === 2 && x.rowspan === 2)).toHaveLength(1);
			expect(r.cells[at]?.map((x) => x.covered)).toEqual([false, false, false, false]);
			sound(r);
		}
	});

	it("K58 every place in a table with several merged cells keeps the spans and the covered cells in step", () => {
		const make = (): TableParts => {
			const t = table(5, 4);
			tableMerge(t, 0, 0, 2, 1);
			tableMerge(t, 1, 1, 2, 2);
			tableMerge(t, 0, 3, 1, 2);
			tableMerge(t, 2, 3, 2, 1);
			tableMerge(t, 3, 0, 5, 1);
			return t;
		};
		const words = (t: TableParts): string => t.cells.flat().map((c) => c.text).filter(Boolean).join(" ");
		const before = words(make());
		for (let at = 0; at <= 5; at++) {
			const t = make();
			tableInsertCol(t, at);
			sound(t);
			expect(words(t)).toBe(before);
		}
		for (let at = 0; at <= 4; at++) {
			const t = make();
			tableInsertRow(t, at);
			sound(t);
			expect(words(t)).toBe(before);
		}
	});
});
