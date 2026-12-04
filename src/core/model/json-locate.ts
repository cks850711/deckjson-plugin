/* Finding things in the text of a page's JSON (K38): the object of an element, and of one cell of a
 * table, so a panel can mark what is selected on the slide. The text may have been edited by hand and
 * be broken anywhere, so this reads it with one forward scan that knows strings and never throws; what
 * it cannot find it does not mark. */

/** `[start, end)` of a piece of the text. */
export type Range = [number, number];

/** One token of the text: a string, or an opening or closing bracket. `open` holds the start of each
 *  bracket still open (for a closing bracket, those left after it was closed) and `start` is where
 *  the one that was just closed began. */
interface Token {
	kind: "str" | "{" | "[" | "}" | "]";
	at: number;
	end: number;
	value: string;
	open: readonly number[];
	start: number;
	/** The first character after a string that is not a space. */
	after: string;
}

/** Visits the text token by token; a Range returned from `on` stops the scan with that result. */
function scan(text: string, on: (t: Token) => Range | null): Range | null {
	const open: number[] = [];
	for (let i = 0; i < text.length; i++) {
		const ch = text[i] ?? "";
		let t: Token | null = null;
		if (ch === '"') {
			let j = i + 1;
			while (j < text.length && text[j] !== '"') j += text[j] === "\\" ? 2 : 1;
			if (j >= text.length) return null;
			t = { kind: "str", at: i, end: j + 1, value: text.slice(i + 1, j), open, start: -1, after: text.slice(j + 1).trimStart().slice(0, 1) };
			i = j;
		} else if (ch === "{" || ch === "[") {
			open.push(i);
			t = { kind: ch, at: i, end: i + 1, value: "", open, start: i, after: "" };
		} else if (ch === "}" || ch === "]") {
			const start = open.pop() ?? -1;
			t = { kind: ch, at: i, end: i + 1, value: "", open, start, after: "" };
		}
		const r = t && on(t);
		if (r) return r;
	}
	return null;
}

/** The object of the element whose `id` is `id`: an object directly in the page's list of elements (or
 *  in a bare list), not the page itself and not something nested inside an element. */
export function elementRange(text: string, id: string): Range | null {
	/* The "id" of each object, filled in when its key and value go by. */
	const ids = new Map<number, string>();
	let key = "";
	return scan(text, (t) => {
		if (t.kind === "str") {
			const top = t.open[t.open.length - 1];
			if (t.after === ":") key = t.value;
			else if (key === "id" && top !== undefined && text[top] === "{") ids.set(top, t.value);
			return null;
		}
		if (t.kind !== "}" || ids.get(t.start) !== id) return null;
		/* Left open after it: [page, list] in a page, [list] in a bare list. */
		const inList = text[t.open[t.open.length - 1] ?? -1] === "[";
		return inList && t.open.length <= 2 ? [t.start, t.end] : null;
	});
}

/** The object of the cell at row `r`, column `c` of the table `id`: found from the element's "cells"
 *  list, the rows being the lists in it and the cells the objects in each row. */
export function cellRange(text: string, id: string, r: number, c: number): Range | null {
	const el = elementRange(text, id);
	if (!el) return null;
	const part = text.slice(el[0], el[1]);
	const cells = part.indexOf('"cells"');
	const from = cells < 0 ? -1 : part.indexOf("[", cells);
	if (from < 0) return null;
	let row = -1;
	let col = -1;
	const hit = scan(part.slice(from), (t) => {
		if (t.kind === "[" && t.open.length === 2) {
			row++;
			col = -1;
		} else if (t.kind === "{" && t.open.length === 3) col++;
		else if (t.kind === "}" && t.open.length === 2 && row === r && col === c) return [t.start, t.end];
		return null;
	});
	return hit && [el[0] + from + hit[0], el[0] + from + hit[1]];
}
