/* The deck as it is right now, for the shell to save or keep a working copy of (W05).
 *
 * The editor's own deck is up to date except for two things: text typed in a table cell that is still being edited
 * (it is in the cell's block until something reads it back) and text of an input method's composition in progress.
 * Both are read back here without ending the edit, so saving while typing keeps the caret, the selection and the
 * focus where they are and loses no character. An equation paragraph being edited shows its `$$source$$` text; the
 * copy folds it back the way ending the edit would. The live deck itself is not given out. */
import { mathFold } from "../core/model/runs";
import { mdOptsOf } from "../core/model/text";
import type { Deck, Paragraph } from "../core/model/types";
import { cloneJson } from "../core/model/util";
import { flushCellEdit } from "./cell-edit";
import { syncHistoryButtons } from "./history-buttons";
import type { EditorInstance } from "./instance";
import { editEl, sync } from "./text-edit";

export function currentDeck(ed: EditorInstance): Deck {
	const te = ed.textEdit;
	if (te?.root && (te.pushed || te.composing)) sync(ed);
	flushCellEdit(ed);
	const copy = cloneJson(ed.deck);
	const editing = te ? editEl(ed) : null;
	if (editing) {
		const pool = ed.masterEdit ? copy.master?.elements : copy.pages.find((p) => p.id === ed.pageId)?.elements;
		const el = pool?.find((e) => e.id === editing.id) as { paras?: Paragraph[] | null } | undefined;
		if (el?.paras) mathFold(el.paras, mdOptsOf(copy));
	}
	return copy;
}

/** What may change the deck without a draw after it: typing, a control's change, the end of a drag, a paste. Together
 *  with the end of every draw (instance.ts) it makes MountOptions.onChange; returns the function that calls it. */
export function attachChange(ed: EditorInstance, onChange: (() => void) | undefined): () => void {
	const notify = () => {
		if (ed.isDestroyed()) return;
		syncHistoryButtons(ed); // what was just done may have changed what undo and redo can reach
		onChange?.();
	};
	for (const type of ["input", "change", "pointerup", "keyup", "cut", "paste", "drop"] as const) ed.listen(ed.root, type, notify);
	return notify;
}
