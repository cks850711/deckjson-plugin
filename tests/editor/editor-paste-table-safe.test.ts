// @vitest-environment happy-dom
// @vitest-environment-options {"settings":{"enableJavaScriptEvaluation":true,"suppressInsecureJavaScriptEnvironmentWarning":true}}
import { describe, expect, it } from "vitest";
import { cleanUp, els, open, type Rec } from "./clipboard-helpers";
import { IMG_A, cellsOf, htmlOf, page, pasteTable, table, tableOf, td, useFakeLayout } from "./paste-table-helpers";
import { HTML_TABLE, PIECES, danger, expectNothingRan, hits, json } from "./paste-html-helpers";

// K23 (with S03 and S04): the html of a copied table is foreign. It is parsed and read, never run, and
// it is bounded: how big it may be, how many columns and rows are kept.

cleanUp();
useFakeLayout();

describe("K23 a table that carries dangerous pieces", () => {
	it("K23 the S03 table (a picture with onerror, a script, a javascript link) becomes a table of its text and nothing runs", async () => {
		const h = await open();
		const marks = danger();
		const { e, added } = await pasteTable(h, { "text/html": HTML_TABLE, "text/plain": "A\tB\n1\t2" });
		expect(e.defaultPrevented).toBe(true);
		expect(added).toHaveLength(1);
		expect(added[0]).toMatchObject({ type: "table" });
		await expectNothingRan(marks);
	});

	it.each(Object.entries(PIECES))("K23 the %s piece inside a cell: nothing runs, nothing is fetched, no markup reaches the deck", async (_name, piece) => {
		const h = await open();
		const marks = danger();
		const { added } = await pasteTable(h, htmlOf(table([[td(`before ${piece} after`), td("x")]])));
		expect(added.length).toBeGreaterThanOrEqual(1);
		expect(json(h)).not.toMatch(/onerror|onload|onclick|onmouseover|onfocus|<script|<iframe|<img|javascript:|tracker\.example|\.swf|\.css/);
		await expectNothingRan(marks);
	});

	it("K23 the pieces around the table, in its head and between rows, are not run either", async () => {
		const h = await open();
		const marks = danger();
		const all = Object.values(PIECES).join("");
		await pasteTable(h, htmlOf(`<html><head>${PIECES.meta}${PIECES.link}${PIECES.style}</head><body>${all}<table><tr>${all}<td>a</td></tr>${all}</table>${all}</body></html>`));
		expect(hits).toEqual([]);
		await expectNothingRan(marks);
	});

	it("K23 a link keeps its text in the cell and gives the cell no link", async () => {
		const h = await open();
		const { added } = await pasteTable(h, htmlOf(table([[td('<a href="javascript:alert(1)">open</a> and <a href="https://example.com/">site</a>')]])));
		const cell = cellsOf(tableOf(added))[0]?.[0] as Rec;
		expect(cell.text).toBe("open and site");
		expect(JSON.stringify(cell)).not.toMatch(/javascript|example\.com|"link"/);
	});

	it("K23 a style that tries to fetch (url, image-set, import) is made harmless and the colour beside it still counts", async () => {
		const h = await open();
		const html = page(`<style>@import url(http://e.example/x.css);.a{color:#C00000;background:url(http://e.example/y.png)}</style><table><tr><td class="a" style="background-image:url(http://e.example/z.png)">x</td></tr></table>`);
		const { added } = await pasteTable(h, htmlOf(html));
		expect(cellsOf(tableOf(added))[0]?.[0]).toMatchObject({ color: "C00000", fill: "FFFFFF" });
		expect(json(h)).not.toContain("e.example");
	});

	it("K23 the strings in the deck are plain text: markup in a cell is shown as its text", async () => {
		const h = await open();
		const { added } = await pasteTable(h, htmlOf(table([[td("&lt;img src=x onerror=alert(1)&gt;")]])));
		expect(cellsOf(tableOf(added))[0]?.[0]?.text).toBe("<img src=x onerror=alert(1)>");
		expect(h.root.querySelectorAll("img[onerror]")).toHaveLength(0);
	});

	it("K23 a picture of the table that carries script in its address is not kept, and an embedded one is", async () => {
		const h = await open();
		const { added } = await pasteTable(h, htmlOf(table([[td(`${IMG_A}<img src="data:text/html;base64,PHNjcmlwdD4=" width="9" height="9">`)]])));
		expect(added.filter((e) => e.type === "image")).toHaveLength(1);
		expect(json(h)).not.toContain("text/html");
		expect(h.notices).toHaveLength(1);
	});
});

describe("K23 how big a pasted table may be", () => {
	it("K23 more than 40 columns are cut at 40 columns, quietly", async () => {
		const h = await open();
		const row = Array.from({ length: 43 }, (_, i) => td(`c${String(i)}`));
		const t = tableOf((await pasteTable(h, htmlOf(table([row, row])))).added);
		expect(t.colW).toHaveLength(40);
		expect(cellsOf(t)[0]).toHaveLength(40);
		expect(cellsOf(t)[0]?.[39]?.text).toBe("c39");
		expect(h.notices).toEqual([]);
	});

	it("K23 more than 200 rows are cut at 200 rows, quietly", async () => {
		const h = await open();
		const rows = Array.from({ length: 204 }, (_, i) => [td(`r${String(i)}`), td("x")]);
		const t = tableOf((await pasteTable(h, htmlOf(table(rows)))).added);
		expect(t.rowH).toHaveLength(200);
		expect(cellsOf(t)[199]?.[0]?.text).toBe("r199");
		expect(h.notices).toEqual([]);
	});

	it("K23 html over 16 million characters is refused before it is parsed: nothing pasted, the person is told, the event is taken", async () => {
		const h = await open();
		const count = els(h.ed).length;
		const big = `<table><tr><td>${"x".repeat(16_000_001)}</td></tr></table>`;
		const { e } = await pasteTable(h, htmlOf(big), 150);
		expect(e.defaultPrevented).toBe(true);
		expect(els(h.ed)).toHaveLength(count);
		expect(h.ed.history.canUndo()).toBe(false);
		expect(h.notices).toHaveLength(1);
	});

	it("K23 html just inside the character limit is still read", async () => {
		const h = await open();
		const filler = "x".repeat(15_999_000);
		const { added } = await pasteTable(h, htmlOf(`<table><tr><td>a</td></tr></table><!--${filler}-->`), 8000);
		expect(added).toHaveLength(1);
	}, 20000);

	it("K23 html with more elements than the limit is refused and nothing is pasted", async () => {
		const h = await open();
		const count = els(h.ed).length;
		const { measurePastedTable } = await import("../../src/core/render/paste-measure");
		const r = await measurePastedTable(h.root, table([[td("a"), td("b"), td("c")]]), { w: 1280, h: 720 }, { elements: 5 });
		expect(r).toEqual({ kind: "refused" });
		expect(els(h.ed)).toHaveLength(count);
	});
});
