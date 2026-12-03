/* In-place text editing (K13): double-clicking a text box or a shape turns its drawn text block
 * into a contenteditable. Typing, deleting and input method composition are left to the browser and
 * read back into the element's paragraphs after every input (core render/text-dom.ts). Enter, paste
 * and the no-break shortcuts change the paragraphs in the model instead (core model/runs.ts) and
 * draw the page again; the draw hands the new text block straight back to openTextEdit() with the
 * caret restored, before any further key can arrive.
 *
 * The listeners sit on the slide node and act only on events from the text block being edited.
 * Keys still reach the shell's handler afterwards; handleKey() leaves them alone while editing. */
import { mdOptsOf, mkParas } from "../core/model/text";
import { applyRange, deleteRange, insertText, mathFold, panelRun, setAllRuns, splitParagraph, type PanelRun, type TextPos, type TextSel } from "../core/model/runs";
import { toggleRun, type ToggleKind } from "../core/model/text-props";
import { isLineEl } from "../core/model/shapes";
import { formatShortcut, noBreakChar, pastedText } from "../core/model/text-input";
import type { Snapshot } from "../core/model/history";
import type { Paragraph, PageElement, Run } from "../core/model/types";
import { cloneJson } from "../core/model/util";
import { editNode, parasFromDom, readTextSel, styleEmptyParas } from "../core/render/text-dom";
import { commitCellEdit } from "./cell-edit";
import type { EditorInstance } from "./instance";
import { markOverflow } from "./overflow";

export interface TextEdit {
	id: string;
	/** Last known text selection: kept on selectionchange, set when the caret is placed. */
	sel: TextSel | null;
	/** The contenteditable text block, replaced on every draw. */
	root: HTMLElement | null;
	/** The element's paragraphs when the current text block was drawn: span keys point into it. */
	src: Paragraph[];
	/** The undo step has been recorded (on the first change, so opening alone leaves none). */
	pushed: boolean;
	snap: Snapshot;
	composing: boolean;
	/** Time of the last compositionend (Date.now()), 0 when none. */
	compEnd: number;
	/** The last format shortcut taken, so the same key event is applied once even when it reaches
	 *  both the text block and the shell's handler. */
	formatKeyEvent: Event | null;
}

/** After a commit with Enter, some engines send compositionend before the keydown, which then no
 *  longer says isComposing; an Enter this soon after compositionend only confirms the choice. A
 *  person cannot type a character and press Enter within it. */
const COMPOSE_ENTER_MS = 60;

/** A box or shape that can hold text, with the box-level text settings the property panel changes. */
export type Editable = PageElement & { paras?: Paragraph[] | null; valign?: string; inset?: number; nowrap?: true; vert?: string; lineSpacing?: number };

export function canEditText(el: PageElement): boolean {
	return el.type === "text" || (el.type === "shape" && !isLineEl(el));
}

function editEl(ed: EditorInstance): Editable | null {
	const id = ed.textEdit?.id;
	const el = id === undefined ? undefined : ed.elements().find((e) => e.id === id);
	return el ?? null;
}

/** Starts editing `el`. A shape without text first gets one empty paragraph (white 14 pt, centred,
 *  middle), before the undo snapshot, as the reference does. */
export function startTextEdit(ed: EditorInstance, el: PageElement): void {
	const e = el as Editable;
	if (e.type === "shape" && !e.paras) {
		e.paras = mkParas("", { sizePt: 14, color: "FFFFFF", align: "center" });
		e.valign = "middle";
	}
	ed.editing = el.id;
	ed.textEdit = { id: el.id, sel: null, root: null, src: [], pushed: false, snap: ed.snapshot(), composing: false, compEnd: 0, formatKeyEvent: null };
	void ed.render();
}

/** Takes over the freshly drawn text block of the element being edited (called by every draw). */
export function openTextEdit(ed: EditorInstance): void {
	const te = ed.textEdit;
	const el = editEl(ed);
	const root = el ? ed.boxOf(el.id)?.querySelector<HTMLElement>(".txt") : null;
	if (!te || !el || !root) {
		ed.textEdit = null;
		ed.editing = null;
		return;
	}
	te.src = cloneJson(el.paras ?? []);
	te.root = root;
	/* K43: the caret may land in an empty paragraph (after Enter, or a box without text). */
	styleEmptyParas(root, te.src);
	root.contentEditable = "true";
	root.spellcheck = false;
	for (const mk of Array.from(root.querySelectorAll<HTMLElement>("[data-mk]"))) mk.contentEditable = "false";
	root.focus({ preventScroll: true });
	if (te.sel) setTextSel(ed, te.sel);
	else {
		ed.doc.getSelection()?.selectAllChildren(root);
		te.sel = readSel(ed);
	}
}

function readSel(ed: EditorInstance): TextSel | null {
	const root = ed.textEdit?.root;
	const s = ed.doc.getSelection();
	if (!root || !s || !s.rangeCount) return null;
	return readTextSel(root, s.getRangeAt(0));
}

function setTextSel(ed: EditorInstance, sel: TextSel): void {
	const te = ed.textEdit;
	if (!te?.root) return;
	const a = editNode(te.root, sel.p0, sel.o0);
	const b = editNode(te.root, sel.p1, sel.o1);
	const s = ed.doc.getSelection();
	if (!a || !b || !s) return;
	const r = ed.doc.createRange();
	try {
		r.setStart(a.node, a.offset);
		r.setEnd(b.node, b.offset);
	} catch {
		return;
	}
	s.removeAllRanges();
	s.addRange(r);
	te.sel = sel; // selectionchange arrives later; the selection is known now
}

/** The shell forwards the document's selectionchange. */
export function textSelectionChanged(ed: EditorInstance): void {
	if (!ed.textEdit?.root) return;
	const s = readSel(ed);
	if (s) ed.textEdit.sel = s;
}

function dirty(ed: EditorInstance): void {
	const te = ed.textEdit;
	if (te && !te.pushed) {
		te.pushed = true;
		ed.commitUndo(te.snap);
	}
}

/** Reads the text block back into the element's paragraphs (a no-op when nothing is edited). */
export function sync(ed: EditorInstance): void {
	const te = ed.textEdit;
	const el = editEl(ed);
	if (!te?.root || !el) return;
	el.paras = parasFromDom(te.root, te.src);
	/* K43: a paragraph the browser has just emptied is typed into without a span around the text. */
	styleEmptyParas(te.root, te.src);
}

/** Ends editing and keeps the text. `redraw` false when the caller draws anyway. */
export function commitTextEdit(ed: EditorInstance, redraw = true): void {
	/* A table cell edited in place ends the same way (every caller that ends text editing means it). */
	if (ed.cellEdit) commitCellEdit(ed, redraw);
	const te = ed.textEdit;
	if (!te) return;
	sync(ed);
	const el = editEl(ed);
	if (el?.paras) mathFold(el.paras, mdOptsOf(ed.deck));
	ed.textEdit = null;
	ed.editing = null;
	const root = te.root;
	if (root) {
		/* Leave the block now, not at the redraw: a key that ended editing goes on to the shell's
		   handler, which must no longer see an editable element in focus. */
		const a = ed.doc.activeElement;
		const held = !!a && root.contains(a);
		/* Chrome moves the focus to the body by itself the moment the block stops being editable, so
		   whether the block held it is read before that. */
		root.removeAttribute("contenteditable");
		if (held) {
			root.blur();
			ed.focusEditor(); // not the body: a paste right after Escape must still reach the editor
		}
	}
	if (redraw) void ed.render();
}

/** Applies an edit to the paragraphs in the model at the current selection and draws again with the
 *  caret where the edit leaves it. */
function modelEdit(ed: EditorInstance, fn: (paras: Paragraph[], sel: TextSel) => TextPos): void {
	const te = ed.textEdit;
	const sel = readSel(ed);
	if (!te || !sel) return;
	dirty(ed);
	sync(ed);
	const el = editEl(ed);
	if (!el?.paras) return;
	const at = fn(el.paras, sel);
	te.sel = { p0: at.p, o0: at.o, p1: at.p, o1: at.o };
	void ed.render();
}

const collapsed = (s: TextSel): boolean => s.p0 === s.p1 && s.o0 === s.o1;
const clear = (paras: Paragraph[], s: TextSel): TextPos => (collapsed(s) ? { p: s.p0, o: s.o0 } : deleteRange(paras, s));

function insert(ed: EditorInstance, text: string): void {
	modelEdit(ed, (ps, s) => insertText(ps, clear(ps, s), text));
}

/** A format change for a run (and its paragraph). */
export type FormatFn = (run: Run, para: Paragraph) => void;

/** The element the property panel and the format shortcuts act on: the one being edited, else the
 *  single selected box or shape that can hold text. */
export function formatTarget(ed: EditorInstance): Editable | null {
	if (ed.textEdit) return editEl(ed);
	const [only, ...rest] = ed.selected();
	return only && !rest.length && canEditText(only) ? only : null;
}

/** The selection a format applies to: the live one in the text, else the last known one (focus may
 *  be in the property panel, where the text selection is not the document's). */
function formatSel(ed: EditorInstance): TextSel | null {
	return readSel(ed) ?? ed.textEdit?.sel ?? null;
}

/** What the panel shows: the style at the selection while editing, else of the box's first run. */
export function panelState(ed: EditorInstance): PanelRun | null {
	const el = formatTarget(ed);
	return el ? panelRun(el.paras ?? [], ed.textEdit ? formatSel(ed) : null) : null;
}

/** Changes the style of the selected characters while editing (the whole box when nothing is
 *  selected but a caret, or when the text is not being edited). It is one undo step: the state from
 *  before is recorded first, with what was typed so far read back. The draw that follows hands the
 *  text block back to openTextEdit(), which puts the selection back. */
export function applyFormat(ed: EditorInstance, fn: FormatFn): void {
	const el = formatTarget(ed);
	const te = ed.textEdit;
	if (!el?.paras?.length) return;
	if (!te) {
		ed.commitUndo();
		setAllRuns(el.paras, fn);
		void ed.render();
		return;
	}
	const sel = formatSel(ed);
	sync(ed);
	ed.commitUndo(te.pushed ? undefined : te.snap);
	te.pushed = true;
	const paras = el.paras;
	if (sel && !collapsed(sel)) applyRange(paras, sel, fn);
	else setAllRuns(paras, fn);
	void ed.render();
}

/** Changes the text box itself (vertical alignment, inset, no-wrap, direction, line spacing) as one
 *  undo step. While the text is edited, what was typed so far is read back first and the step starts
 *  from before the editing, as applyFormat does. */
export function applyBox(ed: EditorInstance, fn: (el: Editable) => void, readBack = true): void {
	const el = formatTarget(ed);
	const te = ed.textEdit;
	if (!el) return;
	if (te) {
		/* readBack false: the change is not about the text, so the paragraphs are left as they are
		   (reading them back would write the defaults into every run). */
		if (readBack) sync(ed);
		ed.commitUndo(te.pushed ? undefined : te.snap);
		te.pushed = true;
	} else ed.commitUndo();
	fn(el);
	void ed.render();
}

/** Turns a flag on when the text at the selection does not have it, off when it does. */
export function toggleFormat(ed: EditorInstance, kind: ToggleKind): void {
	const now = panelState(ed);
	if (now) applyFormat(ed, toggleRun(kind, !now[kind]));
}

/** Cmd/Ctrl+B and +I while the text is edited. Both the text block's own keydown and the shell's
 *  handler (which may see the key first or alone) call this: the key is applied once, whichever
 *  comes first. Returns whether the key was taken. */
export function formatKey(ed: EditorInstance, e: KeyboardEvent): boolean {
	const kind = formatShortcut(e);
	const te = ed.textEdit;
	if (!kind || !te || e.isComposing || e.key === "Process") return false;
	if (te.formatKeyEvent !== e) {
		te.formatKeyEvent = e;
		e.preventDefault();
		toggleFormat(ed, kind);
	}
	return true;
}

function onKey(ed: EditorInstance, te: TextEdit, e: KeyboardEvent): void {
	/* An input method's keys ("Process" is Chrome's key for them) belong to it, Escape included. */
	if (e.isComposing || e.key === "Process") return;
	if (formatKey(ed, e)) return;
	const nb = noBreakChar(e);
	if (nb) {
		e.preventDefault();
		insert(ed, nb);
		return;
	}
	if (e.key === "Enter" && te.compEnd && Date.now() - te.compEnd < COMPOSE_ENTER_MS) {
		te.compEnd = 0;
		return;
	}
	if (e.key === "Escape") {
		e.preventDefault();
		commitTextEdit(ed);
		return;
	}
	if (e.key !== "Enter") return;
	/* Paragraphs are split here, not by the browser, which would choose between <div> and <br>. */
	e.preventDefault();
	modelEdit(ed, (ps, s) => splitParagraph(ps, clear(ps, s)));
}

function onFocusOut(ed: EditorInstance, root: HTMLElement): void {
	ed.win.setTimeout(() => {
		const cur = ed.textEdit;
		if (!cur || cur.root !== root) return; // a redraw replaced this block
		const a = ed.doc.activeElement;
		/* Focus in the property panel keeps editing: its buttons act on the text selection. */
		if (a && (root.contains(a) || ed.layout.props.contains(a))) return;
		commitTextEdit(ed);
	}, 0);
}

export function attachTextEdit(ed: EditorInstance): void {
	const slide = ed.layout.slide;
	/** The edit state when `e` comes from the text block being edited. */
	const mine = (e: Event): TextEdit | null => {
		const te = ed.textEdit;
		return te?.root && e.target instanceof ed.win.Node && te.root.contains(e.target) ? te : null;
	};
	ed.listen(slide, "keydown", (e) => {
		const te = mine(e);
		if (te) onKey(ed, te, e);
	});
	ed.listen(slide, "input", (e) => {
		const te = mine(e);
		/* Composing text is temporary; compositionend writes the result back once. */
		if (!te || te.composing) return;
		dirty(ed);
		sync(ed);
		markOverflow(ed);
	});
	ed.listen(slide, "paste", (e) => {
		if (!mine(e)) return;
		e.preventDefault();
		const t = pastedText(e.clipboardData);
		if (t) insert(ed, t);
	});
	/* A drop is handled like a paste: only its plain text goes in, never the HTML (K13). dragover must be
	   cancelled or the browser never fires drop. */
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
		const te = mine(e);
		if (!te) return;
		te.composing = true;
		te.compEnd = 0;
	});
	ed.listen(slide, "compositionend", (e) => {
		const te = mine(e);
		if (!te) return;
		te.composing = false;
		te.compEnd = Date.now();
		dirty(ed);
		sync(ed);
		markOverflow(ed);
	});
	ed.listen(slide, "focusout", (e) => {
		const te = mine(e);
		if (te?.root) onFocusOut(ed, te.root);
	});
}
