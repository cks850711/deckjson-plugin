/* Finding the way in the slide sorter (K94, K95), where the pages stand in rows from left to right: which page an
 * arrow key goes to, and where a dragged page lands. Everything is worked out from the boxes as they are drawn, in
 * the order of the pages, so the number of pages in a row is not needed and may differ from row to row. */

export interface Box {
	readonly left: number;
	readonly top: number;
	readonly right: number;
	readonly bottom: number;
}

/** A page, and the bar over it when a section starts on it (the page then begins a new row). */
export interface GridPage {
	readonly box: Box;
	readonly bar: Box | null;
}

/** Where a dragged page lands: `before` pages of the deck, the dragged one counted too, come before it. */
export interface GridDrop {
	readonly before: number;
	readonly line: { readonly left: number; readonly top: number; readonly width: number; readonly height: number };
}

export type ArrowKey = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown";

export const LINE = 4;
/** From a page to the line beside it when there is no page on the other side: half the space between two pages. */
export const BESIDE = 10;
/** From the bar of the first section to the line above it. */
export const ABOVE = 6;
/** How much of a row has to be seen for a page to land in it. */
export const SEEN = 12;

const middle = (b: Box): number => (b.left + b.right) / 2;

/** The numbers of the pages, row by row. */
function rowsOf(boxes: readonly Box[]): number[][] {
	const rows: number[][] = [];
	boxes.forEach((b, i) => {
		const before = boxes[i - 1];
		if (before && Math.abs(before.top - b.top) < 1) rows.at(-1)?.push(i);
		else rows.push([i]);
	});
	return rows;
}

/** The page an arrow goes to from the page `at`: the one before or after, or the nearest one of the row above or
 *  below; `at` itself when there is none. */
export function gridStep(boxes: readonly Box[], at: number, key: ArrowKey): number {
	if (key === "ArrowLeft") return Math.max(0, at - 1);
	if (key === "ArrowRight") return Math.max(0, Math.min(boxes.length - 1, at + 1));
	const from = boxes[at];
	const rows = rowsOf(boxes);
	const row = rows[rows.findIndex((r) => r.includes(at)) + (key === "ArrowDown" ? 1 : -1)];
	if (!from || !row) return at;
	const off = (i: number): number => Math.abs(middle(boxes[i] ?? from) - middle(from));
	return row.reduce((best, i) => (off(i) < off(best) ? i : best));
}

/** An upright line from the top to the bottom of `b`, with its middle at `x`. */
const upright = (b: Box, x: number): GridDrop["line"] => ({ left: x - LINE / 2, top: b.top, width: LINE, height: b.bottom - b.top });

/** The place before `before`, with the line at the right of the page that comes before it. */
function after(pages: readonly GridPage[], before: number): GridDrop | null {
	const box = pages[before - 1]?.box;
	if (!box) return null;
	const next = pages[before]?.box;
	const beside = next && Math.abs(next.top - box.top) < 1 ? (box.right + next.left) / 2 : box.right + BESIDE;
	return { before, line: upright(box, beside) };
}

/** The place before the first page of a row. A page that lands before the first page of a section belongs to the
 *  section before it and is drawn over the bar; so this is no place in that row, and the page goes behind the first
 *  one. Only before the first page of the deck there is no other way to get: the line is then over the bar, or at
 *  `top`, where the part in sight begins, when that is further down. */
function atStart(pages: readonly GridPage[], first: number, top: number): GridDrop | null {
	const page = pages[first];
	if (!page) return null;
	const { box, bar } = page;
	if (!bar) return { before: first, line: upright(box, box.left - BESIDE) };
	if (first > 0) return after(pages, first + 1);
	return { before: 0, line: { left: box.left, top: Math.max(bar.top - ABOVE, top), width: box.right - box.left, height: LINE } };
}

/** Where a page let go at `x`, `y` lands: beside the nearest page of the nearest row, on the side of it the pointer
 *  is on. On the bar of a section it goes to the end of the section before. `seen` is the part of the grid that is
 *  in sight: a page never lands in a row that is not. */
export function gridDrop(pages: readonly GridPage[], x: number, y: number, seen: { readonly top: number; readonly bottom: number }): GridDrop | null {
	const inSight = (b: Box): boolean => b.bottom - seen.top >= SEEN && seen.bottom - b.top >= SEEN;
	const away = (b: Box): number => Math.max(b.top - y, y - b.bottom, 0);
	const found: { off: number; drop: () => GridDrop | null }[] = [];
	for (const row of rowsOf(pages.map((p) => p.box))) {
		const first = row[0] ?? 0;
		const page = pages[first];
		if (!page) continue;
		const above = pages[first - 1]?.box;
		if (page.bar && (above ? inSight(above) : inSight(page.bar))) found.push({ off: away(page.bar), drop: () => (first > 0 ? after(pages, first) : atStart(pages, 0, seen.top)) });
		if (!inSight(page.box)) continue;
		const passed = row.filter((i) => middle(pages[i]?.box ?? page.box) < x).length;
		found.push({ off: away(page.box), drop: () => (passed ? after(pages, first + passed) : atStart(pages, first, seen.top)) });
	}
	const best = found.length ? found.reduce((a, b) => (b.off < a.off ? b : a)) : null;
	return best?.drop() ?? null;
}
