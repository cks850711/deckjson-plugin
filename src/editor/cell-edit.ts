/* In-place editing of a table cell (K21): double-clicking a cell turns its content into a
 * contenteditable block (core render/cell-dom.ts) with all the text selected. Typing, deleting and
 * input method composition are left to the browser; Enter and Shift+Enter, paste and the no-break
 * shortcuts are made on the block too (the browser would choose between <br> and <div>). The block
 * is the truth while editing: it is read back into the cell's runs when editing ends or a format
 * needs the text, and a draw then hands a new block to openCellEdit() with the caret restored.
 * A cell is one paragraph, so a line break is a "\n" in the text and a selection is a range of
 * characters in the whole cell (core model/cell-text.ts).
 *
 * The panel's cell tab (props-cells.ts) acts on the selected characters, or, with only a caret, on
 * the cell being edited; formatCellSelection() and changeCell() are what it calls. The listeners sit
 * on the slide node and act only on events from the block being edited. */
import { patchCellRuns, setCellRuns, type CharSel } from "../core/model/cell-text";
import type { Snapshot } from "../core/model/history";
import { cellRuns } from "../core/model/table";
import { isTableEl } from "../core/model/table-structure";
import { mdOptsOf } from "../core/model/text";
import { noBreakChar, pastedText } from "../core/model/text-input";
import type { Run, TableCell, TableElement } from "../core/model/types";
import { cellPoint, cellSelOf, fillCellEdit, runsFromCell, settleMark, styleCellRoot } from "../core/render/cell-dom";
import type { EditorInstance } from "./instance";
import { drawSelection } from "./overlay";
import { cellAt } from "./table-cells";
import { isNode } from "./realm";
import { keepsFocus } from "./typed-field";

export interface CellEdit {
	/** The table and the cell (its top-left cell when it is a merged one). */
	id: string;
	r: number;
	c: number;
	/** Last known selection: kept on selectionchange, set when the caret is placed. */
	sel: CharSel | null;
	/** The contenteditable block, replaced on every draw. */
	root: HTMLElement | null;
	/** The cell's resolved runs when the current block was drawn: span keys point into it. */
	src: Run[];
	/** The cell's runs the block shows, as JSON; when the cell has others the block is out of date. */
	shows?: string;
	/** The undo step has been recorded (on the first change, so opening alone leaves none). */
	pushed: boolean;
	snap: Snapshot;
	composing: boolean;
	/** The block holds typed text the model does not have yet. Set by typing, cleared when the block
	 *  is read back or rebuilt; flushCellEdit() uses it so a draw or an undo snapshot that comes from
	 *  somewhere else (a late insert, say) cannot throw the text away. */
	unsynced?: boolean;
	/** Time of the last compositionend (Date.now()), 0 when none. */
	compEnd: number;
	/** The block that has just lost the focus, until it is known whether that ends the edit (onFocusOut). */
	leaving?: HTMLElement | null;
}

/** After a commit with Enter, some engines send compositionend before the keydown, which then no
 *  longer says isComposing; an Enter this soon after compositionend only confirms the choice. */
const COMPOSE_ENTER_MS = 60;
const TEXT_NODE = 3;

function editedCell(ed: EditorInstance): { el: TableElement; cell: TableCell; ce: CellEdit } | null {
	const ce = ed.cellEdit;
	const el = ce ? ed.elements().find((e) => e.id === ce.id) : undefined;
	const cell = ce && el && isTableEl(el) ? el.cells[ce.r]?.[ce.c] : undefined;
	return ce && el && isTableEl(el) && cell ? { el, cell, ce } : null;
}

/** Starts editing the cell under the pointer of table `el`; a press that is on no cell edits nothing. */
export function startCellEditAt(ed: EditorInstance, e: { clientX: number; clientY: number; target: EventTarget | null }, el: TableElement): void {
	const at = cellAt(ed, el.id, e);
	if (!at) return;
	ed.cellSel = null;
	ed.editing = el.id;
	ed.cellEdit = { id: el.id, r: at.r, c: at.c, sel: null, root: null, src: [], pushed: false, snap: ed.snapshot(), composing: false, compEnd: 0 };
	void ed.render();
}

function readSel(ed: EditorInstance): CharSel | null {
	const root = ed.cellEdit?.root;
	const s = ed.viewDoc.getSelection();
	return root && s && s.rangeCount ? cellSelOf(root, s.getRangeAt(0)) : null;
}

export function setSel(ed: EditorInstance, sel: CharSel): void {
	const ce = ed.cellEdit;
	const s = ed.viewDoc.getSelection();
	if (!ce?.root || !s) return;
	const a = cellPoint(ce.root, sel.o0);
	const b = cellPoint(ce.root, sel.o1);
	const r = ed.viewDoc.createRange();
	try {
		r.setStart(a.node, a.offset);
		r.setEnd(b.node, b.offset);
	} catch {
		return;
	}
	s.removeAllRanges();
	s.addRange(r);
	ce.sel = sel; // selectionchange arrives later; the selection is known now
}

/** The characters selected now: the live selection, else the last known one (focus may be in a field
 *  of the property panel, where the document's selection is not the text's). */
export function cellSelection(ed: EditorInstance): CharSel | null {
	return readSel(ed) ?? ed.cellEdit?.sel ?? null;
}

/** Puts the cell's text as it is in the deck into the block. */
function fill(ed: EditorInstance, ce: CellEdit, cell: TableCell, root: HTMLElement): void {
	ce.src = cellRuns(cell);
	ce.shows = JSON.stringify(ce.src);
	ce.unsynced = false;
	fillCellEdit(ed.doc, root, ce.src);
	/* K43: the caret may land outside every span (an empty cell, or everything deleted). */
	styleCellRoot(root, ce.src[0] ?? { text: "" });
}

/** Fills the block again when the cell was changed by anything but the block. The block itself stays, with its
 *  focus and the selection. Text typed since it was read back last is not in the deck: the draw sees to that. */
export function refreshCell(ed: EditorInstance): void {
	const cur = editedCell(ed);
	const ce = cur?.ce;
	if (!cur || !ce?.root || ce.unsynced || ce.composing || ce.shows === JSON.stringify(cellRuns(cur.cell))) return;
	const inside = readSel(ed) !== null;
	fill(ed, ce, cur.cell, ce.root);
	if (inside && ce.sel) setSel(ed, ce.sel);
}

/** Takes over the freshly drawn cell of the table being edited (called by every draw). */
export function openCellEdit(ed: EditorInstance): void {
	const cur = editedCell(ed);
	const ce = cur?.ce;
	const td = ce ? ed.boxOf(ce.id)?.querySelector<HTMLElement>(`td[data-r="${String(ce.r)}"][data-c="${String(ce.c)}"]`) : null;
	if (!cur || !ce || !td) {
		ed.cellEdit = null;
		ed.editing = null;
		return;
	}
	const root = ed.doc.createElement("div");
	fill(ed, ce, cur.cell, root);
	try {
		root.contentEditable = "plaintext-only";
	} catch {
		/* Not supported: the check below falls back to rich editing. */
	}
	if (root.getAttribute("contenteditable") !== "plaintext-only") root.contentEditable = "true";
	root.spellcheck = false;
	td.replaceChildren(root);
	ce.root = root;
	/* A panel field saved without being left keeps the focus (typed-field.ts). */
	if (keepsFocus(ed)) return;
	root.focus({ preventScroll: true });
	if (ce.sel) setSel(ed, ce.sel);
	else {
		ed.viewDoc.getSelection()?.selectAllChildren(root);
		ce.sel = readSel(ed);
	}
}

/** The shell forwards the document's selectionchange. */
export function cellSelectionChanged(ed: EditorInstance): void {
	const ce = ed.cellEdit;
	if (!ce?.root) return;
	const s = readSel(ed);
	if (s) ce.sel = s;
}

function dirty(ed: EditorInstance): void {
	const ce = ed.cellEdit;
	if (ce) ce.unsynced = true;
	if (ce && !ce.pushed) {
		ce.pushed = true;
		ed.commitUndo(ce.snap);
	}
}

/** The cell with the text as it is in the block now, for what the panel shows about the selected
 *  characters; the model itself is not changed. */
export function liveCell(ed: EditorInstance, cell: TableCell): TableCell {
	const ce = ed.cellEdit;
	return ce?.root ? { ...cell, runs: runsFromCell(ce.root, ce.src) } : cell;
}

/** Reads the block back into the cell's runs (a no-op when no cell is edited). */
function sync(ed: EditorInstance): void {
	const cur = editedCell(ed);
	if (!cur?.ce.root) return;
	setCellRuns(cur.cell, runsFromCell(cur.ce.root, cur.ce.src), mdOptsOf(ed.deck));
	cur.ce.shows = JSON.stringify(cellRuns(cur.cell));
	cur.ce.unsynced = false;
}

/** Writes typed text that is only in the block into the deck, keeping the caret. Called before
 *  anything that reads the deck or draws it again without ending the edit: the draw rebuilds the
 *  block from the deck, and an undo snapshot is taken from it. A no-op unless text was typed since
 *  the block was last read or rebuilt (a format that just changed the deck must not be undone by a
 *  stale block). */
export function flushCellEdit(ed: EditorInstance): void {
	const ce = ed.cellEdit;
	if (!ce?.root) return;
	const s = readSel(ed);
	if (s) ce.sel = s;
	if (ce.unsynced) sync(ed);
}

/** Ends editing and keeps the text. `redraw` false when the caller draws anyway. `read` false when
 *  the model was just changed and the block is stale (a format whose draw has not happened yet). */
export function commitCellEdit(ed: EditorInstance, redraw = true, read = true): void {
	const ce = ed.cellEdit;
	if (!ce) return;
	if (ce.pushed && read) sync(ed);
	ed.cellEdit = null;
	ed.editing = null;
	const root = ce.root;
	if (root) {
		/* Leave the block now, not at the redraw: a key that ended editing goes on to the shell's
		   handler, which must no longer see an editable element in focus. */
		const a = ed.viewDoc.activeElement;
		const held = !!a && root.contains(a);
		root.removeAttribute("contenteditable");
		if (held) {
			root.blur();
			ed.focusEditor();
		}
	}
	if (redraw) void ed.render();
}

/** Puts `text` in place of the selection, in the style of the character before it, with the caret
 *  after it. Done on the block like typing is, so the deck is written at the same moments as when the
 *  browser does the typing (on leaving, or when a format is applied), not at every key. */
function insert(ed: EditorInstance, text: string): void {
	const ce = ed.cellEdit;
	const root = ce?.root;
	const sel = cellSelection(ed);
	if (!ce || !root || !sel) return;
	dirty(ed);
	const a = cellPoint(root, sel.o0);
	const b = cellPoint(root, sel.o1);
	const r = ed.viewDoc.createRange();
	try {
		r.setStart(a.node, a.offset);
		r.setEnd(b.node, b.offset);
	} catch {
		return;
	}
	r.deleteContents();
	const at = r.startContainer;
	if (at.nodeType === TEXT_NODE) (at as Text).insertData(r.startOffset, text);
	else r.insertNode(ed.doc.createTextNode(text));
	settleMark(ed.doc, root);
	const o = Math.min(sel.o0, sel.o1) + text.length;
	setSel(ed, { o0: o, o1: o });
	drawSelection(ed); // the cell may have grown
}

/** Starts a change made from the panel: what was typed so far is read back, then the undo step is
 *  recorded (the state before the visit, or just now when typing already recorded it). */
function beginChange(ed: EditorInstance): void {
	const ce = ed.cellEdit;
	if (!ce) return;
	ce.sel = cellSelection(ed); // selectionchange may still be on its way, and the block is filled again
	sync(ed);
	ed.commitUndo(ce.pushed ? undefined : ce.snap);
	ce.pushed = true;
}

/** Changes the characters selected in the cell being edited as one undo step. False when no
 *  characters are selected (only a caret), so the caller can change the cell instead. */
export function formatCellSelection(ed: EditorInstance, fn: (run: Run) => void): boolean {
	const ce = ed.cellEdit;
	const sel = cellSelection(ed);
	if (!ce || !sel || sel.o1 <= sel.o0) return false;
	beginChange(ed);
	const cur = editedCell(ed);
	if (cur) patchCellRuns(cur.cell, sel, mdOptsOf(ed.deck), fn);
	ce.sel = sel;
	void ed.render();
	return true;
}

/** Changes the cell being edited (its own style: size, bold, alignment...) as one undo step. */
export function changeCell(ed: EditorInstance, fn: (cell: TableCell, el: TableElement) => void): void {
	beginChange(ed);
	const cur = editedCell(ed);
	if (cur) fn(cur.cell, cur.el);
	void ed.render();
}

/** Starts a change of the table itself while one of its cells is edited (layout, structure). */
export function beforeTableChange(ed: EditorInstance): void {
	beginChange(ed);
}

/** What debugState() shows: the cell being edited and the selection in it. */
export function cellEditState(ed: EditorInstance): { id: string; r: number; c: number; sel: CharSel | null } | null {
	const ce = ed.cellEdit;
	return ce ? { id: ce.id, r: ce.r, c: ce.c, sel: ce.sel ? { ...ce.sel } : null } : null;
}

/** The Escape that ended an edit last, so the shell's handler, which sees the same key afterwards,
 *  leaves the table selected (the reference keeps it selected). */
const escaped = new WeakMap<EditorInstance, Event>();
export const escapeTaken = (ed: EditorInstance, e: Event): boolean => escaped.get(ed) === e;

function onKey(ed: EditorInstance, ce: CellEdit, e: KeyboardEvent): void {
	/* An input method's keys ("Process" is Chrome's key for them) belong to it, Escape included. */
	if (e.isComposing || e.key === "Process") return;
	const nb = noBreakChar(e);
	if (nb) {
		e.preventDefault();
		insert(ed, nb);
		return;
	}
	if (e.key === "Enter" && ce.compEnd && Date.now() - ce.compEnd < COMPOSE_ENTER_MS) {
		ce.compEnd = 0;
		return;
	}
	if (e.key === "Enter") {
		/* The break is made here, not by the browser, which would choose between <br> and <div>. */
		e.preventDefault();
		insert(ed, "\n");
	} else if (e.key === "Tab") e.preventDefault(); // no jump to another cell, and no focus leaving the block
	else if (e.key === "Escape") {
		e.preventDefault();
		escaped.set(ed, e);
		commitCellEdit(ed);
	}
}

function onFocusOut(ed: EditorInstance, root: HTMLElement, to: EventTarget | null): void {
	if (ed.cellEdit) ed.cellEdit.leaving = isNode(to) && ed.layout.props.contains(to) ? null : root;
	ed.win.setTimeout(() => {
		const cur = ed.cellEdit;
		if (!cur || cur.root !== root) return; // a redraw replaced this block
		cur.leaving = null;
		const a = ed.viewDoc.activeElement;
		/* Focus in the property panel keeps editing: its buttons act on the selected characters. */
		if (a && (root.contains(a) || ed.layout.props.contains(a))) return;
		commitCellEdit(ed);
	}, 0);
}

export function attachCellEdit(ed: EditorInstance): void {
	const slide = ed.layout.slide;
	/** The edit state when `e` comes from the block being edited. */
	const mine = (e: Event): CellEdit | null => {
		const ce = ed.cellEdit;
		return ce?.root && isNode(e.target) && ce.root.contains(e.target) ? ce : null;
	};
	ed.listen(slide, "keydown", (e) => {
		const ce = mine(e);
		if (ce) onKey(ed, ce, e);
	});
	ed.listen(slide, "input", (e) => {
		const ce = mine(e);
		/* The block is the truth while editing; the deck is written when editing ends or a format needs it
		   (the reference does the same, so a cell's text is not in the deck until then). Composing text is
		   temporary anyway. */
		if (!ce || ce.composing) return;
		dirty(ed);
		drawSelection(ed); // a cell that wraps makes the table taller
	});
	/* A paste or a drop brings only its plain text, never the HTML. dragover must be cancelled or the
	   browser never fires drop. */
	ed.listen(slide, "paste", (e) => {
		if (!mine(e)) return;
		e.preventDefault();
		const t = pastedText(e.clipboardData);
		if (t) insert(ed, t);
	});
	ed.listen(slide, "dragover", (e) => {
		if (mine(e)) e.preventDefault();
	});
	ed.listen(slide, "drop", (e) => {
		if (!mine(e)) return;
		e.preventDefault();
		const t = pastedText(e.dataTransfer);
		if (t) insert(ed, t);
	});
	ed.listen(slide, "compositionstart", (e) => {
		const ce = mine(e);
		if (!ce) return;
		ce.composing = true;
		ce.compEnd = 0;
	});
	ed.listen(slide, "compositionend", (e) => {
		const ce = mine(e);
		if (!ce) return;
		ce.composing = false;
		ce.compEnd = Date.now();
		dirty(ed);
		drawSelection(ed);
	});
	ed.listen(slide, "focusout", (e) => {
		const ce = mine(e);
		if (ce?.root) onFocusOut(ed, ce.root, e.relatedTarget);
	});
}
