import { describe, expect, it } from "vitest";
import {
	PASTE_TABLE_MAX_CHARS,
	PASTE_TABLE_MAX_COLS,
	PASTE_TABLE_MAX_ELEMENTS,
	PASTE_TABLE_MAX_ROWS,
	PASTE_TABLE_PT,
	buildPasted,
	gridOf,
	type MeasuredTable,
	type PastedCell,
} from "../../src/core/model/paste-table";
import { defCell } from "../../src/core/model/table";

// K23: the rules of a pasted table that need no DOM: where each source cell lands, how the measured
// widths and heights become the table, and where the table and the pictures that were in its cells go.

type Rec = Record<string, unknown>;
const STAGE = { w: 1280, h: 720 };
let n = 0;
const ids = { newId: () => `id${String(++n)}`, newGroupId: () => `grp${String(++n)}` };

const cell = (text: string, extra: Rec = {}): PastedCell["cell"] => ({ ...defCell(), sizePt: PASTE_TABLE_PT, fill: "FFFFFF", text, ...extra });
const at = (r: number, c: number, text: string, extra: Partial<PastedCell> = {}): PastedCell => ({ r, c, cs: 1, rs: 1, cell: cell(text), ...extra });

function measured(extra: Partial<MeasuredTable> = {}): MeasuredTable {
	return { rows: 2, cols: 2, colW: [100, 100], rowH: [30, 30], cells: [at(0, 0, "a"), at(0, 1, "b"), at(1, 0, "c"), at(1, 1, "d")], pictures: [], absoluteWidth: false, ...extra };
}

const table = (els: unknown[]): Rec => els[0] as Rec;
const widths = (els: unknown[]): number[] => table(els).colW as number[];

describe("K23 the limits are the ones the reference has or higher", () => {
	it("K23 the pasted table keeps at most 40 columns and 200 rows (the reference's own limits)", () => {
		expect(PASTE_TABLE_MAX_COLS).toBe(40);
		expect(PASTE_TABLE_MAX_ROWS).toBe(200);
	});

	it("K23 the size of the pasted html is bounded: 16 million characters and 200,000 elements", () => {
		expect(PASTE_TABLE_MAX_CHARS).toBe(16_000_000);
		expect(PASTE_TABLE_MAX_ELEMENTS).toBe(200_000);
	});

	it("K23 the fixed font size of a pasted table is 10.5 pt", () => {
		expect(PASTE_TABLE_PT).toBe(10.5);
	});
});

describe("K23 where each source cell lands", () => {
	it("K23 a plain grid gives each cell its own row and column", () => {
		const g = gridOf([[{ cs: 1, rs: 1 }, { cs: 1, rs: 1 }], [{ cs: 1, rs: 1 }, { cs: 1, rs: 1 }]]);
		expect(g).toEqual({ rows: 2, cols: 2, at: [[{ r: 0, c: 0 }, { r: 0, c: 1 }], [{ r: 1, c: 0 }, { r: 1, c: 1 }]] });
	});

	it("K23 a cell that spans rows pushes the cells of the rows below it along", () => {
		const g = gridOf([[{ cs: 1, rs: 1 }, { cs: 1, rs: 2 }, { cs: 1, rs: 1 }], [{ cs: 1, rs: 1 }, { cs: 1, rs: 1 }], [{ cs: 1, rs: 1 }, { cs: 1, rs: 1 }, { cs: 1, rs: 1 }]]);
		expect(g.at[1]).toEqual([{ r: 1, c: 0 }, { r: 1, c: 2 }]);
		expect(g.at[2]).toEqual([{ r: 2, c: 0 }, { r: 2, c: 1 }, { r: 2, c: 2 }]);
		expect(g.cols).toBe(3);
	});

	it("K23 the table is as wide as its widest row", () => {
		const one = { cs: 1, rs: 1 };
		expect(gridOf([[one], [one, one, one], [one, one]]).cols).toBe(3);
	});

	it("K23 a colspan counts in the width of its row", () => {
		expect(gridOf([[{ cs: 3, rs: 1 }], [{ cs: 1, rs: 1 }]]).cols).toBe(3);
	});

	it("K23 more than 40 columns are cut at 40 and more than 200 rows at 200", () => {
		const row = Array.from({ length: 43 }, () => ({ cs: 1, rs: 1 }));
		const g = gridOf(Array.from({ length: 204 }, () => row));
		expect(g.cols).toBe(40);
		expect(g.rows).toBe(200);
	});

	it("K23 a table with no rows has no size", () => {
		expect(gridOf([])).toMatchObject({ rows: 0, cols: 0 });
	});
});

describe("K23 widths and heights", () => {
	it("K23 a column is at least 24 px wide and a row at least 21 px high (1.5 times the 14 px text)", () => {
		const els = buildPasted(measured({ colW: [5, 1000], rowH: [3, 100], absoluteWidth: true }), STAGE, ids) ?? [];
		expect(widths(els)).toEqual([24, 1000]);
		expect(table(els).rowH).toEqual([21, 100]);
	});

	it("K23 a column nothing was measured in takes the average of the others", () => {
		const els = buildPasted(measured({ cols: 3, colW: [100, 200, 0], cells: [at(0, 0, "a"), at(0, 1, "b")], rows: 1, rowH: [0] }), STAGE, ids) ?? [];
		expect(widths(els)).toEqual([100, 200, 150]);
		expect(table(els).rowH).toEqual([28]);
	});

	it("K23 a table with no width in the source is widened to 30% of the slide when it is narrower", () => {
		const els = buildPasted(measured({ colW: [50, 50] }), STAGE, ids) ?? [];
		expect(widths(els)).toEqual([192, 192]);
	});

	it("K23 a table with no width in the source is shrunk to 92% of the slide when it is wider", () => {
		const els = buildPasted(measured({ colW: [1000, 1000] }), STAGE, ids) ?? [];
		expect(widths(els)).toEqual([589, 589]);
	});

	it("K23 a width the source did write is kept, narrow or wider than the slide", () => {
		expect(widths(buildPasted(measured({ colW: [40, 40], absoluteWidth: true }), STAGE, ids) ?? [])).toEqual([40, 40]);
		expect(widths(buildPasted(measured({ colW: [900, 900], absoluteWidth: true }), STAGE, ids) ?? [])).toEqual([900, 900]);
	});

	it("K23 the stage's own size decides the 30% and 92% limits", () => {
		const els = buildPasted(measured({ colW: [50, 50] }), { w: 1920, h: 1080 }, ids) ?? [];
		expect(widths(els)).toEqual([288, 288]);
	});
});

describe("K23 the table element", () => {
	it("K23 is centred on the stage, with the thin default border", () => {
		const t = table(buildPasted(measured({ colW: [200, 200], rowH: [40, 40], absoluteWidth: true }), STAGE, ids) ?? []);
		expect(t).toMatchObject({ type: "table", x: 440, y: 320, border: { pt: 0.75, color: "999999" } });
	});

	it("K23 a table bigger than the stage starts at 0, not off the left edge", () => {
		const t = table(buildPasted(measured({ colW: [900, 900], rowH: [500, 500], absoluteWidth: true }), STAGE, ids) ?? []);
		expect([t.x, t.y]).toEqual([0, 0]);
	});

	it("K23 cells covered by a merge are marked and the merged cell keeps its span", () => {
		const m = measured({ rows: 2, cols: 2, cells: [at(0, 0, "m", { cs: 2, rs: 2 })] });
		const cells = (table(buildPasted(m, STAGE, ids) ?? []).cells as Rec[][]).flat();
		expect(cells.map((c) => [c.covered, c.colspan, c.rowspan])).toEqual([[false, 2, 2], [true, 1, 1], [true, 1, 1], [true, 1, 1]]);
	});

	it("K23 a span reaching past the cut is shortened to the table", () => {
		const m = measured({ rows: 1, cols: 2, colW: [100, 100], rowH: [30], cells: [at(0, 1, "x", { cs: 5 })] });
		const cells = table(buildPasted(m, STAGE, ids) ?? []).cells as Rec[][];
		expect(cells[0]?.[1]).toMatchObject({ colspan: 1, covered: false });
	});

	it("K23 source cells outside the table are left out and cells nobody wrote are empty defaults", () => {
		const m = measured({ cells: [at(0, 0, "a"), at(5, 5, "far")] });
		const cells = table(buildPasted(m, STAGE, ids) ?? []).cells as Rec[][];
		expect(cells).toHaveLength(2);
		expect(cells[1]?.[1]).toEqual({ ...defCell() });
		expect(JSON.stringify(cells)).not.toContain("far");
	});

	it("K23 a table with no rows or columns is nothing", () => {
		expect(buildPasted(measured({ rows: 0 }), STAGE, ids)).toBeNull();
		expect(buildPasted(measured({ cols: 0 }), STAGE, ids)).toBeNull();
	});
});

describe("K23 the pictures that were in the cells", () => {
	const pic = (extra: Rec = {}): MeasuredTable["pictures"][number] => ({ r: 0, c: 1, cs: 1, rs: 1, src: "data:image/png;base64,AA", w: 48, h: 32, dy: 2, natW: 96, natH: 64, ...extra });
	const fixed = (extra: Partial<MeasuredTable> = {}): MeasuredTable => measured({ colW: [100, 200], rowH: [60, 60], absoluteWidth: true, pictures: [pic()], ...extra });

	it("K23 the table and its pictures share one new group id, the table first", () => {
		const els = (buildPasted(fixed(), STAGE, ids) ?? []) as unknown as Rec[];
		expect(els.map((e) => e.type)).toEqual(["table", "image"]);
		expect(els[0]?.groupId).toMatch(/^grp/);
		expect(els[1]?.groupId).toBe(els[0]?.groupId);
	});

	it("K23 a table with no pictures has no group", () => {
		expect(table(buildPasted(measured(), STAGE, ids) ?? []).groupId).toBeUndefined();
	});

	it("K23 a picture sits centred in its column and keeps its offset down inside the row", () => {
		// table 300 x 120 on 1280 x 720: x 490, y 300; column 1 starts at 100 and is 200 wide; (200 - 48) / 2 = 76
		const els = (buildPasted(fixed(), STAGE, ids) ?? []) as unknown as Rec[];
		expect(els[1]).toMatchObject({ type: "image", x: 490 + 100 + 76, y: 300 + 2, w: 48, h: 32, natW: 96, natH: 64, dataUrl: "data:image/png;base64,AA" });
	});

	it("K23 a picture in a merged cell is centred in the merged width and its row span", () => {
		const m = fixed({ pictures: [pic({ r: 0, c: 0, cs: 2, rs: 2, dy: 500 })] });
		const els = (buildPasted(m, STAGE, ids) ?? []) as unknown as Rec[];
		// merged width 300: (300 - 48) / 2 = 126; the offset is held to what fits in the 120 px of two rows
		expect(els[1]).toMatchObject({ x: 490 + 126, y: 300 + (120 - 32) });
	});

	it("K23 a picture wider than its column is shrunk with its ratio to the column", () => {
		const els = (buildPasted(fixed({ pictures: [pic({ w: 400, h: 100, dy: 10 })] }), STAGE, ids) ?? []) as unknown as Rec[];
		expect(els[1]).toMatchObject({ w: 200, h: 50, x: 490 + 100, y: 300 + 5 });
	});

	it("K23 pictures follow the final widths when the table was scaled", () => {
		const m = measured({ colW: [700, 700], rowH: [60, 60], pictures: [pic({ w: 40, h: 40, dy: 0 })] });
		const els = (buildPasted(m, STAGE, ids) ?? []) as unknown as Rec[];
		const tw = widths(els).reduce((a, b) => a + b, 0);
		expect(tw).toBe(1178);
		const [w0, w1] = widths(els) as [number, number];
		expect(els[1]?.x).toBe(Math.round((1280 - tw) / 2) + w0 + Math.round((w1 - 40) / 2));
	});

	it("K23 every picture is a separate image element with its own id", () => {
		const els = (buildPasted(fixed({ pictures: [pic(), pic({ r: 1, c: 0 })] }), STAGE, ids) ?? []) as unknown as Rec[];
		const idList = els.map((e) => e.id);
		expect(new Set(idList).size).toBe(3);
	});
});
