/* Finding the way in the slide sorter (K94), where the pages stand in rows from left to right: which page an
 * arrow key goes to. Everything is worked out from the boxes as they are drawn, in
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

export type ArrowKey = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown";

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
