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
import { deleteRange, insertText, mathFold, splitParagraph, type TextPos, type TextSel } from "../core/model/runs";
import type { Carry } from "../core/model/carry";
import { isLineEl } from "../core/model/shapes";
import { droppedText, noBreakChar, pastedText } from "../core/model/text-input";
import type { Snapshot } from "../core/model/history";
import type { Paragraph, PageElement } from "../core/model/types";
import { cloneJson } from "../core/model/util";
import { caretPoint, dropPlaceholders, parasFromDom, readTextSel, settleParas, styleEmptyParas } from "../core/render/text-dom";
import { commitCellEdit } from "./cell-edit";
import { attachClickSelect } from "./click-select";
import { carryMoved, formatKey, settleCarry } from "./format";
import type { EditorInstance } from "./instance";
import { markOverflow } from "./overflow";
import { isNode } from "./realm";
import { deleteAtEdge } from "./text-join";
import { keepShown, newSteps, typedOn, type TextSteps } from "./text-undo";
import { keepsFocus, leaveTyped } from "./typed-field";

export interface TextEdit {
	id: string;
	/** Last known text selection: kept on selectionchange, set when the caret is placed. */
	sel: TextSel | null;
	/** The contenteditable text block, replaced on every draw. */
	root: HTMLElement | null;
	/** The element's paragraphs when the current text block was drawn: span keys point into it. */
	src: Paragraph[];
	/** The paragraphs the block shows, as JSON; when the element has others the block is out of date. */
	shows?: string;
	/** The last change deleted over several paragraphs: without text the block is one (parasFromDom). */
	oneLeft?: boolean;
	/** The undo step has been recorded (on the first change, so opening alone leaves none). */
	pushed: boolean;
	snap: Snapshot;
	composing: boolean;
	/** Time of the last compositionend (Date.now()), 0 when none. */
	compEnd: number;
	/** The block that has just lost the focus, until it is known whether that ends the edit (onFocusOut). */
	leaving?: HTMLElement | null;
	/** The last format shortcut taken, so the same key event is applied once even when it reaches
	 *  both the text block and the shell's handler. */
	formatKeyEvent: Event | null;
	/** Formats chosen with only a caret, waiting for what is typed there (K42, format.ts). */
	carry: Carry | null;
	/** The texts undo and redo go through once the block has been drawn again (text-undo.ts). */
	steps: TextSteps;
}

/** After a commit with Enter, some engines send compositionend before the keydown, which then no
 *  longer says isComposing; an Enter this soon after compositionend only confirms the choice. A
 *  person cannot type a character and press Enter within it. */
export const COMPOSE_ENTER_MS = 60;

/** A box or shape that can hold text, with the box-level text settings the property panel changes. */
export type Editable = PageElement & { paras?: Paragraph[] | null; valign?: string; inset?: number; nowrap?: true; vert?: string; lineSpacing?: number };

export function canEditText(el: PageElement): boolean {
	return el.type === "text" || (el.type === "shape" && !isLineEl(el));
}

export function editEl(ed: EditorInstance): Editable | null {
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
	ed.textEdit = { id: el.id, sel: null, root: null, src: [], pushed: false, snap: ed.snapshot(), composing: false, compEnd: 0, formatKeyEvent: null, carry: null, steps: newSteps() };
	void ed.render();
}

/** The block holds the text of `el` as it is now. */
function filled(te: TextEdit, el: Editable, root: HTMLElement): void {
	te.src = cloneJson(el.paras ?? []);
	delete te.oneLeft;
	te.shows = JSON.stringify(te.src);
	/* K43: the caret may land in an empty paragraph (after Enter, or a box without text). */
	styleEmptyParas(root, te.src);
	/* Bullets cannot be edited. The placeholder <br> of an empty paragraph stays an ordinary one: marked as not
	   editable, Chrome puts the caret behind it when the line below is removed, and what is typed there starts a
	   second line (Backspace there also left a stray <br> outside every paragraph, where Return did nothing). */
	for (const mk of Array.from(root.querySelectorAll<HTMLElement>("[data-mk]:not(br)"))) {
		mk.contentEditable = "false";
		bulletByStyle(mk);
	}
	keepShown(te, te.sel);
}

/** Leaves the drawing of a bullet to the style sheet (editor.css), as something in front of the paragraph and not in
 *  it (K77). As a piece of the text it had places for the caret before it and in it, where nothing could be typed or
 *  deleted: Home went there, and so did the left arrow. The span stays, hidden. */
function bulletByStyle(mk: HTMLElement): void {
	const div = mk.parentElement;
	if (!div) return;
	mk.style.removeProperty("display"); // it is drawn with one of its own, which would win over the style sheet
	div.dataset.bullet = mk.textContent;
	div.style.setProperty("--dje-bullet-size", mk.style.fontSize);
	div.style.setProperty("--dje-bullet-color", mk.style.color);
	div.style.setProperty("--dje-bullet-width", mk.style.minWidth);
}

/** Fills the block again from the element, when the element's text was changed by anything but the block: with what
 *  `draw` makes. The block itself stays, with its focus and the selection. */
export function refreshText(ed: EditorInstance, draw: () => HTMLElement | null): void {
	const te = ed.textEdit;
	const el = editEl(ed);
	if (!te?.root || !el || te.composing || te.shows === JSON.stringify(el.paras ?? [])) return;
	const inside = readSel(ed) !== null;
	const fresh = draw();
	if (!fresh) return;
	te.root.replaceChildren(...Array.from(fresh.childNodes));
	filled(te, el, te.root);
	if (inside && te.sel) setTextSel(ed, te.sel);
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
	te.root = root;
	filled(te, el, root);
	root.contentEditable = "true";
	root.spellcheck = false;
	/* A panel field saved without being left keeps the focus (typed-field.ts). */
	if (keepsFocus(ed)) return;
	root.focus({ preventScroll: true });
	if (te.sel) setTextSel(ed, te.sel);
	else {
		ed.viewDoc.getSelection()?.selectAllChildren(root);
		te.sel = readSel(ed);
	}
}

export function readSel(ed: EditorInstance): TextSel | null {
	const root = ed.textEdit?.root;
	const s = ed.viewDoc.getSelection();
	if (!root || !s || !s.rangeCount) return null;
	return readTextSel(root, s.getRangeAt(0));
}

export function setTextSel(ed: EditorInstance, sel: TextSel): void {
	const te = ed.textEdit;
	if (!te?.root) return;
	const a = caretPoint(te.root, sel.p0, sel.o0);
	const b = caretPoint(te.root, sel.p1, sel.o1);
	const s = ed.viewDoc.getSelection();
	if (!a || !b || !s) return;
	const r = ed.viewDoc.createRange();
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
	if (s) carryMoved(ed, s);
}

/** Records the undo step of the whole edit, at its first change. */
export function dirty(ed: EditorInstance): void {
	const te = ed.textEdit;
	if (te && !te.pushed) {
		te.pushed = true;
		ed.commitUndo(te.snap);
	}
}

/** Sees to it that all of the block is in paragraphs (settleParas), keeping the selection. Not under an input method:
 *  moving the text it is composing would end the composition. */
function settle(ed: EditorInstance, te: TextEdit, root: HTMLElement): void {
	if (te.composing) return;
	const s = ed.viewDoc.getSelection();
	const { anchorNode: a, anchorOffset: ao = 0, focusNode: f, focusOffset: fo = 0 } = s ?? {};
	if (!settleParas(root, te.src) || !s || !a || !f || !root.contains(a) || !root.contains(f)) return;
	if (a !== root && f !== root) {
		s.setBaseAndExtent(a, ao, f, fo);
		return;
	}
	/* On the block itself: it held nothing, or no more than the browser's own <br>. */
	const p = Math.min(ao, root.children.length - 1);
	setTextSel(ed, { p0: p, o0: 0, p1: p, o1: 0 });
}

/** The paragraphs that are in the block now. */
export const readBlock = (te: TextEdit): Paragraph[] => (te.root ? parasFromDom(te.root, te.src, te.oneLeft) : []);

/** Reads the text block back into the element's paragraphs (a no-op when nothing is edited). */
export function sync(ed: EditorInstance): void {
	const te = ed.textEdit;
	const el = editEl(ed);
	if (!te?.root || !el) return;
	settle(ed, te, te.root);
	el.paras = readBlock(te);
	te.shows = JSON.stringify(el.paras);
	dropPlaceholders(te.root);
	/* K43: a paragraph the browser has just emptied is typed into without a span around the text. */
	styleEmptyParas(te.root, te.src);
}

/** Ends editing and keeps the text. `redraw` false when the caller draws anyway. */
export function commitTextEdit(ed: EditorInstance, redraw = true): void {
	/* A format typed in the panel is for the text while it is edited. */
	leaveTyped(ed);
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
		const a = ed.viewDoc.activeElement;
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
export function modelEdit(ed: EditorInstance, fn: (paras: Paragraph[], sel: TextSel) => TextPos): void {
	const te = ed.textEdit;
	const sel = readSel(ed);
	if (!te || !sel) return;
	dirty(ed);
	sync(ed);
	keepShown(te, sel);
	const el = editEl(ed);
	if (!el?.paras) return;
	const at = fn(el.paras, sel);
	te.sel = { p0: at.p, o0: at.o, p1: at.p, o1: at.o };
	/* A break put in the place of a break: the text is the same, so the draw leaves the block and its selection. */
	if (te.shows === JSON.stringify(el.paras)) setTextSel(ed, te.sel);
	void ed.render();
}

export const collapsed = (s: TextSel): boolean => s.p0 === s.p1 && s.o0 === s.o1;
const clear = (paras: Paragraph[], s: TextSel): TextPos => (collapsed(s) ? { p: s.p0, o: s.o0 } : deleteRange(paras, s));

function insert(ed: EditorInstance, text: string): void {
	modelEdit(ed, (ps, s) => insertText(ps, clear(ps, s), text));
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

function onFocusOut(ed: EditorInstance, root: HTMLElement, to: EventTarget | null): void {
	if (ed.textEdit) ed.textEdit.leaving = isNode(to) && ed.layout.props.contains(to) ? null : root;
	ed.win.setTimeout(() => {
		const cur = ed.textEdit;
		if (!cur || cur.root !== root) return; // a redraw replaced this block
		cur.leaving = null;
		const a = ed.viewDoc.activeElement;
		/* Focus in the property panel keeps editing: its buttons act on the text selection. */
		if (a && (root.contains(a) || ed.layout.props.contains(a))) return;
		commitTextEdit(ed);
	}, 0);
}

/** The browser has changed the text of the block. */
function changed(ed: EditorInstance, te: TextEdit, inputType: string): void {
	dirty(ed);
	sync(ed);
	typedOn(te, inputType);
	settleCarry(ed);
	markOverflow(ed);
}

export function attachTextEdit(ed: EditorInstance): void {
	const slide = ed.layout.slide;
	attachClickSelect(ed);
	/** The edit state when `e` comes from the text block being edited. */
	const mine = (e: Event): TextEdit | null => {
		const te = ed.textEdit;
		return te?.root && isNode(e.target) && te.root.contains(e.target) ? te : null;
	};
	ed.listen(slide, "keydown", (e) => {
		const te = mine(e);
		if (te) onKey(ed, te, e);
	});
	ed.listen(slide, "input", (e) => {
		const te = mine(e);
		/* Composing text is temporary; compositionend writes the result back once. */
		if (te && !te.composing) changed(ed, te, "inputType" in e ? String(e.inputType) : "");
	});
	ed.listen(slide, "beforeinput", (e) => {
		const te = mine(e);
		if (!te) return;
		const s = readSel(ed);
		if (s && (s.p0 !== s.p1 || !te.composing)) te.oneLeft = s.p0 !== s.p1;
		deleteAtEdge(ed, te, e);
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
		const t = droppedText(e.dataTransfer);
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
		changed(ed, te, "");
	});
	ed.listen(slide, "focusout", (e) => {
		const te = mine(e);
		if (te?.root) onFocusOut(ed, te.root, e.relatedTarget);
	});
}

export { applyBox, applyCharFormat, applyFormat, formatKey, formatTarget, panelState, toggleFormat, type FormatFn } from "./format";
