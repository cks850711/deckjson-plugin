/* A range of cells as text (C03): what a spreadsheet, or a table on a web page, puts on the clipboard
 * next to its html. A tab between cells, a line for each row. Only this text is read for the chart data
 * table, never the html, so there is no markup to make harmless. */

const lastBreak = /(?:\r\n|\r|\n)$/;

/** Whether `s` is more than one cell. A single copied cell may end with a line break. */
export const isGrid = (s: string): boolean => /[\t\r\n]/.test(s.replace(lastBreak, ""));

/** A cell with a tab, a line break or a quote in it is written in quotes, its own quotes doubled. Returns where
 *  it ends and what it says, or null when the quote at `from` is only a character of the text. */
function quoted(s: string, from: number): { end: number; cell: string } | null {
	let i = from + 1;
	for (;;) {
		const q = s.indexOf('"', i);
		if (q < 0) return null;
		if (s[q + 1] !== '"') {
			const inside = s.slice(from + 1, q);
			const ends = q + 1 === s.length || s[q + 1] === "\t" || s[q + 1] === "\n";
			/* Not every program quotes: "a" in such a cell is the text itself. */
			return ends && /["\t\n]/.test(inside) ? { end: q + 1, cell: inside.replace(/""/g, '"') } : null;
		}
		i = q + 2;
	}
}

/** The cells of a copied range, row by row (rows may differ in length); null when it has more than `maxRows` rows.
 *  A line break inside a cell becomes a space: every cell of the chart table is one line. */
export function readGrid(text: string, maxRows: number): string[][] | null {
	const s = text.replace(/\r\n?/g, "\n");
	const stop = s.endsWith("\n") ? s.length - 1 : s.length;
	const rows: string[][] = [];
	let row: string[] = [];
	for (let i = 0; ; ) {
		const q = s[i] === '"' ? quoted(s, i) : null;
		let end = q?.end ?? i;
		if (!q) while (end < stop && s[end] !== "\t" && s[end] !== "\n") end++;
		row.push(q ? q.cell.replace(/\s*\n\s*/g, " ") : s.slice(i, end));
		if (end < stop && s[end] === "\t") {
			i = end + 1;
			continue;
		}
		rows.push(row);
		if (end >= stop) return rows;
		if (rows.length >= maxRows) return null;
		row = [];
		i = end + 1;
	}
}
