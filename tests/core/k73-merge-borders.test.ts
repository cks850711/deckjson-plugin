// @vitest-environment happy-dom
/* K73: merging cells at the edge of a table keeps the line the table has there, whether that line is the
 * table's own or drawn cell by cell; splitting the merged cell again gives every cell its lines back. */
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { exportPptx } from "../../src/core/export/pptx";
import { mergeSel, unmergeSel } from "../../src/core/model/table-cells";
import { applyBorder, cellSide, defCell, type Side } from "../../src/core/model/table";
import type { BorderLine, TableCell } from "../../src/core/model/types";
import { cellOf } from "../editor/cell-edit-helpers";
import { cleanUp, open, pressOverlay, selectTable, sweep, tick } from "../editor/table-cell-helpers";

cleanUp();

const THIN: BorderLine = { pt: 0.75, color: "999999" };
const THICK: BorderLine = { pt: 3, color: "1F3864" };
const RED: BorderLine = { pt: 2, color: "E63946", dash: true };

interface Tbl {
	id: string;
	colW: number[];
	rowH: number[];
	cells: TableCell[][];
	border: BorderLine | null;
}

const plain = (rows = 4, cols = 4, border: BorderLine | null = THIN): Tbl => ({
	id: "t",
	colW: Array<number>(cols).fill(100),
	rowH: Array<number>(rows).fill(30),
	cells: Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_x, c): TableCell => ({ ...defCell(), text: `${String(r)}${String(c)}` }))),
	border,
});
/** Thin inside, a thick line drawn around the outside cell by cell. */
const framed = (rows = 4, cols = 4): Tbl => {
	const t = plain(rows, cols);
	applyBorder(t, null, "outer", THICK);
	return t;
};
/** The other way to have it: the table's own line is the thick one, and the inside is drawn thin. */
const framedByTable = (rows = 4, cols = 4): Tbl => {
	const t = plain(rows, cols, THICK);
	applyBorder(t, null, "inner", THIN);
	return t;
};

type Range = [number, number, number, number];
const range = ([r0, c0, r1, c1]: Range) => ({ id: "t", r0, c0, r1, c1 });
const at = (t: Tbl, r: number, c: number): TableCell => t.cells[r]?.[c] as TableCell;
const sides = (t: Tbl, r: number, c: number): Record<Side, BorderLine | null> => ({ t: cellSide(t, at(t, r, c), "t"), r: cellSide(t, at(t, r, c), "r"), b: cellSide(t, at(t, r, c), "b"), l: cellSide(t, at(t, r, c), "l") });
const all = (t: Tbl) => t.cells.map((row, r) => row.map((_c, c) => sides(t, r, c)));

const PLACES: [string, Range, Record<Side, BorderLine>][] = [
	["the top edge", [0, 1, 0, 2], { t: THICK, r: THIN, b: THIN, l: THIN }],
	["the right edge", [1, 2, 1, 3], { t: THIN, r: THICK, b: THIN, l: THIN }],
	["the bottom edge", [2, 1, 3, 1], { t: THIN, r: THIN, b: THICK, l: THIN }],
	["the left edge", [1, 0, 2, 0], { t: THIN, r: THIN, b: THIN, l: THICK }],
	["the top left corner", [0, 0, 1, 1], { t: THICK, r: THIN, b: THIN, l: THICK }],
	["the top right corner", [0, 2, 1, 3], { t: THICK, r: THICK, b: THIN, l: THIN }],
	["the bottom left corner", [2, 0, 3, 1], { t: THIN, r: THIN, b: THICK, l: THICK }],
	["the bottom right corner", [2, 2, 3, 3], { t: THIN, r: THICK, b: THICK, l: THIN }],
	["a whole row", [1, 0, 1, 3], { t: THIN, r: THICK, b: THIN, l: THICK }],
	["the last row", [3, 0, 3, 3], { t: THIN, r: THICK, b: THICK, l: THICK }],
	["a whole column", [0, 1, 3, 1], { t: THICK, r: THIN, b: THICK, l: THIN }],
	["the last column", [0, 3, 3, 3], { t: THICK, r: THICK, b: THICK, l: THIN }],
	["the whole table", [0, 0, 3, 3], { t: THICK, r: THICK, b: THICK, l: THICK }],
	["the middle", [1, 1, 2, 2], { t: THIN, r: THIN, b: THIN, l: THIN }],
];

for (const [how, make] of [["drawn cell by cell", framed], ["the table's own", framedByTable]] as const) {
	describe(`K73 a thick outside line that is ${how}`, () => {
		it.each(PLACES)("K73 merging at %s keeps the lines around it", (_what, where, want) => {
			const t = make();
			mergeSel(t, range(where));
			expect(sides(t, where[0], where[1])).toEqual(want);
		});

		it.each(PLACES)("K73 merging at %s and splitting again leaves every line as it was", (_what, where) => {
			const t = make();
			const before = all(t);
			mergeSel(t, range(where));
			unmergeSel(t, range(where));
			expect(all(t)).toEqual(before);
		});
	});
}

describe("K73 other cases", () => {
	it("K73 merging over a cell that is merged already keeps the lines, and splitting gives them all back", () => {
		const t = framed();
		const before = all(t);
		mergeSel(t, range([0, 2, 0, 3]));
		mergeSel(t, range([0, 1, 1, 3]));
		expect(sides(t, 0, 1)).toEqual({ t: THICK, r: THICK, b: THIN, l: THIN });
		unmergeSel(t, range([0, 1, 1, 3]));
		expect(all(t)).toEqual(before);
	});

	it("K73 no line on a side stays no line", () => {
		const t = plain(3, 3, null);
		applyBorder(t, null, "top", THICK);
		mergeSel(t, range([0, 0, 1, 2]));
		expect(sides(t, 0, 0)).toEqual({ t: THICK, r: null, b: null, l: null });
	});

	it("K73 where a side has more than one line the longest one is taken, and of two as long the wider", () => {
		const t = plain(3, 3);
		t.rowH = [30, 30, 30];
		applyBorder(t, { r0: 0, c0: 2, r1: 1, c1: 2 }, "right", THICK);
		mergeSel(t, range([0, 1, 2, 2]));
		expect(sides(t, 0, 1).r).toEqual(THICK);
		const u = plain(3, 3);
		u.rowH = [30, 30, 90];
		applyBorder(u, { r0: 0, c0: 2, r1: 1, c1: 2 }, "right", THICK);
		mergeSel(u, range([0, 1, 2, 2]));
		expect(sides(u, 0, 1).r).toEqual(THIN);
		const v = plain(2, 2);
		applyBorder(v, { r0: 1, c0: 1, r1: 1, c1: 1 }, "right", THICK);
		mergeSel(v, range([0, 0, 1, 1]));
		expect(sides(v, 0, 0).r).toEqual(THICK);
	});

	it("K73 a line given to the merged cell is on every cell of that side after splitting", () => {
		const t = framed();
		mergeSel(t, range([1, 1, 2, 2]));
		const anchor = at(t, 1, 1);
		anchor.border = { ...anchor.border, t: RED, r: RED, b: null };
		unmergeSel(t, range([1, 1, 2, 2]));
		expect([sides(t, 1, 1), sides(t, 1, 2), sides(t, 2, 1), sides(t, 2, 2)]).toEqual([
			{ t: RED, r: THIN, b: THIN, l: THIN },
			{ t: RED, r: RED, b: THIN, l: THIN },
			{ t: THIN, r: THIN, b: null, l: THIN },
			{ t: THIN, r: RED, b: null, l: THIN },
		]);
	});

	it("K73 a table without lines of its own per cell gets none written", () => {
		const t = plain();
		mergeSel(t, range([0, 0, 1, 3]));
		unmergeSel(t, range([0, 0, 1, 3]));
		expect(t.cells.flat().some((c) => "border" in c)).toBe(false);
	});
});

describe("K73 on the slide and in the exported file", () => {
	it("K73 the merge button at the right edge keeps the thick line, one undo takes it back", async () => {
		const t = { ...framed(), type: "table", id: "tb", x: 100, y: 40, rowH: [40, 40, 40, 40] };
		const { ed, root } = await open({ format: "deckjson", version: 1, pages: [{ id: "p1", elements: [t] }] });
		await selectTable(root, ed, "tb");
		await sweep(root, ed, "tb", [1, 2], [2, 3]);
		await pressOverlay(root, "cell-merge");
		await ed.drawsDone();
		expect(cellOf(ed, "tb", 1, 2)).toMatchObject({ colspan: 2, rowspan: 2, border: { r: THICK } });
		const td = ed.boxOf("tb")?.querySelector<HTMLElement>('td[data-r="1"][data-c="2"]');
		expect(td?.style.borderRightWidth).toBe("4px");
		ed.undo();
		await tick();
		expect(cellOf(ed, "tb", 1, 2)).toMatchObject({ colspan: 1, rowspan: 1 });
		expect(cellOf(ed, "tb", 1, 2).border).toBeUndefined();
	});

	it("K73 the pptx has the thick lines on the merged cell", async () => {
		const t = framed();
		mergeSel(t, range([2, 2, 3, 3]));
		const deck = { format: "deckjson", version: 1, pages: [{ id: "p1", elements: [{ ...t, type: "table", x: 10, y: 10 }] }] };
		const zip = await JSZip.loadAsync((await exportPptx(deck, { doc: document })).bytes);
		const xml = (await zip.file("ppt/slides/slide1.xml")?.async("string")) ?? "";
		const cell = /<a:tc rowSpan="2" gridSpan="2">[\s\S]*?<\/a:tc>/.exec(xml)?.[0] ?? "";
		const width = (name: string): number => Number(new RegExp(`<a:${name} w="(\\d+)"`).exec(cell)?.[1]) / 12700;
		expect([width("lnL"), width("lnR"), width("lnT"), width("lnB")]).toEqual([0.75, 3, 0.75, 3]);
		expect(/<a:lnR [\s\S]*?srgbClr val="(\w+)"/.exec(cell)?.[1]).toBe("1F3864");
	});
});
