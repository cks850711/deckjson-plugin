// @vitest-environment happy-dom
/* K85: the border buttons reach every side of a merged cell. Drawing on a table with merged cells gives the lines that
 * the same drawing gives before the cells are merged (K73), on the slide and in the exported file. */
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { exportPptx } from "../../src/core/export/pptx";
import { applyBorder, BORDER_MODES, cellSide, defCell, type BorderMode, type Side } from "../../src/core/model/table";
import { mergeSel, unmergeSel } from "../../src/core/model/table-cells";
import type { BorderLine, TableCell } from "../../src/core/model/types";
import { cellOf, click } from "../editor/cell-edit-helpers";
import { cleanUp, open, pressOverlay, selectTable, sweep, tab, tick } from "../editor/table-cell-helpers";

cleanUp();

const THIN: BorderLine = { pt: 0.75, color: "999999" };
const THICK: BorderLine = { pt: 3, color: "1F3864" };

interface Tbl {
	id: string;
	colW: number[];
	rowH: number[];
	cells: TableCell[][];
	border: BorderLine | null;
}
type Range = [number, number, number, number];

const plain = (border: BorderLine | null = THIN): Tbl => ({
	id: "t",
	colW: [100, 100, 100, 100],
	rowH: [30, 30, 30, 30],
	cells: Array.from({ length: 4 }, (_, r) => Array.from({ length: 4 }, (_x, c): TableCell => ({ ...defCell(), text: `${String(r)}${String(c)}` }))),
	border,
});
const range = ([r0, c0, r1, c1]: Range) => ({ id: "t", r0, c0, r1, c1 });
const at = (t: Tbl, r: number, c: number): TableCell => t.cells[r]?.[c] as TableCell;
const sides = (t: Tbl, r: number, c: number): Record<Side, BorderLine | null> => ({ t: cellSide(t, at(t, r, c), "t"), r: cellSide(t, at(t, r, c), "r"), b: cellSide(t, at(t, r, c), "b"), l: cellSide(t, at(t, r, c), "l") });
/** The lines of every cell that is drawn. */
const drawn = (t: Tbl) => t.cells.map((row, r) => row.map((cell, c) => (cell.covered ? "covered" : sides(t, r, c))));
const draw = (t: Tbl, where: Range | null, mode: BorderMode, line: BorderLine = THICK): void => applyBorder(t, where && range(where), mode, mode === "none" ? null : line);

const PLACES: [string, Range][] = [
	["the top edge", [0, 1, 0, 2]],
	["the right edge", [1, 2, 1, 3]],
	["the right edge, over two rows", [1, 3, 2, 3]],
	["the bottom edge", [2, 1, 3, 1]],
	["the bottom edge, over two columns", [3, 1, 3, 2]],
	["the left edge", [1, 0, 2, 0]],
	["the top left corner", [0, 0, 1, 1]],
	["the top right corner", [0, 2, 1, 3]],
	["the bottom left corner", [2, 0, 3, 1]],
	["the bottom right corner", [2, 2, 3, 3]],
	["a whole row", [1, 0, 1, 3]],
	["the last row", [3, 0, 3, 3]],
	["a whole column", [0, 1, 3, 1]],
	["the last column", [0, 3, 3, 3]],
	["the whole table", [0, 0, 3, 3]],
	["the middle", [1, 1, 2, 2]],
];

describe("K85 drawing after merging gives what drawing before merging gives", () => {
	for (const mode of BORDER_MODES) {
		it.each(PLACES)(`K85 "${mode}" on the whole table with a merged cell at %s`, (_what, where) => {
			const [after, before] = [plain(), plain()];
			mergeSel(after, range(where));
			draw(after, null, mode);
			draw(before, null, mode);
			mergeSel(before, range(where));
			expect(drawn(after)).toEqual(drawn(before));
		});

		it.each(PLACES)(`K85 "${mode}" on the merged cell alone, at %s`, (_what, where) => {
			const [after, before] = [plain(), plain()];
			mergeSel(after, range(where));
			draw(after, where, mode);
			draw(before, where, mode);
			mergeSel(before, range(where));
			expect(drawn(after)).toEqual(drawn(before));
		});
	}
});

describe("K85 the sides of a merged cell", () => {
	it("K85 the frame goes all around it, and lines drawn cell by cell are taken away again on every side", () => {
		const t = plain();
		mergeSel(t, range([2, 2, 3, 3]));
		draw(t, null, "outer");
		expect(sides(t, 2, 2)).toEqual({ t: THIN, r: THICK, b: THICK, l: THIN });
		draw(t, [2, 2, 3, 3], "none");
		expect(sides(t, 2, 2)).toEqual({ t: null, r: null, b: null, l: null });
		for (const [r, c, s] of [[1, 2, "b"], [1, 3, "b"], [2, 1, "r"], [3, 1, "r"]] as const) expect(sides(t, r, c)[s]).toBeNull();
	});

	it("K85 the lines inside the range stay out of a merged cell and off its outside", () => {
		const t = plain();
		mergeSel(t, range([1, 2, 2, 3]));
		draw(t, null, "inner");
		expect(sides(t, 1, 2)).toEqual({ t: THICK, r: THIN, b: THICK, l: THICK });
		expect([at(t, 1, 3), at(t, 2, 2), at(t, 2, 3)].some((c) => "border" in c)).toBe(false);
	});

	it("K85 after splitting it every cell along a side has the line", () => {
		const t = plain();
		mergeSel(t, range([2, 2, 3, 3]));
		draw(t, null, "outer");
		unmergeSel(t, range([2, 2, 3, 3]));
		const fresh = plain();
		draw(fresh, null, "outer");
		expect(drawn(t)).toEqual(drawn(fresh));
	});

	it("K85 a line along all of a merged cell beside the range is written on that one too", () => {
		const t = plain();
		mergeSel(t, range([0, 1, 1, 2]));
		draw(t, [2, 0, 2, 3], "top");
		expect(sides(t, 0, 1)).toEqual({ t: THIN, r: THIN, b: THICK, l: THIN });
	});
});

describe("K85 a cell across a merged one", () => {
	it("K85 is written only when the line there changes", () => {
		const t = plain();
		mergeSel(t, range([1, 1, 2, 2]));
		draw(t, [1, 1, 2, 2], "all", THIN);
		expect(at(t, 0, 2).border).toBeUndefined();
		expect(at(t, 3, 1).border).toBeUndefined();
		draw(t, [1, 1, 2, 2], "all", THICK);
		expect(at(t, 0, 2).border).toEqual({ b: THICK });
		expect(at(t, 3, 1).border).toEqual({ t: THICK });
	});
});

describe("K85 a line along a part of a merged cell beside the range", () => {
	/* A cell has one line per side, and of the two halves of an edge the wider one shows. */
	it("K85 a wider one is not carried on along the rest", () => {
		const t = plain();
		mergeSel(t, range([0, 1, 2, 1]));
		for (const r of [0, 1]) draw(t, [r, 0, r, 0], "right");
		expect(sides(t, 0, 1).l).toEqual(THIN);
		expect([0, 1, 2].map((r) => sides(t, r, 0).r)).toEqual([THICK, THICK, THIN]);
	});

	it("K85 a thinner one or none shows there, and the rest keeps the line it has", () => {
		for (const line of [THIN, null]) {
			const t = plain(THICK);
			mergeSel(t, range([0, 1, 2, 1]));
			applyBorder(t, range([1, 0, 1, 0]), line ? "right" : "none", line);
			expect(sides(t, 0, 1).l).toEqual(line);
			expect([0, 1, 2].map((r) => sides(t, r, 0).r)).toEqual([THICK, line, THICK]);
		}
	});

	it("K85 the rest has the line also when only the merged cell knew it", () => {
		const t = plain();
		mergeSel(t, range([0, 1, 2, 1]));
		at(t, 0, 1).border = { l: THICK };
		draw(t, [1, 0, 1, 0], "none");
		expect(sides(t, 0, 1).l).toBeNull();
		expect([0, 1, 2].map((r) => sides(t, r, 0).r)).toEqual([THICK, null, THICK]);
	});
});

describe("K85 on the slide and in the exported file", () => {
	const element = (t: Tbl) => ({ ...t, type: "table", id: "tb", x: 100, y: 40, rowH: [40, 40, 40, 40] });

	it("K85 merge at the corner, then the frame button: thick on the slide, one undo takes it back", async () => {
		const { ed, root } = await open({ format: "deckjson", version: 1, pages: [{ id: "p1", elements: [element(plain())] }] });
		await selectTable(root, ed, "tb");
		await sweep(root, ed, "tb", [2, 2], [3, 3]);
		await pressOverlay(root, "cell-merge");
		await ed.drawsDone();
		await tab(root, "cells");
		click(root.querySelector('[data-role="table-border"][data-mode="outer"]'));
		await tick();
		await ed.drawsDone();
		const td = ed.boxOf("tb")?.querySelector<HTMLElement>('td[data-r="2"][data-c="2"]');
		const pen = cellOf(ed, "tb", 2, 2).border as Record<Side, BorderLine>;
		expect(Object.keys(pen).sort()).toEqual(["b", "l", "r", "t"]);
		for (const s of ["Top", "Right", "Bottom", "Left"] as const) expect(td?.style[`border${s}Style`]).toBe("solid");
		ed.undo();
		await tick();
		expect(cellOf(ed, "tb", 2, 2)).toMatchObject({ colspan: 2, rowspan: 2 });
		expect(cellOf(ed, "tb", 2, 2).border).toBeUndefined();
	});

	it("K85 the pptx has the thick lines on the merged cell", async () => {
		const t = plain();
		mergeSel(t, range([2, 2, 3, 3]));
		draw(t, null, "outer");
		const deck = { format: "deckjson", version: 1, pages: [{ id: "p1", elements: [{ ...t, type: "table", x: 10, y: 10 }] }] };
		const zip = await JSZip.loadAsync((await exportPptx(deck, { doc: document })).bytes);
		const xml = (await zip.file("ppt/slides/slide1.xml")?.async("string")) ?? "";
		const cell = /<a:tc rowSpan="2" gridSpan="2">[\s\S]*?<\/a:tc>/.exec(xml)?.[0] ?? "";
		const width = (name: string): number => Number(new RegExp(`<a:${name} w="(\\d+)"`).exec(cell)?.[1]) / 12700;
		expect([width("lnL"), width("lnR"), width("lnT"), width("lnB")]).toEqual([0.75, 3, 0.75, 3]);
	});
});
