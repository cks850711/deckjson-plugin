import { describe, expect, it } from "vitest";
import { readNumber } from "../../src/core/model/chart-number";
import { tableOf, type ChartTable } from "../../src/core/model/chart-table";
import { cellText, pasteGrid } from "../../src/core/model/chart-table-edit";
import { isGrid, readGrid } from "../../src/core/model/text-grid";
import type { Rec } from "../../src/core/model/util";

/* C03: numbers as people write them, the text a spreadsheet puts on the clipboard, and putting it into the table. */

describe("C03 numbers as people write them", () => {
	it.each<[string, number | null | undefined]>([
		["12", 12],
		[" -3.5 ", -3.5],
		["+.5", 0.5],
		["7.", 7],
		["1,234", 1234],
		["1,234,567.89", 1234567.89],
		["１２３．５", 123.5],
		["１，２３４", 1234],
		["－5", -5],
		["−5", -5],
		["12%", 12],
		["12.5 ％", 12.5],
		["1.2E+3", 1200],
		["$1,200", 1200],
		["-NT$30", -30],
		["¥ 30", 30],
		["(1,234)", -1234],
		["-0", 0],
		["", null],
		["  ", null],
		["-", null],
		["—", null],
		["abc", undefined],
		["12a", undefined],
		["1,23", undefined],
		["12,34,5", undefined],
		["1.2.3", undefined],
		["--1", undefined],
		["(-1)", undefined],
		[".", undefined],
		["%", undefined],
		["1e999", undefined],
		["0x10", undefined],
		["Infinity", undefined],
		["1 2", undefined],
	])("C03 %j is %j", (text, want) => {
		expect(readNumber(text)).toBe(want);
	});

	it("C03 a very long text is refused at once", () => {
		const t0 = Date.now();
		expect(readNumber("1".repeat(1_000_000) + "x")).toBeUndefined();
		expect(readNumber("1,111".repeat(200_000))).toBeUndefined();
		expect(Date.now() - t0).toBeLessThan(500);
	});
});

describe("C03 the text a spreadsheet copies", () => {
	it("C03 tabs between cells, a line for each row, with or without a last line break", () => {
		const want = [["a", "1"], ["b", "2"]];
		for (const t of ["a\t1\nb\t2", "a\t1\r\nb\t2\r\n", "a\t1\rb\t2\r"]) expect(readGrid(t, 100)).toEqual(want);
		expect(readGrid("a\t\n\t2\n", 100)).toEqual([["a", ""], ["", "2"]]);
	});

	it("C03 a cell with a line break or a quote in it is quoted; it comes in as one line", () => {
		expect(readGrid('"a\nb"\t1\n"say ""hi"""\t2', 100)).toEqual([["a b", "1"], ['say "hi"', "2"]]);
	});

	it("C03 a quote that only stands there is part of the text", () => {
		expect(readGrid('"a"\t5"\n"open\t2', 100)).toEqual([['"a"', '5"'], ['"open', "2"]]);
	});

	it("C03 one value alone is no range", () => {
		expect([isGrid("12"), isGrid("12\n"), isGrid("12\r\n"), isGrid("a b"), isGrid("1\t2"), isGrid("1\n2")]).toEqual([false, false, false, false, true, true]);
	});

	it("C03 too many rows are refused without reading them all", () => {
		expect(readGrid("1\n2\n3", 2)).toBeNull();
		const t0 = Date.now();
		expect(readGrid("1\t2\n".repeat(3_000_000), 300)).toBeNull();
		expect(Date.now() - t0).toBeLessThan(500);
	});
});

describe("C03 a range put into the table", () => {
	const bar = (): Rec => ({ legend: { data: ["A"] }, xAxis: { type: "category", data: ["x", "y"] }, yAxis: {}, series: [{ type: "bar", name: "A", data: [1, 2], itemStyle: { borderRadius: 4 } }] });
	const table = (op: Rec): ChartTable => {
		const r = tableOf(op);
		if (!("table" in r)) throw new Error("no table");
		return r.table;
	};
	const all = (op: Rec): string[][] => {
		const t = table(op);
		return Array.from({ length: t.rows + 1 }, (_, r) => Array.from({ length: t.cols + 1 }, (_c, c) => cellText(t, r, c)));
	};
	const name = (n: number): string => `S${String(n)}`;
	const put = (op: Rec, r: number, c: number, text: string) => pasteGrid(table(op), r, c, readGrid(text, 3000) ?? [], name);

	it("C03 a whole table goes in from the corner, with names and categories", () => {
		const op = bar();
		expect(put(op, 0, 0, "\tN\tM\nQ1\t1\t2\nQ2\t3\t4\nQ3\t5\t6")).toEqual({ changed: true, bad: 0, cut: 0 });
		expect(all(op)).toEqual([["", "N", "M"], ["Q1", "1", "2"], ["Q2", "3", "4"], ["Q3", "5", "6"]]);
		expect(op.legend).toEqual({ data: ["N", "M"] });
		expect((op.series as Rec[])[1]?.itemStyle).toEqual({ borderRadius: 4 });
	});

	it("C03 from a cell in the middle it grows the table to the right and down", () => {
		const op = bar();
		put(op, 2, 1, "8\t9\n10\t11");
		expect(all(op)).toEqual([["", "A", "S2"], ["x", "1", ""], ["y", "8", "9"], ["", "10", "11"]]);
	});

	it("C03 what is no number is left empty and counted; an empty cell is empty", () => {
		const op = bar();
		expect(put(op, 1, 1, "n/a\n")).toMatchObject({ bad: 1 });
		expect(put(op, 1, 1, "\t1\n7\t")).toMatchObject({ bad: 0 });
		expect(all(op)).toEqual([["", "A", "S2"], ["x", "", "1"], ["y", "7", ""]]);
	});

	it("C03 the same content again is no change", () => {
		const op = bar();
		expect(put(op, 1, 0, "x\t1\ny\t2")).toEqual({ changed: false, bad: 0, cut: 0 });
	});

	it("C03 up to 2,000 more rows and 40 more columns; past that nothing is written", () => {
		const rows = (n: number): string => Array.from({ length: n }, () => "1").join("\n");
		const op = bar();
		expect(put(op, 1, 1, rows(2003))).toBeNull();
		expect(put(op, 1, 1, Array.from({ length: 42 }, () => "1").join("\t"))).toBeNull();
		expect(op).toEqual(bar());
		expect(put(op, 1, 1, rows(2002))?.changed).toBe(true);
		expect(table(op).rows).toBe(2002);
	});

	it("C03 a pie takes the names and the first column of values, and says what it left out", () => {
		const op: Rec = { series: [{ type: "pie", data: [{ name: "a", value: 1, itemStyle: { color: "#111" } }] }] };
		expect(put(op, 1, 0, "p\t3\t9\nq\t4\t9")).toEqual({ changed: true, bad: 0, cut: 1 });
		expect((op.series as Rec[])[0]?.data).toEqual([{ name: "p", value: 3, itemStyle: { color: "#111" } }, { name: "q", value: 4 }]);
	});

	it("C03 markup in a pasted cell is text like any other", () => {
		const op = bar();
		put(op, 1, 0, "<img src=x onerror=alert(1)>\t3\n__proto__\t4");
		expect((op.xAxis as Rec).data).toEqual(["<img src=x onerror=alert(1)>", "__proto__"]);
	});
});
