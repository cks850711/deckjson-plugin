// @vitest-environment happy-dom
// X04: a table row whose every cell is a merge continuation ("covered") is not written to the pptx;
// its height goes to a written row, so the table keeps the height the canvas draws. When that row is
// the first one there is no row above to take the height, so it goes to the next written row.
// The canvas draws every row at its stored height (a row of covered cells is an empty <tr> with a
// height), so the test stands in for the layout engine: a row measures as its style height.
import JSZip from "jszip";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { exportPptx } from "../../src/core/export/pptx";

const EMU_PER_PX = 9525;
const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight");

beforeAll(() => {
	Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
		configurable: true,
		get(this: HTMLElement) {
			return Number.parseFloat(this.style.height) || 0;
		},
	});
});

afterAll(() => {
	if (original) Object.defineProperty(HTMLElement.prototype, "offsetHeight", original);
	else Reflect.deleteProperty(HTMLElement.prototype, "offsetHeight");
});

const cov = { text: "", covered: true };
const cell = (text: string, extra: object = {}): unknown => ({ text, ...extra });

interface Written {
	/** Height of each written row, px. */
	rows: number[];
	/** Cells written in each row. */
	cellsPerRow: number[];
	/** rowSpan of every cell that has one. */
	spans: number[];
	/** Height of the frame, px. */
	frame: number;
	xml: string;
}

async function exportTable(cells: unknown[][], rowH: number[], colW: number[] = [100]): Promise<Written> {
	const elements = [{ id: "tb", type: "table", x: 10, y: 10, colW, rowH, cells }, { id: "after", type: "text", x: 10, y: 400, w: 200, h: 40, paras: [{ runs: [{ text: "still here" }] }] }];
	const deck = { format: "deckjson", version: 1, pages: [{ id: "p1", elements }] };
	const zip = await JSZip.loadAsync((await exportPptx(deck, { doc: document })).bytes);
	const xml = (await zip.file("ppt/slides/slide1.xml")?.async("string")) ?? "";
	const frame = xml.slice(xml.indexOf('name="tb"'), xml.indexOf("</p:graphicFrame>"));
	const trs = [...frame.matchAll(/<a:tr h="(\d+)">([\s\S]*?)<\/a:tr>/g)];
	return {
		rows: trs.map((m) => Number(m[1]) / EMU_PER_PX),
		cellsPerRow: trs.map((m) => (m[2]?.match(/<a:tc[ >]/g) ?? []).length),
		spans: [...frame.matchAll(/rowSpan="(\d+)"/g)].map((m) => Number(m[1])),
		frame: Number(/<p:xfrm>[\s\S]*?<a:ext cx="\d+" cy="(\d+)"/.exec(frame)?.[1] ?? 0) / EMU_PER_PX,
		xml,
	};
}

const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);

describe("X04 a first row made only of covered cells", () => {
	it("X04 gives the first row's height to the next row, so the rows below keep their own", async () => {
		const w = await exportTable([[cov], [cell("A")], [cell("B")]], [20, 30, 40]);
		expect(w.rows).toEqual([50, 40]);
		expect(w.cellsPerRow).toEqual([1, 1]);
	});

	it("X04 keeps the table as high as the canvas draws it", async () => {
		const w = await exportTable([[cov], [cell("A")], [cell("B")]], [20, 30, 40]);
		expect(sum(w.rows)).toBe(90);
		expect(w.frame).toBe(90);
	});

	it("X04 carries the height across several covered rows at the top", async () => {
		const w = await exportTable([[cov], [cov], [cell("A")], [cell("B")]], [20, 30, 40, 50]);
		expect(w.rows).toEqual([90, 50]);
		expect(w.cellsPerRow).toEqual([1, 1]);
	});

	it("X04 handles a first row of several covered columns", async () => {
		const w = await exportTable([[cov, cov], [cell("a"), cell("b")], [cell("c"), cell("d")]], [24, 36, 48], [60, 70]);
		expect(w.rows).toEqual([60, 48]);
		expect(w.cellsPerRow).toEqual([2, 2]);
		expect(w.frame).toBe(108);
	});

	it("X04 keeps a row span below the covered first row", async () => {
		// B spans rows 1-2, row 2 is covered all through; row 0 and row 2 are both written into their neighbours
		const w = await exportTable([[cov], [cell("B", { rowspan: 2 })], [cov], [cell("C")]], [20, 30, 40, 50]);
		expect(w.rows).toEqual([90, 50]);
		expect(w.spans).toEqual([]);
		expect(w.frame).toBe(140);
	});

	it("X04 still gives a covered row below the first row to the row above it", async () => {
		const w = await exportTable([[cell("A")], [cell("B", { rowspan: 2 })], [cov], [cell("C")]], [20, 30, 40, 50]);
		expect(w.rows).toEqual([20, 70, 50]);
		expect(w.spans).toEqual([]);
		expect(sum(w.rows)).toBe(140);
	});

	it("X04 writes a table that has no covered row exactly as before", async () => {
		const w = await exportTable([[cell("A")], [cell("B")]], [20, 30]);
		expect(w.rows).toEqual([20, 30]);
	});

	it("X04 leaves a table of covered cells out and still exports the rest", async () => {
		const w = await exportTable([[cov], [cov]], [20, 30]);
		expect(w.rows).toEqual([]);
		expect(w.xml).not.toContain('name="tb"');
		expect(w.xml).toContain("still here");
	});
});
