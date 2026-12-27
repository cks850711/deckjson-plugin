/* Formats for the text of a box or shape: what the property panel and the Cmd/Ctrl+B, +I shortcuts
 * change (K14, K15, K42). With text selected while editing, only the selected characters change;
 * with the box selected and no editing, the whole box. With only a caret while editing, a character
 * format changes nothing in the deck and waits for what is typed there (core model/carry.ts), as in
 * PowerPoint. */
import { applyCarry, carryPanel, paraText, startCarry, type CharFormat } from "../core/model/carry";
import { applyRange, panelRun, setAllRuns, type PanelRun, type TextSel } from "../core/model/runs";
import { formatShortcut } from "../core/model/text-input";
import { toggleRun, type ToggleKind } from "../core/model/text-props";
import { parasFromDom } from "../core/render/text-dom";
import type { EditorInstance } from "./instance";
import { syncProps } from "./props";
import { canEditText, collapsed, editEl, readSel, setTextSel, sync, type Editable } from "./text-edit";
import { beforeFormat, formatUsed, keepShown } from "./text-undo";
import { holding } from "./typed-field";

/** A format change for a run (and its paragraph). */
export type FormatFn = CharFormat;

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

/** What the panel shows: the style at the selection while editing, else of the box's first run.
 *  Formats waiting at the caret (K42) show as the style the next typed text will have. */
export function panelState(ed: EditorInstance): PanelRun | null {
	const el = formatTarget(ed);
	if (!el) return null;
	const sel = ed.textEdit ? formatSel(ed) : null;
	const c = ed.textEdit?.carry;
	if (c && sel && collapsed(sel) && sel.p0 === c.p && sel.o0 === c.o) return carryPanel(el.paras ?? [], c);
	return panelRun(el.paras ?? [], sel);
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
	te.sel = sel; // selectionchange may still be on its way, and the block is filled again below
	sync(ed);
	keepShown(te, sel);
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

/** A character format (bold, size, colour...): applyFormat(), except that while editing with only a
 *  caret it waits for the text typed there (K42). Nothing is written, no undo step is made, and the
 *  focus goes back to the text so that the next key is typed into it. */
export function applyCharFormat(ed: EditorInstance, fn: FormatFn): void {
	const te = ed.textEdit;
	const el = formatTarget(ed);
	const sel = formatSel(ed);
	if (!te?.root || !el?.paras?.length || !sel || !collapsed(sel)) {
		applyFormat(ed, fn);
		return;
	}
	beforeFormat(te, sel);
	te.carry = startCarry(el.paras, { p: sel.p0, o: sel.o0 }, fn, te.carry);
	/* A size saved from a panel field that was not left keeps the focus there (typed-field.ts). */
	if (!holding(ed, ed.root)) {
		te.root.focus({ preventScroll: true });
		setTextSel(ed, sel);
	}
	syncProps(ed);
}

/** Text has just been typed (read back into the paragraphs): gives the text typed at the caret the
 *  formats that waited for it. The formats are used once; typing on continues in the styled run. */
export function settleCarry(ed: EditorInstance): void {
	const te = ed.textEdit;
	const el = editEl(ed);
	const c = te?.carry;
	if (!te || !c || !el?.paras) return;
	te.carry = null;
	const s = readSel(ed);
	const at = applyCarry(el.paras, c, s && collapsed(s) ? { p: s.p0, o: s.o0 } : null);
	if (!at) return;
	formatUsed(te);
	te.sel = { p0: at.p, o0: at.o, p1: at.p, o1: at.o };
	void ed.render();
}

/** The selection changed: formats waiting at a caret are dropped once the caret is somewhere else
 *  (the next text then takes the style at the new place). The caret that has moved on because text
 *  was typed is not "somewhere else": that text settles the formats (settleCarry). */
export function carryMoved(ed: EditorInstance, s: TextSel): void {
	const te = ed.textEdit;
	const c = te?.carry;
	if (!te?.root || !c) return;
	if (collapsed(s) && s.p0 === c.p && s.o0 === c.o) return;
	if (paraText(parasFromDom(te.root, te.src), c.p).length !== c.text.length) return;
	te.carry = null;
}

/** Turns a flag on when the text at the selection does not have it, off when it does. */
export function toggleFormat(ed: EditorInstance, kind: ToggleKind): void {
	const now = panelState(ed);
	if (now) applyCharFormat(ed, toggleRun(kind, !now[kind]));
}

/** Cmd/Ctrl+B and +I. While the text is edited, both the text block's own keydown and the shell's
 *  handler (which may see the key first or alone) call this: the key is applied once, whichever
 *  comes first. Not editing, only the shell's handler sees the key, and only `free` (no field has
 *  the focus) lets it format the one selected box that holds text (K42). Returns whether the key
 *  was taken. */
export function formatKey(ed: EditorInstance, e: KeyboardEvent, free = false): boolean {
	const kind = formatShortcut(e);
	const te = ed.textEdit;
	if (!kind || e.isComposing || e.key === "Process") return false;
	if (te) {
		if (te.formatKeyEvent === e) return true;
		te.formatKeyEvent = e;
	} else if (!free || !formatTarget(ed)?.paras?.length) return false;
	e.preventDefault();
	toggleFormat(ed, kind);
	return true;
}
