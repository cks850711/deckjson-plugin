/* The lines of a merged cell (K73). Drawing and export read only the first cell of a merged one, and that
 * cell knows the lines of its own edges, not those at the far side of the block: a frame drawn cell by cell
 * around the table would end where a merged cell begins. So the first cell takes over the lines around the
 * block, and gives them back when it is split.
 *
 * The covered cells keep the lines they had. That is what brings the lines inside the block back. */
import { bSide, cellSide, tableMerge, type CellRange, type Side, type TableShape } from "./table";
import { putLine } from "./table-insert-lines";
import type { BorderLine, TableCell } from "./types";

/** A table as far as merging goes. Without a `border` its cells have only the lines they say themselves. */
export type MergeTable = TableShape & { border?: BorderLine | null };

type Line = BorderLine | null;

const SIDES: readonly Side[] = ["t", "r", "b", "l"];
const keyOf = (line: Line): string => JSON.stringify(bSide(line));

interface EdgeCell {
	cell: TableCell;
	/** How much of the side it is, in slide pixels. */
	size: number;
}

/** The cells along one side of a range, inside it. */
function along(el: TableShape, g: CellRange, side: Side): EdgeCell[] {
	const across = side === "t" || side === "b";
	const [from, to] = across ? [g.c0, g.c1] : [g.r0, g.r1];
	const fixed = side === "t" ? g.r0 : side === "b" ? g.r1 : side === "l" ? g.c0 : g.c1;
	const out: EdgeCell[] = [];
	for (let i = from; i <= to; i++) {
		const cell = across ? el.cells[fixed]?.[i] : el.cells[i]?.[fixed];
		if (cell) out.push({ cell, size: (across ? el.colW[i] : el.rowH[i]) ?? 0 });
	}
	return out;
}

/** The one line a side gets: a cell has one per side, so of several the longest, and of two as long the wider. */
function sideLine(own: { border: Line }, cells: readonly EdgeCell[], side: Side): Line {
	const found = new Map<string, { line: Line; size: number }>();
	for (const { cell, size } of cells) {
		const line = cellSide(own, cell, side);
		const seen = found.get(keyOf(line));
		if (seen) seen.size += size;
		else found.set(keyOf(line), { line, size });
	}
	const ranked = [...found.values()].sort((a, b) => b.size - a.size || (b.line?.pt ?? 0) - (a.line?.pt ?? 0));
	return ranked[0]?.line ?? null;
}

const rangeOf = (r: number, c: number, cell: TableCell): CellRange => ({ r0: r, c0: c, r1: r + (cell.rowspan || 1) - 1, c1: c + (cell.colspan || 1) - 1 });

/** Splits the merged cell at (r, c); a cell that is not merged is left alone. Each side's line goes to all the
 *  cells along it, unless they still have it: then it is their own lines, which can differ, that count. */
export function splitCell(el: MergeTable, r: number, c: number): void {
	const first = el.cells[r]?.[c];
	if (!first || first.covered || (first.colspan || 1) * (first.rowspan || 1) === 1) return;
	const own = { border: el.border ?? null };
	const g = rangeOf(r, c, first);
	const lines = SIDES.map((side) => ({ side, line: cellSide(own, first, side) }));
	tableMerge(el, r, c, 1, 1);
	for (const { side, line } of lines) {
		const others = along(el, g, side).filter((x) => x.cell !== first);
		if (others.some((x) => keyOf(cellSide(own, x.cell, side)) === keyOf(line))) continue;
		for (const x of others) putLine(own, x.cell, side, line);
	}
	/* The first cell's own right and bottom edges are inside the block now; the next cell still has their line. */
	const right = g.c1 > c ? el.cells[r]?.[c + 1] : undefined;
	const below = g.r1 > r ? el.cells[r + 1]?.[c] : undefined;
	if (right) putLine(own, first, "r", cellSide(own, right, "l"));
	if (below) putLine(own, first, "b", cellSide(own, below, "t"));
}

/** Splits every merged cell that starts in the range. */
export function splitWithin(el: MergeTable, g: CellRange): void {
	for (let r = g.r0; r <= g.r1; r++) for (let c = g.c0; c <= g.c1; c++) splitCell(el, r, c);
}

/** Merges a range that cuts no merged cell in two into its first cell, with the lines around the range. */
export function mergeRange(el: MergeTable, g: CellRange): void {
	splitWithin(el, g);
	const own = { border: el.border ?? null };
	const lines = SIDES.map((side) => ({ side, line: sideLine(own, along(el, g, side), side) }));
	tableMerge(el, g.r0, g.c0, g.c1 - g.c0 + 1, g.r1 - g.r0 + 1);
	for (const { side, line } of lines) putLine(own, el.cells[g.r0]?.[g.c0], side, line);
}
