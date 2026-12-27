/* One run of cell editing (K74): from the double-click that opened a cell, through the cells Tab went on to,
 * until the editing ends. Each undo step made meanwhile remembers which cell was being edited, so that undo
 * can go back there without leaving the cells (cell-undo.ts). */
import type { Snapshot } from "../core/model/history";
import type { EditorInstance } from "./instance";

export interface CellRun {
	/** Something in it was a step of the deck's history and not of the browser's: a row a Tab added, a format. */
	stepped: boolean;
}

export interface CellPlace {
	run: CellRun;
	/** The table and the cell. */
	id: string;
	r: number;
	c: number;
}

const places = new WeakMap<Snapshot, CellPlace>();

/** Remembers for `s` the cell `at`, or the one being edited now, if any. */
export function noteCell(ed: EditorInstance, s: Snapshot, at: Partial<CellPlace> | null = ed.cellEdit): Snapshot {
	const { run, id, r, c } = at ?? {};
	if (run && id !== undefined && r !== undefined && c !== undefined) places.set(s, { run, id, r, c });
	return s;
}

/** The cell of step `s`, when it was made in `run`. */
export function placeIn(run: CellRun, s: Snapshot | null): CellPlace | null {
	const at = s ? places.get(s) : undefined;
	return at?.run === run ? at : null;
}
