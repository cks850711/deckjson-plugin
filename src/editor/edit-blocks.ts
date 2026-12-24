/* The block a text or a cell is edited in is read back into the deck after what is typed there, so it must never
 * show less than the deck holds. A draw replaces it, but draws wait for each other, and a chart makes each take
 * about a second: what is typed in that time would go into a block from before the change and undo it.
 * So render() calls refreshBlocks() at once, and it fills the block from the deck when anything but the block
 * itself has changed the text. */
import { drawText } from "../core/render";
import { flushCellEdit, refreshCell, setSel } from "./cell-edit";
import type { EditorInstance } from "./instance";
import { editEl, openTextEdit, readSel, refreshText, setTextSel } from "./text-edit";

/** The block of the text being edited, drawn from the deck as it is now. */
function freshText(ed: EditorInstance): HTMLElement | null {
	const el = editEl(ed);
	return el ? drawText(ed.deck, el, ed.layout.host, { idPrefix: ed.idPrefix, lang: ed.envLang, defaults: ed.defaults, editingId: el.id }) : null;
}

export function refreshBlocks(ed: EditorInstance): void {
	refreshText(ed, () => freshText(ed));
	refreshCell(ed);
}

/** Opens the text that has just begun to be edited in the block that is on the slide, so that a key that comes
 *  before the draw goes into it (K55). A shape that had no text has no block yet and waits for the draw. */
export function openTextNow(ed: EditorInstance): void {
	const id = ed.textEdit?.id;
	const block = id === undefined ? null : ed.boxOf(id)?.querySelector(".txt");
	const fresh = block ? freshText(ed) : null;
	if (!block || !fresh) return;
	block.replaceChildren(...Array.from(fresh.childNodes));
	openTextEdit(ed);
}

/** Before a draw replaces the blocks: the caret as it is on screen. selectionchange comes later than the key that
 *  moved the caret, and with the caret of the key before, the next character lands in front of the last one. */
export function noteCarets(ed: EditorInstance): void {
	const s = readSel(ed);
	if (ed.textEdit && s) ed.textEdit.sel = s;
	flushCellEdit(ed); // with the text that is only in the block
}

/** While text is edited and the editor itself has the focus, because a press beside the text has left a field of the
 *  panel: the text takes the focus. A draw gives it too, but may be a second away, and there is none when the field
 *  had nothing to write; without the focus the edit would not end with the next press either. */
export function backToBlock(ed: EditorInstance): void {
	const { textEdit: te, cellEdit: ce } = ed;
	const root = (te ?? ce)?.root;
	if (!root?.isConnected || ed.viewDoc.activeElement !== ed.root) return;
	/* The press left the text itself: that ends the edit, and a key can come before the timer that does it. */
	if ((te ?? ce)?.leaving === root) return;
	root.focus({ preventScroll: true });
	if (te?.sel) setTextSel(ed, te.sel);
	else if (ce?.sel) setSel(ed, ce.sel);
}

/** Resolves when no input method is composing in the text being edited: a draw would take its characters away. A
 *  cell's block is read back by the draw instead (flushCellEdit). */
export async function composed(ed: EditorInstance): Promise<void> {
	/* A block without the focus composes nothing, whatever it has said last. */
	for (let te = ed.textEdit; te?.composing && te.root?.contains(ed.viewDoc.activeElement); te = ed.textEdit) {
		const { win } = ed;
		await new Promise((done) => void win.setTimeout(done, 30));
	}
}
