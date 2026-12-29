/* K94, K95: finding the way in a grid of pages: the page an arrow key goes to, and where a dragged page lands. */
import { describe, expect, it } from "vitest";
import { gridDrop, gridStep, type GridPage } from "../../src/core/model/page-grid";
import { movePage } from "../../src/core/model/pages";
import type { Page } from "../../src/core/model/types";

const W = 100;
const H = 80;
const GAP = 20;
const BAR = 20;

/** `count` pages, `cols` in a row; a page of `sections` starts a new row under its bar. */
function grid(count: number, cols: number, sections: number[] = []): GridPage[] {
	const out: GridPage[] = [];
	let col = 0;
	let top = 0;
	for (let i = 0; i < count; i++) {
		let bar = null;
		if (sections.includes(i)) {
			if (col > 0) top += H + GAP;
			bar = { left: 0, top, right: cols * (W + GAP) - GAP, bottom: top + BAR };
			top += BAR + GAP;
			col = 0;
		} else if (col === cols) {
			col = 0;
			top += H + GAP;
		}
		const left = col * (W + GAP);
		out.push({ box: { left, top, right: left + W, bottom: top + H }, bar });
		col++;
	}
	return out;
}
const boxes = (g: GridPage[]) => g.map((p) => p.box);
const ALL = { top: -1000, bottom: 100000 };

describe("K94 the arrows in the grid", () => {
	it("K94 left and right go to the page before and after, across rows, and stop at the ends", () => {
		const b = boxes(grid(8, 3));
		expect(gridStep(b, 1, "ArrowRight")).toBe(2);
		expect(gridStep(b, 2, "ArrowRight")).toBe(3);
		expect(gridStep(b, 3, "ArrowLeft")).toBe(2);
		expect(gridStep(b, 0, "ArrowLeft")).toBe(0);
		expect(gridStep(b, 7, "ArrowRight")).toBe(7);
	});

	it("K94 up and down go to the nearest page of the next row, and stay at the first and the last row", () => {
		const b = boxes(grid(8, 3));
		expect(gridStep(b, 1, "ArrowDown")).toBe(4);
		expect(gridStep(b, 4, "ArrowUp")).toBe(1);
		expect(gridStep(b, 1, "ArrowUp")).toBe(1);
		expect(gridStep(b, 6, "ArrowDown")).toBe(6);
	});

	it("K94 a short row takes its last page when nothing is straight below or above", () => {
		/* 0 1 2 / 3 4 5 / 6 7, and a section that ends its row early: 0 1 | 2 3 4 */
		expect(gridStep(boxes(grid(8, 3)), 5, "ArrowDown")).toBe(7);
		const s = boxes(grid(5, 3, [2]));
		expect(gridStep(s, 4, "ArrowUp")).toBe(1);
		expect(gridStep(s, 0, "ArrowDown")).toBe(2);
	});

	it("K94 one page, one column, and no page at all", () => {
		const one = boxes(grid(1, 3));
		for (const k of ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"] as const) expect(gridStep(one, 0, k)).toBe(0);
		expect(gridStep(boxes(grid(4, 1)), 1, "ArrowDown")).toBe(2);
		expect(gridStep([], 0, "ArrowDown")).toBe(0);
	});
});

/** Where the line stands, as [x of its middle, top]. */
const line = (g: GridPage[], x: number, y: number, seen = ALL) => {
	const d = gridDrop(g, x, y, seen);
	return d && { before: d.before, x: d.line.left + d.line.width / 2, top: d.line.top, tall: d.line.height > d.line.width };
};

describe("K95 where a page lands", () => {
	const g = grid(8, 3);

	it("K95 between two pages of a row, before the first and after the last of it", () => {
		expect(line(g, 115, 40)).toEqual({ before: 1, x: 110, top: 0, tall: true });
		expect(line(g, 60, 40)).toEqual({ before: 1, x: 110, top: 0, tall: true });
		expect(line(g, 5, 140)).toEqual({ before: 3, x: -10, top: 100, tall: true });
		expect(line(g, 335, 40)).toEqual({ before: 3, x: 350, top: 0, tall: true });
	});

	it("K95 a row that is not full, and the free space below the last one", () => {
		expect(line(g, 330, 240)).toEqual({ before: 8, x: 230, top: 200, tall: true });
		expect(line(g, 5, 900)).toEqual({ before: 6, x: -10, top: 200, tall: true });
	});

	it("K95 between two rows the nearer one counts", () => {
		expect(line(g, 5, 85)?.before).toBe(0);
		expect(line(g, 5, 96)?.before).toBe(3);
	});

	it("K95 a page cannot go between a section's bar and its first page: there it goes behind that page", () => {
		/* rows: 0 1 | bar, 2 3 4 */
		const s = grid(5, 3, [2]);
		expect(line(s, 5, 180)).toEqual({ before: 3, x: 110, top: 140, tall: true });
		expect(line(s, 115, 180)?.before).toBe(3);
		/* on the bar: the end of the section before it */
		expect(line(s, 5, 110)).toEqual({ before: 2, x: 230, top: 0, tall: true });
		expect(line(s, 330, 40)).toEqual({ before: 2, x: 230, top: 0, tall: true });
	});

	it("K95 before the very first page there is always a place, also when a section starts on it", () => {
		const s = grid(4, 3, [0]);
		for (const y of [10, 70]) expect(line(s, 5, y)).toMatchObject({ before: 0, tall: false });
		expect(line(s, 5, 10)?.top).toBeLessThan(0);
		expect(line(s, 60, 70)?.before).toBe(1);
	});

	it("K95 only rows that can be seen take the page", () => {
		expect(line(g, 5, 0, { top: 90, bottom: 300 })?.before).toBe(3);
		expect(line(g, 5, 999, { top: 0, bottom: 185 })?.before).toBe(3);
		/* the end of the section above the bar is out of sight */
		expect(line(grid(5, 3, [2]), 5, 110, { top: 95, bottom: 400 })?.before).toBe(3);
	});

	it("K95 one page, and none", () => {
		expect(line(grid(1, 3), 5, 5)?.before).toBe(0);
		expect(line(grid(1, 3), 95, 5)?.before).toBe(1);
		expect(gridDrop([], 5, 5, ALL)).toBeNull();
	});

	it("K95 the page is then where the line was: between the two pages on its sides", () => {
		for (const sections of [[], [0], [2], [1, 2], [0, 4]]) {
			const s = grid(7, 3, sections);
			for (let from = 0; from < 7; from++) {
				for (let x = -10; x < 360; x += 23) {
					for (let y = -10; y < 700; y += 17) {
						const at = gridDrop(s, x, y, ALL)?.before ?? -1;
						const pages = s.map((_, i) => ({ id: String(i) }) as Page);
						movePage(pages, String(from), at > from ? at - 1 : at);
						const now = pages.map((p) => Number(p.id));
						const i = now.indexOf(from);
						const rest = (n: number, step: number): number | undefined => (n === from ? n + step : n);
						if (at !== from && at !== from + 1) {
							expect(now[i - 1] ?? -1).toBe(rest(at - 1, -1));
							expect(now[i + 1] ?? 7).toBe(rest(at, 1));
						} else expect(i).toBe(from);
					}
				}
			}
		}
	});
});
