/* Undo and redo while a table cell is edited, once a Tab has added a row (K74) or a format was given (K83). These are
 * steps of the deck's history, the text in the block is the browser's, breaks and pastes included (cell-insert.ts),
 * and the keys have to go from one to the other: first the browser takes back what went into this cell, then the
 * deck's steps follow, back to where this run of editing began and no further, and the cell each was made from goes
 * on being edited.
 *
 * While there is nothing but text the keys are the browser's alone. */
import { setCellRuns } from "../core/model/cell-text";
import type { Snapshot } from "../core/model/history";
import { cellRuns } from "../core/model/table";
import { isTableEl } from "../core/model/table-structure";
import { mdOptsOf } from "../core/model/text";
import type { Deck, Run, TableCell } from "../core/model/types";
import { editedCell, leaveBlock, liveCell, type CellEdit } from "./cell-edit";
import { editCellAgain } from "./cell-enter";
import { placeIn, type CellPlace } from "./cell-run";
import type { EditorInstance } from "./instance";
import { browserStep } from "./native-undo";

function cellIn(ed: EditorInstance, deck: Deck, at: { id: string; r: number; c: number }): TableCell | undefined {
	const els = ed.masterEdit ? deck.master?.elements : deck.pages.find((p) => p.id === ed.pageId)?.elements;
	const el = els?.find((e) => e.id === at.id);
	return el && isTableEl(el) ? el.cells[at.r]?.[at.c] : undefined;
}

/** The text of the cell as it is on screen, in the form the deck would keep it. */
function onScreen(ed: EditorInstance): Run[] {
	const cur = editedCell(ed);
	if (!cur) return [];
	const cell = { ...cur.cell };
	setCellRuns(cell, cellRuns(liveCell(ed, cell)), mdOptsOf(ed.deck));
	return cellRuns(cell);
}

const same = (a: Run[], b: Run[]): boolean => JSON.stringify(a) === JSON.stringify(b);

/** The cell to go on with after the nth step from here, when this run of editing made that step. */
const ahead = (ed: EditorInstance, ce: CellEdit, redo: boolean, n = 0): CellPlace | null => (ce.run?.stepped ? placeIn(ce.run, ed.history.ahead(redo, n)) : null);

/** Whether the deck has a step the keys reach from the cell being edited. */
export function cellStepReady(ed: EditorInstance, redo: boolean): boolean {
	return !!ed.cellEdit && ahead(ed, ed.cellEdit, redo) !== null;
}

/** All that was typed in this cell is gone from it again, and its step on top of the history changes nothing. */
const takenBack = (ed: EditorInstance, ce: CellEdit): boolean => {
	const before = ce.pushed && ed.history.top() === ce.snap ? cellIn(ed, ce.snap.deck, ce) : undefined;
	return !!before && same(cellRuns(before), onScreen(ed));
};

/** Passes over that step. Redo is to bring the text back, so it is handed the deck with it. */
function skipTyping(ed: EditorInstance, ce: CellEdit): void {
	if (!ce.typed) {
		ed.history.drop();
		return;
	}
	const full: Snapshot = ed.snapshot();
	const cell = cellIn(ed, full.deck, ce);
	if (cell) setCellRuns(cell, ce.typed, mdOptsOf(ed.deck));
	ed.history.undo(full);
}

/** Lets the browser take its step in the block. Returns whether the text is another one now. */
function byBrowser(ed: EditorInstance, ce: CellEdit, redo: boolean): boolean {
	const text = onScreen(ed);
	if (!redo) ce.typed ??= text;
	browserStep(ed, redo);
	return !same(text, onScreen(ed));
}

/** One press of the undo or redo keys in the cell being edited. False when they are the browser's. */
export function cellStep(ed: EditorInstance, redo: boolean): boolean {
	const ce = ed.cellEdit;
	if (!ce?.run?.stepped || ce.composing) return false;
	const a = ed.viewDoc.activeElement;
	if (a !== ed.root && !ce.root?.contains(a)) return false; // a field of the panel undoes its own text
	if (!redo && takenBack(ed, ce)) {
		if (!ahead(ed, ce, false, 1)) return false;
		skipTyping(ed, ce);
	} else if (ce.pushed && byBrowser(ed, ce, redo)) return true;
	const to = ahead(ed, ce, redo);
	if (!to) return ce.pushed;
	const { root } = ce;
	if (redo) ed.redo();
	else ed.undo();
	if (root) leaveBlock(ed, root);
	if (cellIn(ed, ed.deck, to)) editCellAgain(ed, to);
	return true;
}
