// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { at, cell, cells, closeAll, openData, openDeck, optionOf, paste, press, put, role, series, settle, shown, steps, typeIn } from "./chart-data-helpers";

/* C03: a range copied from a spreadsheet, pasted into the data table. */
afterEach(closeAll);

describe("C03 pasting a range", () => {
	it("C03 a whole table goes in from the corner as one undo step, and the first cell keeps the focus", async () => {
		const h = await openDeck();
		await openData(h, "c2");
		expect(paste(h, 0, 0, "\tNorth\tSouth\tWest\r\nQ1\t1,000\t2\t3\r\nQ2\t4\t5\t6\r\nQ3\t7\t8\t9\r\nQ4\t10\t11\t12\r\n").defaultPrevented).toBe(true);
		await settle(h);
		expect(shown(h)).toEqual([["", "North", "South", "West"], ["Q1", "1000", "2", "3"], ["Q2", "4", "5", "6"], ["Q3", "7", "8", "9"], ["Q4", "10", "11", "12"]]);
		expect([at(h), optionOf(h, "c2").legend, h.notices]).toEqual(["0,0", { top: 4, data: ["North", "South", "West"] }, []]);
		expect(steps(h)).toBe(1);
		await settle(h);
		expect(shown(h)).toEqual([["", "A", "B"], ["a", "1", "3"], ["b", "2", "2"], ["c", "3", "1"]]);
	});

	it("C03 one value alone is left to the box", async () => {
		const h = await openDeck();
		await openData(h, "c2");
		expect([paste(h, 1, 1, "12").defaultPrevented, paste(h, 1, 1, "12\n").defaultPrevented]).toEqual([false, false]);
		expect(h.ed.history.canUndo()).toBe(false);
	});

	it("C03 cells that are no number are left empty and counted in one notice", async () => {
		const h = await openDeck();
		await openData(h, "c2");
		paste(h, 1, 1, "n/a\t5\n6\t#DIV/0!");
		await settle(h);
		expect(series(h, "c2").map((s) => s.data)).toEqual([[null, 6, 3], [5, null, 1]]);
		expect(h.notices).toEqual(["有 2 格不是數字，已留空"]);
	});

	it("C03 too much is refused as a whole, with a notice", async () => {
		const h = await openDeck();
		await openData(h, "c2");
		for (const text of [Array.from({ length: 2400 }, () => "1").join("\n"), Array.from({ length: 60 }, () => "1").join("\t"), `${"x".repeat(16_000_001)}\t1`]) {
			h.notices.length = 0;
			paste(h, 1, 1, text);
			expect(h.notices).toEqual(["貼上的表格太大，沒有貼上"]);
		}
		expect([h.ed.history.canUndo(), shown(h)[1]]).toEqual([false, ["a", "1", "3"]]);
	});

	it("C03 a pie says which columns it left out", async () => {
		const h = await openDeck();
		await openData(h, "c3");
		paste(h, 1, 0, "x\t1\t2\ny\t3\t4\nz\t5\t6");
		await settle(h);
		expect([shown(h).slice(1), h.notices]).toEqual([[["x", "1"], ["y", "3"], ["z", "5"]], ["這種圖只有一欄數值，多出的 1 欄沒有貼上"]]);
	});

	it("C03 only the text is read: html on the clipboard and markup in the text make no element", async () => {
		const h = await openDeck();
		await openData(h, "c2");
		paste(h, 1, 0, "<img src=x onerror=alert(1)>\t1\n<script>alert(2)</script>\t2", "<table><tr><td><img src=x onerror=alert(3)></td></tr></table>");
		await settle(h);
		expect(cell(h, 1, 0).value).toBe("<img src=x onerror=alert(1)>");
		expect(role(h.root, "chart-data")?.querySelectorAll("img, script")).toHaveLength(0);
		expect(h.ed.deck.pages[0]?.elements.filter((e) => e.type === "table" || e.type === "image")).toHaveLength(0);
	});

	it("C03 what was typed before is a step of its own, and the paste goes on top of it", async () => {
		const h = await openDeck();
		await openData(h, "c2");
		typeIn(h, 1, 1, "77");
		paste(h, 2, 1, "8\n9");
		await settle(h);
		expect(series(h, "c2")[0]?.data).toEqual([77, 8, 9]);
		press(h, "z", { metaKey: true });
		await settle(h);
		expect(series(h, "c2")[0]?.data).toEqual([77, 2, 3]);
	});

	it("C03 typing goes on after a paste, in the cell it began at", async () => {
		const h = await openDeck();
		await openData(h, "c2");
		paste(h, 1, 1, "8\n9");
		await put(h, 1, 1, "5");
		expect([series(h, "c2")[0]?.data, cells(h).length]).toEqual([[5, 9, 3], 12]);
	});
});
