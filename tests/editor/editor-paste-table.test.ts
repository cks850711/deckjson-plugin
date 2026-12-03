// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { ELLIPSE, clipEvent, cleanUp, els, last, open, pick, tick, wrap, type Rec } from "./clipboard-helpers";
import { IMG_A, IMG_B, cellsOf, htmlOf, page, pasteTable, sleep, table, tableOf, td, useFakeLayout } from "./paste-table-helpers";
import { pasteEvent, file } from "./image-helpers";

// K23: a table copied from a spreadsheet, a document or a web page is pasted as a native table.
// The pastes are real paste events carrying text/html. happy-dom lays nothing out, so the helpers
// stand in for widths and heights; the numbers that come out of a real browser are the business of
// the comparison with the reference.

cleanUp();
useFakeLayout();

const SPREADSHEET = table([
	[td("Head", 'colspan=2 style="background-color:#FFE066;color:#C00000;font-weight:700;font-style:italic;text-align:center;vertical-align:bottom;font-size:30px"'), td("c")],
	[td("m", "rowspan=2"), td("b"), td("c", 'style="background:#ffffff"')],
	[td("d"), td("e", 'style="background-color:#2D6A4F;color:#ffffff"')],
]);

describe("K23 a pasted table becomes a native table", () => {
	it("K23 table html on the clipboard becomes one new table element, selected, as one undo step", async () => {
		const h = await open();
		const count = els(h.ed).length;
		const { e, added } = await pasteTable(h, htmlOf(SPREADSHEET));
		expect(e.defaultPrevented).toBe(true);
		expect(els(h.ed)).toHaveLength(count + 1);
		expect(added[0]).toMatchObject({ type: "table" });
		expect(h.ed.selIds).toEqual([String(added[0]?.id)]);
		expect(h.ed.history.canUndo()).toBe(true);
		h.ed.undo();
		await tick();
		expect(els(h.ed)).toHaveLength(count);
	});

	it("K23 merged cells keep their spans and the cells they cover are marked, whichever way they span", async () => {
		const h = await open();
		const t = tableOf((await pasteTable(h, htmlOf(SPREADSHEET))).added);
		const cells = cellsOf(t);
		expect(cells[0]?.[0]).toMatchObject({ colspan: 2, rowspan: 1, covered: false });
		expect(cells[0]?.[1]).toMatchObject({ covered: true });
		expect(cells[0]?.[2]).toMatchObject({ text: "c", covered: false });
		expect(cells[1]?.[0]).toMatchObject({ text: "m", rowspan: 2 });
		expect(cells[2]?.[0]).toMatchObject({ covered: true });
		expect(cells[2]?.[1]).toMatchObject({ text: "d" });
		expect(t.colW).toHaveLength(3);
		expect(t.rowH).toHaveLength(3);
	});

	it("K23 the fill, the text colour, bold, italic and the alignments are kept", async () => {
		const h = await open();
		const cells = cellsOf(tableOf((await pasteTable(h, htmlOf(SPREADSHEET))).added));
		expect(cells[0]?.[0]).toMatchObject({ fill: "FFE066", color: "C00000", bold: true, italic: true, align: "center", valign: "bottom" });
		expect(cells[2]?.[2]).toMatchObject({ text: "e", fill: "2D6A4F", color: "FFFFFF" });
	});

	it("K23 every cell has the one fixed size of 10.5 pt, whatever the source said", async () => {
		const h = await open();
		const cells = cellsOf(tableOf((await pasteTable(h, htmlOf(table([[td("a", 'style="font-size:8px"'), td("b", 'style="font-size:30px"'), td("c", 'style="font-size:18pt"'), td('x <span style="font-size:28px">y</span>')]])))).added));
		expect(cells[0]?.map((c) => c.sizePt)).toEqual([10.5, 10.5, 10.5, 10.5]);
		expect(JSON.stringify(cells)).not.toContain("28");
	});

	it("K23 cells with no background, or a plain white one, are filled white; the covered cells are not", async () => {
		const h = await open();
		const cells = cellsOf(tableOf((await pasteTable(h, htmlOf(table([[td("a"), td("b", 'style="background:#FFFFFF"'), td("m", "colspan=2")]])))).added));
		expect(cells[0]?.map((c) => c.fill)).toEqual(["FFFFFF", "FFFFFF", "FFFFFF", null]);
		expect(cells[0]?.[3]).toMatchObject({ covered: true });
	});

	it("K23 plain black text takes the default dark colour and a colour on a few words makes a run", async () => {
		const h = await open();
		const cells = cellsOf(tableOf((await pasteTable(h, htmlOf(table([[td("black", 'style="color:#000000"'), td('plain <span style="color:#C00000">red</span> plain')]])))).added));
		expect(cells[0]?.[0]).toMatchObject({ color: "1A1A1A" });
		expect(cells[0]?.[1]).toMatchObject({ text: "plain red plain" });
		expect((cells[0]?.[1]?.runs as Rec[]).map((r) => [r.text, r.color])).toEqual([["plain ", undefined], ["red", "C00000"], [" plain", undefined]]);
	});

	it("K23 bold on one word makes runs; underline and strike are kept on a word", async () => {
		const h = await open();
		const cells = cellsOf(tableOf((await pasteTable(h, htmlOf(table([[td('one <span style="font-weight:700">two</span> <span style="text-decoration-line:underline">three</span> <span style="text-decoration-line:line-through">four</span>')]])))).added));
		const runs = cells[0]?.[0]?.runs as Rec[];
		expect(runs.map((r) => r.text)).toEqual(["one ", "two", " ", "three", " ", "four"]);
		expect(runs[1]).toMatchObject({ bold: true });
		expect(runs[3]).toMatchObject({ underline: true });
		expect(runs[5]).toMatchObject({ strike: true });
	});

	it("K23 the colour and the alignment of the row and of the table are inherited by their cells", async () => {
		const h = await open();
		const html = page(`<table style="color:#2D6A4F"><tbody><tr style="color:#C00000;text-align:center"><td>row</td></tr><tr><td>table</td></tr></tbody></table>`);
		const cells = cellsOf(tableOf((await pasteTable(h, htmlOf(html))).added));
		expect(cells[0]?.[0]).toMatchObject({ color: "C00000", align: "center" });
		expect(cells[1]?.[0]).toMatchObject({ color: "2D6A4F" });
	});

	it("K23 a line break and a paragraph break become new lines inside the cell", async () => {
		const h = await open();
		const cells = cellsOf(tableOf((await pasteTable(h, htmlOf(table([[td("a<br>b"), td('<p style="display:block">x</p><p style="display:block">y</p>')]])))).added));
		expect(cells[0]?.[0]?.text).toBe("a\nb");
		expect(cells[0]?.[1]?.text).toBe("x\ny");
	});

	it("K23 the alignment a document writes on the paragraph inside the cell is kept as well", async () => {
		const h = await open();
		const html = table([[td('<p align="center" style="text-align:center">mid</p>'), td('<p style="text-align:right">end</p>'), td('<p>plain</p>'), td('<div style="text-align:center">dv</div>')]]);
		const cells = cellsOf(tableOf((await pasteTable(h, htmlOf(html))).added));
		expect(cells[0]?.map((c) => c.align)).toEqual(["center", "right", "left", "center"]);
	});

	it("K23 when the source gave pixel widths, widths in percent are dropped and the cell is measured from its text", async () => {
		const h = await open();
		const t = tableOf((await pasteTable(h, htmlOf(table([[td("a", "width=120"), td("b", 'width="50%"')]], 'width="100%"')))).added);
		expect(t.colW).toEqual([120, 24]);
	});

	it("K23 the table goes in the middle of the slide and never moves for a copy of the same table", async () => {
		const h = await open();
		const first = tableOf((await pasteTable(h, htmlOf(SPREADSHEET))).added);
		const second = tableOf((await pasteTable(h, htmlOf(SPREADSHEET))).added);
		const w = (first.colW as number[]).reduce((a, b) => a + b, 0);
		expect(first.x).toBe(Math.max(0, Math.round((1280 - w) / 2)));
		expect([second.x, second.y]).toEqual([first.x, first.y]);
	});

	it("K23 a second, different table is pasted on top and only it is selected", async () => {
		const h = await open();
		await pasteTable(h, htmlOf(table([[td("a")]])));
		const { added } = await pasteTable(h, htmlOf(table([[td("z"), td("y")]])));
		expect(h.ed.selIds).toEqual([String(added[0]?.id)]);
		expect(last(h.ed).id).toBe(added[0]?.id);
	});

	it("K23 the table is pasted onto the master when the master is being edited", async () => {
		const h = await open();
		const master: { on: boolean; elements: unknown[] } = { on: true, elements: [] };
		(h.ed.deck as unknown as { master: unknown }).master = master;
		h.ed.masterEdit = true;
		const { added } = await pasteTable(h, htmlOf(table([[td("m")]])));
		expect(added).toHaveLength(1);
		expect((h.ed.deck as unknown as { master: typeof master }).master.elements).toHaveLength(1);
	});
});

describe("K23 pictures in the cells", () => {
	it("K23 a picture in a cell becomes an image in the same group as the table", async () => {
		const h = await open();
		const { added } = await pasteTable(h, htmlOf(table([[td("name"), td(IMG_A)]])));
		expect(added.map((e) => e.type)).toEqual(["table", "image"]);
		expect(added[1]?.groupId).toBeTruthy();
		expect(added[1]?.groupId).toBe(added[0]?.groupId);
		expect(added[1]).toMatchObject({ w: 48, h: 32, natW: 48, natH: 32, dataUrl: expect.stringMatching(/^data:image\/png;base64,/) as string });
		expect(h.ed.selIds).toHaveLength(2);
	});

	it("K23 two cells with a picture each, and two pictures in one cell, give an image each", async () => {
		const h = await open();
		const a = await pasteTable(h, htmlOf(table([[td(IMG_A), td(IMG_B)]])));
		expect(a.added.filter((e) => e.type === "image")).toHaveLength(2);
		const b = await pasteTable(h, htmlOf(table([[td(`${IMG_A}<br>${IMG_B}`)]])));
		expect(b.added.filter((e) => e.type === "image")).toHaveLength(2);
	});

	it("K23 a picture whose size cannot be read is left out and counted in the message", async () => {
		const h = await open();
		const { added } = await pasteTable(h, htmlOf(table([[td(`${IMG_A}<img src="data:image/png;base64,iVBORw0KGgo=" width="0" height="0">`)]])));
		expect(added.filter((e) => e.type === "image")).toHaveLength(1);
		expect(h.notices.join("\n")).toContain("1");
	});

	it("K23 a picture that is only an address is not fetched: it is left out and the message says how many", async () => {
		const h = await open();
		const { added } = await pasteTable(h, htmlOf(table([[td('<img src="http://e.example/a.png" width="10" height="10">'), td(IMG_A)]])));
		expect(added.map((e) => e.type)).toEqual(["table", "image"]);
		expect(h.notices).toHaveLength(1);
		expect(h.notices[0]).toContain("1");
	});

	it("K23 the table and its pictures are pasted and undone together", async () => {
		const h = await open();
		const count = els(h.ed).length;
		await pasteTable(h, htmlOf(table([[td(IMG_A)]])));
		expect(els(h.ed)).toHaveLength(count + 2);
		h.ed.undo();
		await tick();
		expect(els(h.ed)).toHaveLength(count);
	});
});

describe("K23 what is not a table, and what comes first", () => {
	it("K23 html with no table, text with tabs, and a table with no cells are not taken or added", async () => {
		const h = await open();
		const count = els(h.ed).length;
		for (const data of [htmlOf(page("<p>just <b>a</b> paragraph</p>")), { "text/plain": "a\tb\nc\td" }, htmlOf(page("<table><tbody><tr></tr></tbody></table>"))]) {
			await pasteTable(h, data, 150);
			expect(els(h.ed)).toHaveLength(count);
		}
		expect(h.ed.history.canUndo()).toBe(false);
	});

	it("K23 html with no table at all is left to the browser (not cancelled)", async () => {
		const h = await open();
		const { e } = await pasteTable(h, htmlOf(page("<p>text</p>")), 100);
		expect(e.defaultPrevented).toBe(false);
	});

	it("K23 element JSON next to a table on the clipboard: the elements win", async () => {
		const h = await open();
		const count = els(h.ed).length;
		const { added } = await pasteTable(h, { "text/plain": wrap([ELLIPSE]), "text/html": table([[td("a")]]) });
		expect(added).toHaveLength(1);
		expect(added[0]?.type).toBe("shape");
		expect(els(h.ed)).toHaveLength(count + 1);
	});

	it("K23 a picture next to a table on the clipboard: the table wins and no picture is added", async () => {
		const h = await open();
		const count = els(h.ed).length;
		const e = pasteEvent([file("400x200")], { html: table([[td("t1"), td("t2")]]), text: "t1\tt2" });
		h.root.dispatchEvent(e);
		await sleep(80);
		expect(e.defaultPrevented).toBe(true);
		expect(els(h.ed)).toHaveLength(count + 1);
		expect(last(h.ed).type).toBe("table");
	});

	it("K23 a table pasted while text is being edited is left to the text", async () => {
		const h = await open();
		await pick(h.root, "t1");
		h.ed.editing = "t1";
		const count = els(h.ed).length;
		const { e } = await pasteTable(h, htmlOf(table([[td("a")]])), 100);
		expect(e.defaultPrevented).toBe(false);
		expect(els(h.ed)).toHaveLength(count);
	});

	it("K23 the paste is dropped quietly when another page was opened before the table was measured", async () => {
		const h = await open();
		const e = clipEvent("paste", htmlOf(table([[td("a")]])));
		h.root.dispatchEvent(e);
		h.ed.openPage("p2");
		await sleep(80);
		expect(els(h.ed)).toHaveLength(2);
		h.ed.openPage("p1");
		expect(els(h.ed).some((x) => x.type === "table" && JSON.stringify(x).includes('"a"'))).toBe(false);
		expect(h.ed.history.canUndo()).toBe(false);
	});

	it("K23 the paste is dropped quietly when the editor was closed before the table was measured", async () => {
		const h = await open();
		h.root.dispatchEvent(clipEvent("paste", htmlOf(table([[td("a")]]))));
		h.ed.destroy();
		await sleep(80);
		expect(h.notices).toEqual([]);
		expect(h.ed.history.canUndo()).toBe(false);
	});
});

describe("K23 a table that cannot be read", () => {
	it("K23 when measuring throws, nothing is added, no undo step is kept and the person is told", async () => {
		const h = await open();
		const count = els(h.ed).length;
		const spy = vi.spyOn(window, "getComputedStyle").mockImplementation(() => {
			throw new Error("no style");
		});
		try {
			await pasteTable(h, htmlOf(table([[td("a")]])), 100);
		} finally {
			spy.mockRestore();
		}
		expect(els(h.ed)).toHaveLength(count);
		expect(h.ed.history.canUndo()).toBe(false);
		expect(h.notices).toHaveLength(1);
	});

	it("K23 the measuring box is gone after the paste, whether it worked or not", async () => {
		const h = await open();
		const before = h.root.querySelectorAll("*").length;
		await pasteTable(h, htmlOf(table([[td("a")]])));
		await tick();
		const afterOk = Array.from(h.root.querySelectorAll("[data-role='paste-measure']"));
		expect(afterOk).toHaveLength(0);
		expect(h.root.querySelectorAll("*").length).toBeGreaterThanOrEqual(before);
	});
});
