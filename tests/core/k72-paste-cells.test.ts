/* K72: copying a range of cells as a table of its own, and putting cells into another table from one cell on. */
import { describe, expect, it } from "vitest";
import { clearCells, cutOut, pasteCells, tableText } from "../../src/core/model/table-paste";
import { mergeSel } from "../../src/core/model/table-cells";
import { cellSide, defCell } from "../../src/core/model/table";
import type { BorderLine, TableCell, TableElement } from "../../src/core/model/types";

const THIN: BorderLine = { pt: 0.75, color: "999999" };
const THICK: BorderLine = { pt: 3, color: "1F3864" };

const table = (rows: number, cols: number, mark = ""): TableElement =>
	({
		id: "t", type: "table", x: 100, y: 50, colW: Array<number>(cols).fill(100), rowH: Array<number>(rows).fill(30), border: { ...THIN },
		cells: Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_x, c): TableCell => ({ ...defCell(), text: `${mark}${String(r)}${String(c)}` }))),
	}) as unknown as TableElement;
const range = (r0: number, c0: number, r1: number, c1: number) => ({ r0, c0, r1, c1 });
const merged = (t: TableElement, ...at: [number, number, number, number][]): TableElement => {
	for (const g of at) mergeSel(t, range(...g));
	return t;
};
const at = (t: TableElement, r: number, c: number): TableCell => t.cells[r]?.[c] as TableCell;
const texts = (t: TableElement): string[][] => t.cells.map((row) => row.map((c) => (c.covered ? "." : c.text)));

/** Every row is as long as there are columns, and every covered cell belongs to exactly one merged cell. */
function legal(t: TableElement): void {
	const owned = t.cells.map((row) => row.map(() => 0));
	expect(t.cells).toHaveLength(t.rowH.length);
	t.cells.forEach((row, r) => {
		expect(row).toHaveLength(t.colW.length);
		row.forEach((cell, c) => {
			if (cell.covered) return;
			expect(r + cell.rowspan <= t.rowH.length && c + cell.colspan <= t.colW.length).toBe(true);
			for (let i = r; i < r + cell.rowspan; i++) for (let j = c; j < c + cell.colspan; j++) (owned[i] as number[])[j]!++;
		});
	});
	expect(owned.flat().every((n) => n === 1)).toBe(true);
}

describe("K72 copying a range", () => {
	it("K72 the range becomes a table with its own widths, heights and cells, and the source stays", () => {
		const t = table(4, 4);
		t.colW = [10, 20, 30, 40];
		t.rowH = [11, 12, 13, 14];
		const before = structuredClone(t);
		const out = cutOut(t, range(1, 2, 2, 3));
		expect(out).toMatchObject({ type: "table", colW: [30, 40], rowH: [12, 13], border: THIN });
		expect(texts(out)).toEqual([["12", "13"], ["22", "23"]]);
		at(out, 0, 0).text = "changed";
		expect(t).toEqual(before);
	});

	it("K72 a merged cell goes along whole, with the text it hides", () => {
		const t = merged(table(3, 3), [0, 0, 1, 1]);
		const out = cutOut(t, range(0, 0, 1, 1));
		legal(out);
		expect(at(out, 0, 0)).toMatchObject({ colspan: 2, rowspan: 2, text: "00" });
		expect(at(out, 1, 1)).toMatchObject({ covered: true, text: "11" });
	});

	it("K72 clearing a range takes the text and leaves the look", () => {
		const t = table(3, 3);
		Object.assign(at(t, 1, 1), { fill: "FFEE00", bold: true, runs: [{ text: "1", sup: true }, { text: "1" }] });
		clearCells(t, range(1, 1, 2, 1));
		expect(texts(t)).toEqual([["00", "01", "02"], ["10", "", "12"], ["20", "", "22"]]);
		expect(at(t, 1, 1)).toMatchObject({ fill: "FFEE00", bold: true });
		expect(at(t, 1, 1).runs).toBeUndefined();
	});

	it("K72 as text the cells are tabs apart, one line per row", () => {
		expect(tableText(table(2, 3))).toBe("00\t01\t02\n10\t11\t12");
		expect(tableText(merged(table(2, 2), [0, 0, 0, 1]))).toBe("00\t\n10\t11");
		expect(tableText(table(1, 1))).toBe("00");
	});
});

describe("K72 pasting from one cell on", () => {
	it("K72 the cells go into the table from that cell on, and no others change", () => {
		const t = table(4, 4);
		expect(pasteCells(t, 1, 1, table(2, 2, "s"))).toEqual(range(1, 1, 2, 2));
		legal(t);
		expect(texts(t)).toEqual([["00", "01", "02", "03"], ["10", "s00", "s01", "13"], ["20", "s10", "s11", "23"], ["30", "31", "32", "33"]]);
	});

	it("K72 text style, alignment and background come along, the lines and the vertical place stay", () => {
		const t = table(3, 3);
		Object.assign(at(t, 1, 1), { valign: "top", border: { t: THICK }, lineSpacing: 2, runs: [{ text: "x", sup: true }] });
		const s = table(1, 1);
		Object.assign(at(s, 0, 0), { text: "ab", runs: [{ text: "a", color: "C00000" }, { text: "b" }], bold: true, italic: true, color: "FFFFFF", sizePt: 20, fill: "1F3864", align: "right", valign: "bottom", border: { t: null, r: THICK } });
		pasteCells(t, 1, 1, s);
		expect(at(t, 1, 1)).toEqual({
			text: "ab", runs: [{ text: "a", color: "C00000" }, { text: "b" }], bold: true, italic: true, color: "FFFFFF", sizePt: 20, fill: "1F3864", align: "right",
			valign: "top", border: { t: THICK }, colspan: 1, rowspan: 1, covered: false,
		});
		(at(s, 0, 0).runs as { text: string }[])[0]!.text = "changed";
		expect(at(t, 1, 1).runs?.[0]?.text).toBe("a");
	});

	it("K72 what reaches past the table gets new columns and rows, so nothing is lost", () => {
		const t = table(3, 3);
		expect(pasteCells(t, 2, 1, table(3, 4, "s"))).toEqual(range(2, 1, 4, 4));
		legal(t);
		expect([t.rowH, t.colW]).toEqual([[30, 30, 30, 30, 30], [100, 100, 100, 100, 100]]);
		expect(texts(t)).toEqual([
			["00", "01", "02", "", ""],
			["10", "11", "12", "", ""],
			["20", "s00", "s01", "s02", "s03"],
			["", "s10", "s11", "s12", "s13"],
			["", "s20", "s21", "s22", "s23"],
		]);
	});

	it("K72 a paste that would need more than 40 new columns or 200 new rows is refused and changes nothing", () => {
		for (const src of [table(1, 43), table(203, 1)]) {
			const t = table(2, 2);
			const before = structuredClone(t);
			expect(pasteCells(t, 0, 0, src)).toBeNull();
			expect(t).toEqual(before);
		}
		const t = table(2, 2);
		expect(pasteCells(t, 0, 0, table(1, 42))).toEqual(range(0, 0, 0, 41));
	});
});

describe("K72 merged cells", () => {
	it("K72 merged cells of the source are merged in the table too", () => {
		const t = table(4, 4);
		pasteCells(t, 1, 1, merged(table(2, 3, "s"), [0, 0, 1, 1]));
		legal(t);
		expect(texts(t)).toEqual([["00", "01", "02", "03"], ["10", "s00", ".", "s02"], ["20", ".", ".", "s12"], ["30", "31", "32", "33"]]);
		expect(at(t, 2, 2).text).toBe("s11");
	});

	it("K72 merged cells of the table that the paste lands on are split first", () => {
		const t = merged(table(4, 4), [0, 0, 1, 1], [2, 2, 3, 3]);
		pasteCells(t, 1, 1, table(2, 2, "s"));
		legal(t);
		expect(texts(t)).toEqual([["00", "01", "02", "03"], ["10", "s00", "s01", "13"], ["20", "s10", "s11", "23"], ["30", "31", "32", "33"]]);
	});

	it("K72 merged cells beside the paste stay merged", () => {
		const t = merged(table(4, 4), [0, 0, 0, 3], [1, 3, 3, 3]);
		pasteCells(t, 1, 0, table(2, 2, "s"));
		legal(t);
		expect([at(t, 0, 0).colspan, at(t, 1, 3).rowspan]).toEqual([4, 3]);
	});

	it("K72 one cell pasted on a merged cell goes into it and leaves it merged, whether the one was merged or not", () => {
		for (const src of [table(1, 1, "s"), merged(table(1, 2, "s"), [0, 0, 0, 1])]) {
			const t = merged(table(3, 3), [0, 0, 1, 1]);
			expect(pasteCells(t, 0, 0, src)).toEqual(range(0, 0, 1, 1));
			legal(t);
			expect(at(t, 0, 0)).toMatchObject({ text: "s00", colspan: 2, rowspan: 2 });
			expect(at(t, 1, 1).text).toBe("11");
		}
	});

	it("K72 a source with spans that do not fit together still gives a proper table", () => {
		const s = table(3, 3, "s");
		Object.assign(at(s, 0, 0), { colspan: 9, rowspan: 2 });
		Object.assign(at(s, 1, 1), { colspan: 2, rowspan: 5 });
		Object.assign(at(s, 2, 0), { covered: true });
		s.cells[2]?.pop();
		const t = table(3, 3);
		pasteCells(t, 1, 1, s);
		legal(t);
		expect(at(t, 3, 1)).toMatchObject({ text: "s20", covered: false });
	});

	it("K72 the thick outside line of the table goes on around a merged cell that is pasted", () => {
		const t = table(3, 3);
		for (let r = 0; r < 3; r++) at(t, r, 2).border = { r: THICK };
		pasteCells(t, 0, 1, merged(table(2, 2, "s"), [0, 0, 1, 1]));
		expect(cellSide(t, at(t, 0, 1), "r")).toEqual(THICK);
	});
});
