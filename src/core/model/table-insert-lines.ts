/* The lines of a new column or row (K63). Every cell keeps its own four sides and a shared edge is kept
 * by the cells on both sides of it, so the lines are read from the table as it is, and written on the new
 * cells and their neighbours once the new cells are in. "Place" counts along the direction of the insert
 * (columns for a new column), "lane" across it. */
import { bSide, cellSide, type Side } from "./table";
import type { TableParts } from "./table-structure";
import type { BorderLine, TableCell } from "./types";

type Line = BorderLine | null;

interface Sides {
	before: Side;
	after: Side;
	crossBefore: Side;
	crossAfter: Side;
}

const SIDES: Readonly<Record<"col" | "row", Sides>> = {
	col: { before: "l", after: "r", crossBefore: "t", crossAfter: "b" },
	row: { before: "t", after: "b", crossBefore: "l", crossAfter: "r" },
};

/** The cell drawn at every row and column, the merged one where that covers it. */
function owners(el: TableParts): TableCell[][] {
	const out: TableCell[][] = el.rowH.map(() => []);
	el.cells.forEach((row, r) =>
		row.forEach((cell, c) => {
			if (cell.covered) return;
			for (const line of out.slice(r, r + (cell.rowspan || 1))) for (let x = c; x < Math.min(el.colW.length, c + (cell.colspan || 1)); x++) line[x] = cell;
		}),
	);
	return out;
}

/** The lines of the table as it is. */
function reader(el: TableParts, way: "col" | "row") {
	const own = { border: el.border ?? null };
	const grid = owners(el);
	const n = way === "col" ? el.colW.length : el.rowH.length;
	const lanes = way === "col" ? el.rowH.length : el.colW.length;
	const at = (i: number, j: number): TableCell | undefined => (way === "col" ? grid[j]?.[i] : grid[i]?.[j]);
	const side = (cell: TableCell | undefined, s: Side): Line => (cell ? cellSide(own, cell, s) : null);
	/* What is drawn between two cells: of two halves that differ the wider one shows. Undefined inside a
	 * merged cell, where there is no edge. */
	const edge = (a: TableCell | undefined, sa: Side, b: TableCell | undefined, sb: Side): Line | undefined => {
		if (a && a === b) return undefined;
		const [x, y] = [side(a, sa), side(b, sb)];
		return y && (!x || y.pt > x.pt) ? y : x;
	};
	return { own, n, lanes, at, side, edge };
}

type Reader = ReturnType<typeof reader>;

const same = (a: Line, b: Line): boolean => JSON.stringify(a) === JSON.stringify(b);

/** 0 to `count` - 1, `from` first, then what is before it, nearest first, then what is after it. */
function nearest(from: number, count: number): number[] {
	const all = Array.from({ length: count }, (_x, i) => i);
	return [...all.slice(0, from + 1).reverse(), ...all.slice(from + 1)];
}

/** Sets one side of a cell, leaving it alone when it already shows that line. */
export function putLine(own: { border: Line }, cell: TableCell | undefined, s: Side, line: Line | undefined): void {
	if (cell && line !== undefined && !same(cellSide(own, cell, s), line)) cell.border = { ...cell.border, [s]: bSide(line) };
}

export interface LineRules {
	/** The place the new cells take their look from. */
	from: number;
	/** The new row comes right under the header. */
	header: boolean;
	/** The boundaries under the header, whose lines are its own. */
	head: readonly number[];
}

/** Which of the table's lines go where, for a column or row put in at `place`. */
function picker(el: TableParts, way: "col" | "row", place: number, rules: LineRules, table: Reader) {
	const s = SIDES[way];
	const { n, lanes, at, side, edge } = table;
	const crossed = el.cells.some((row) => row.some((c) => !c.covered && !!(side(c, s.crossBefore) || side(c, s.crossAfter))));
	const acrossAt = (k: number): Line | undefined => {
		for (const i of nearest(rules.from, n)) {
			const line = edge(at(i, k - 1), s.crossAfter, at(i, k), s.crossBefore);
			if (line !== undefined) return line;
		}
		return undefined;
	};
	/* A boundary across the lanes, as the place the look comes from has it, or the nearest place with an
	 * edge there. Where merged cells hide it from end to end: the lightest of the other lines inside. */
	const across = (k: number): Line | undefined => {
		const line = acrossAt(k);
		if (line !== undefined) return line;
		const others = Array.from({ length: lanes - 1 }, (_x, i) => acrossAt(i + 1)).filter((l): l is Line => l !== undefined);
		return others.length ? others.reduce((a, x) => (!a || !x ? null : x.pt < a.pt ? x : a)) : undefined;
	};
	const b = (i: number, j: number): Line | undefined => edge(at(i - 1, j), s.after, at(i, j), s.before);
	const inner = (i: number, j: number): boolean => i > 0 && i < n && b(i, j) !== undefined;
	/* The first of the boundaries `tries` with an edge in lane j, or else in the nearest lane: merged cells
	 * can leave a lane without one. */
	const search = (j: number, tries: readonly number[]): [number, number] | null => {
		for (const x of nearest(j, lanes)) {
			const i = tries.find((k) => inner(k, x));
			if (i !== undefined) return [i, x];
		}
		return null;
	};
	/* The ordinary line a split boundary gets on its other side. */
	const ordinary = (j: number, tries: readonly number[]): Line => {
		const found = n > 2 ? search(j, tries.filter((i) => !rules.head.includes(i))) : null;
		if (found) return b(...found) ?? null;
		/* The only boundary there is to go by. In a table with no lines across, one unlike the outside is a
		 * divider, such as the line under the header of a three-line table, and is not repeated. */
		const only = search(j, [...rules.head, place, place - 1, place + 1, ...Array.from({ length: n }, (_x, i) => i)]);
		if (!only) return b(place, j) ?? null; // one column or row: the outside is all there is
		const line = b(...only) ?? null;
		return crossed || same(line, b(0, only[1]) ?? null) || same(line, b(n, only[1]) ?? null) ? line : null;
	};
	/* The two lines of the split boundary: before the new cell and after it. */
	const split = (j: number): [Line | undefined, Line | undefined] => {
		if (place === 0) return [b(0, j), ordinary(j, [1, 2])];
		if (place === n) return [ordinary(j, [n - 1]), b(n, j)];
		if (rules.header) return [b(place, j), ordinary(j, [place + 1])];
		return [ordinary(j, [place - 1, place + 1]), b(place, j)];
	};
	return { across, split };
}

/**
 * Reads the lines a column or row put in at `place` needs, and returns what writes them once the new cells
 * (one per lane) are in.
 *
 * Along the new cells each boundary has the line its neighbour has. The boundary that is split becomes two:
 * one keeps its line (the outside of the table, the line under the header, a line above a total) and the
 * other gets an ordinary line between two columns or rows.
 */
export function newLines(el: TableParts, way: "col" | "row", place: number, rules: LineRules): (fresh: readonly TableCell[]) => void {
	const s = SIDES[way];
	const table = reader(el, way);
	const { own, n, lanes, at } = table;
	const { across, split } = picker(el, way, place, rules, table);
	const plan = Array.from({ length: lanes }, (_x, j) => {
		const prev = place > 0 ? at(place - 1, j) : undefined;
		const next = place < n ? at(place, j) : undefined;
		if (prev && prev === next) return null; // a merged cell goes through: the new cell is covered
		const [first, second] = split(j);
		return { prev, next, first, second, top: across(j), bottom: across(j + 1) };
	});
	return (fresh) =>
		plan.forEach((p, j) => {
			const cell = fresh[j];
			if (!p || !cell) return;
			putLine(own, cell, s.crossBefore, p.top);
			putLine(own, cell, s.crossAfter, p.bottom);
			putLine(own, p.prev, s.after, p.first);
			putLine(own, cell, s.before, p.first);
			putLine(own, cell, s.after, p.second);
			putLine(own, p.next, s.before, p.second);
		});
}
