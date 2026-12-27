/* Text that goes into the cell being edited by other means than typing: the line break of Enter, a paste, a drop, a
 * no-break character. The browser is asked to put it in, so that it is a step of its undo between the typed ones
 * (K83). Made on the nodes behind its back it is no step, and the browser's next undo then took away the text typed
 * before a break and left the break. */
import { cellPoint, settleMark } from "../core/render/cell-dom";
import { cellSelection, dirty, setSel } from "./cell-edit";
import type { EditorInstance } from "./instance";
import { browserInsert } from "./native-undo";
import { drawSelection } from "./overlay";

const TEXT_NODE = 3;

/** For a DOM whose browser does no editing. */
function onNodes(ed: EditorInstance, root: HTMLElement, sel: { o0: number; o1: number }, text: string): void {
	const a = cellPoint(root, sel.o0);
	const b = cellPoint(root, sel.o1);
	const r = ed.viewDoc.createRange();
	r.setStart(a.node, a.offset);
	r.setEnd(b.node, b.offset);
	r.deleteContents();
	const at = r.startContainer;
	if (at.nodeType === TEXT_NODE) (at as Text).insertData(r.startOffset, text);
	else r.insertNode(ed.doc.createTextNode(text));
	settleMark(ed.doc, root);
}

/** Puts `text` in place of the selection, in the style of the character before it, with the caret after it. Only the
 *  block is changed, as by typing, so the deck is written at the same moments: on leaving, or for a format. */
export function insertInCell(ed: EditorInstance, text: string): void {
	const ce = ed.cellEdit;
	const root = ce?.root;
	const sel = cellSelection(ed);
	if (!ce || !root || !sel) return;
	dirty(ed);
	/* Chrome adds to its last step whatever follows it, until a script sets the selection. Set here and again below,
	   it keeps what goes in now apart from what was typed before and what is typed next. */
	setSel(ed, sel);
	ce.inserting = true;
	const done = browserInsert(ed, text);
	ce.inserting = false;
	if (!done) onNodes(ed, root, sel, text);
	const o = sel.o0 + text.length;
	setSel(ed, { o0: o, o1: o });
	drawSelection(ed); // the cell may have grown
}
