// @vitest-environment happy-dom
/* K63: a new column or row has the lines its neighbours have, drawn cell by cell, and no others. */
import { describe, expect, it } from "vitest";
import { applyBorder, cellSide, defCell, tableMerge, type Side } from "../../src/core/model/table";
import { tableInsertCol, tableInsertRow } from "../../src/core/model/table-insert";
import type { BorderLine, TableCell } from "../../src/core/model/types";
import { deckOf, exportZip, page, read, type Rec } from "./export-zip-helpers";

interface T {
	colW: number[];
	rowH: number[];
	cells: TableCell[][];
	border: BorderLine | null;
}

const THIN: BorderLine = { pt: 0.75, color: "000000" };
const THICK: BorderLine = { pt: 2.25, color: "000000" };

const table = (rows: number, cols: number, border: BorderLine | null = null): T => ({
	colW: Array<number>(cols).fill(100),
	rowH: Array<number>(rows).fill(30),
	cells: Array.from({ length: rows }, (_r, r) => Array.from({ length: cols }, (_c, c) => ({ ...defCell(), text: `${String(r)}${String(c)}` }))),
	border,
});
const row = (t: T, r: number) => ({ r0: r, c0: 0, r1: r, c1: t.colW.length - 1 });

/** Every line thin, the outside `outer`. */
function grid(rows: number, cols: number, outer: BorderLine = THIN): T {
	const t = table(rows, cols);
	applyBorder(t, null, "inner", THIN);
	applyBorder(t, null, "outer", outer);
	return t;
}

/** Thick above and below, a thin line under the header, nothing else. */
function threeLines(rows: number, cols = 2, header = true): T {
	const t = table(rows, cols);
	applyBorder(t, null, "none", null);
	applyBorder(t, row(t, 0), "top", THICK);
	applyBorder(t, row(t, 0), "bottom", THIN);
	applyBorder(t, row(t, rows - 1), "bottom", THICK);
	if (header) for (const c of t.cells[0] ?? []) c.bold = true;
	return t;
}

/** The cell drawn at (r, c). */
function owner(t: T, r: number, c: number): TableCell | undefined {
	for (let i = r; i >= 0; i--)
		for (let j = c; j >= 0; j--) {
			const x = t.cells[i]?.[j];
			if (x && !x.covered && i + x.rowspan > r && j + x.colspan > c) return x;
		}
	return undefined;
}

/** One boundary as drawn: of two halves the wider wins, as in collapsed borders. " " is no edge (merged). */
function mark(t: T, a: TableCell | undefined, sa: Side, b: TableCell | undefined, sb: Side): string {
	if (a && a === b) return " ";
	const pt = Math.max(0, ...[a ? cellSide(t, a, sa) : null, b ? cellSide(t, b, sb) : null].map((l) => l?.pt ?? 0));
	return pt === 0 ? "." : pt > 1 ? "=" : "-";
}

/** `h`: the horizontal boundaries from the top, a mark per column. `v`: the vertical ones from the left,
 *  a mark per row. */
function lines(t: T): { h: string[]; v: string[] } {
	const R = t.rowH.length;
	const C = t.colW.length;
	const h = Array.from({ length: R + 1 }, (_x, k) => t.colW.map((_w, c) => mark(t, owner(t, k - 1, c), "b", owner(t, k, c), "t")).join(""));
	const v = Array.from({ length: C + 1 }, (_x, k) => t.rowH.map((_w, r) => mark(t, owner(t, r, k - 1), "r", owner(t, r, k), "l")).join(""));
	return { h, v };
}

/** Both cells of a shared edge say the same, unless one of them is merged. */
function halvesAgree(t: T): void {
	const one = (x: TableCell | undefined): boolean => !!x && x.colspan === 1 && x.rowspan === 1;
	t.cells.forEach((cells, r) =>
		cells.forEach((a, c) => {
			const right = t.cells[r]?.[c + 1];
			const below = t.cells[r + 1]?.[c];
			if (one(a) && !a.covered && one(right) && right && !right.covered) expect(cellSide(t, a, "r")).toEqual(cellSide(t, right, "l"));
			if (one(a) && !a.covered && one(below) && below && !below.covered) expect(cellSide(t, a, "b")).toEqual(cellSide(t, below, "t"));
		}),
	);
}

describe("K63 a table with lines on all sides", () => {
	it.each([
		["above", "row", 0],
		["below the first row", "row", 1],
		["at the end", "row", 3],
		["on the left", "col", 0],
		["in the middle", "col", 1],
		["on the right", "col", 3],
	])("K63 a new line %s (%s %i) has all its lines, and the outside stays the outside", (_n, way, at) => {
		for (const outer of [THIN, THICK]) {
			const t = grid(3, 3, outer);
			(way === "row" ? tableInsertRow : tableInsertCol)(t, at);
			const want = grid(t.rowH.length, t.colW.length, outer);
			expect(lines(t)).toEqual(lines(want));
			halvesAgree(t);
		}
	});

	it("K63 a table of one row or one column grows the same way", () => {
		for (const [r, c] of [[1, 3], [3, 1], [2, 2]] as const) {
			const t = grid(r, c);
			tableInsertRow(t, r);
			tableInsertCol(t, c);
			tableInsertRow(t, 0);
			tableInsertCol(t, 0);
			expect(lines(t)).toEqual(lines(grid(r + 2, c + 2)));
		}
	});

	it("K63 lines that are the table's own are not written on the cells", () => {
		const t = table(3, 3, THIN);
		tableInsertRow(t, 3);
		tableInsertCol(t, 0);
		expect(t.cells.flat().filter((x) => x.border)).toEqual([]);
	});

	it("K63 dashes and colors come along", () => {
		const t = table(2, 2);
		const pen: BorderLine = { pt: 1.5, color: "C00000", dash: true };
		applyBorder(t, null, "all", pen);
		t.border = null;
		tableInsertCol(t, 2);
		for (const x of t.cells.map((r) => r[2] as TableCell)) for (const s of ["t", "r", "b", "l"] as const) expect(cellSide(t, x, s)).toEqual(pen);
	});
});

describe("K63 a table with horizontal lines only", () => {
	const want = (rows: number, cols = 2) => lines(threeLines(rows, cols));

	it.each([
		["above the header", 0],
		["right under the header", 1],
		["between two body rows", 2],
		["at the end", 3],
	])("K63 a new row %s keeps three lines", (_n, at) => {
		const t = threeLines(3);
		tableInsertRow(t, at);
		/* Above the header the new row looks like it, and the thin line stays where the body starts. */
		expect(lines(t)).toEqual(at === 0 ? { h: ["==", "..", "--", "..", "=="], v: want(4).v } : want(4));
		halvesAgree(t);
	});

	it.each([0, 1, 2])("K63 a new column at %i carries the lines through", (at) => {
		const t = threeLines(3);
		tableInsertCol(t, at);
		expect(lines(t)).toEqual(want(3, 3));
		halvesAgree(t);
	});

	it("K63 a header over a single row: the header's line is not repeated", () => {
		for (const header of [true, false]) {
			const t = threeLines(2, 2, header);
			tableInsertRow(t, 2);
			expect(lines(t)).toEqual(want(3));
		}
		const t = threeLines(2);
		tableInsertRow(t, 1);
		expect(lines(t)).toEqual(want(3));
	});

	it("K63 a line above the total stays above the total", () => {
		const t = threeLines(4);
		applyBorder(t, row(t, 3), "top", THIN);
		tableInsertRow(t, 3);
		expect(lines(t).h).toEqual(["==", "--", "..", "..", "--", "=="]);
	});

	it("K63 lines between all rows go on", () => {
		const t = table(3, 2);
		applyBorder(t, null, "none", null);
		for (let r = 0; r < 3; r++) applyBorder(t, row(t, r), "bottom", THIN);
		applyBorder(t, row(t, 0), "top", THIN);
		tableInsertRow(t, 3);
		tableInsertRow(t, 0);
		expect(lines(t).h).toEqual(Array<string>(6).fill("--"));
		expect(lines(t).v.join("")).toBe(".".repeat(15));
	});
});

describe("K63 no lines", () => {
	it("K63 cells whose lines were taken off stay without, though the table has its own", () => {
		const t = table(3, 3, THIN);
		applyBorder(t, null, "none", null);
		t.border = THIN;
		for (const at of [0, 2, 4]) {
			tableInsertCol(t, Math.min(at, t.colW.length));
			tableInsertRow(t, Math.min(at, t.rowH.length));
		}
		const got = lines(t);
		expect([...got.h, ...got.v].join("").replace(/\./g, "")).toBe("");
	});
});

describe("K63 beside merged cells", () => {
	const merged = (): T => {
		const t = grid(3, 3, THICK);
		tableMerge(t, 0, 2, 1, 2);
		tableMerge(t, 2, 0, 2, 1);
		return t;
	};
	const solid = (t: T): void => {
		const got = lines(t);
		for (const side of [got.h, got.v]) {
			expect(side.join("")).not.toContain(".");
			expect([side[0], side[side.length - 1]].join("").replace(/ /g, "")).toMatch(/^=+$/);
			expect(side.slice(1, -1).join("")).not.toContain("=");
		}
	};

	it.each([0, 1, 2, 3])("K63 a row or a column at %i leaves no gap and no heavy line inside", (at) => {
		const rows = merged();
		tableInsertRow(rows, at);
		solid(rows);
		const cols = merged();
		tableInsertCol(cols, at);
		solid(cols);
	});

	it.each([0, 3])("K63 a row or column merged from end to end borrows the line inside from another (at %i)", (at) => {
		const wide = grid(3, 3, THICK);
		tableMerge(wide, 0, 0, 3, 1);
		(wide.cells[0]?.[0] as TableCell).border = { t: THICK, r: THICK, b: THIN, l: THICK };
		tableInsertCol(wide, at);
		solid(wide);
		const tall = grid(3, 3, THICK);
		tableMerge(tall, 0, 0, 1, 3);
		(tall.cells[0]?.[0] as TableCell).border = { t: THICK, r: THIN, b: THICK, l: THICK };
		tableInsertRow(tall, at);
		solid(tall);
	});

	it("K63 a boundary merged cells hide from end to end still gets an ordinary line", () => {
		for (const at of [0, 2]) {
			const t = grid(3, 2, THICK);
			tableMerge(t, 0, 0, 2, 2);
			(t.cells[0]?.[0] as TableCell).border = { t: THICK, r: THICK, b: THIN, l: THICK };
			tableInsertCol(t, at);
			solid(t);
		}
	});

	it("K63 a column beside a merged cell of a table with horizontal lines", () => {
		const t = threeLines(4);
		tableMerge(t, 1, 1, 1, 2);
		tableInsertCol(t, 2);
		expect(lines(t)).toEqual({ h: ["===", "---", ". .", "...", "==="], v: ["....", "....", "....", "...."] });
	});
});

describe("K63 in the exported file", () => {
	it("K63 the new row's cells carry the lines", async () => {
		const t = threeLines(3);
		tableInsertRow(t, 3);
		const el = { id: "tb", type: "table", x: 10, y: 10, ...t } as unknown as Rec;
		const { zip } = await exportZip(deckOf([page("p1", [el])]));
		const trs = [...(await read(zip, "ppt/slides/slide1.xml")).matchAll(/<a:tr h[\s\S]*?<\/a:tr>/g)].map((m) => m[0]);
		const width = (tr: string, side: string): string[] => [...tr.matchAll(new RegExp(`<a:ln${side} w="(\\d+)"`, "g"))].map((m) => m[1] ?? "");
		/* 28575 EMU is 2.25 pt; a side with no line is written with width 0. */
		expect(width(trs[2] ?? "", "B")).toEqual(["0", "0"]);
		expect(width(trs[3] ?? "", "T")).toEqual(["0", "0"]);
		expect(width(trs[3] ?? "", "B")).toEqual(["28575", "28575"]);
	});
});
