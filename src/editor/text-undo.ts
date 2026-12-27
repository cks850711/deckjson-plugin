/* Undo and redo while the text of a box or shape is edited (K77). What is typed is undone by the browser, but it
 * forgets its steps whenever the block is drawn again, as after a Return, a paste, a join or a format. So the
 * texts at those moments are kept here, and the undo keys go from one to the other: first the browser takes back
 * what was typed since the last draw, then the kept texts follow, back to the one the editing began with. While
 * nothing but typing has happened the keys are the browser's alone. */
import type { TextSel } from "../core/model/runs";
import type { Paragraph } from "../core/model/types";
import { parasFromDom } from "../core/render/text-dom";
import type { EditorInstance } from "./instance";
import { browserStep } from "./native-undo";
import { dirty, editEl, readSel, type TextEdit } from "./text-edit";

interface TextState {
	/** The paragraphs as read from the block, as JSON. */
	json: string;
	/** Where the caret goes when the text comes back; null at the start of the text. */
	sel: TextSel | null;
}

export interface TextSteps {
	list: TextState[];
	/** The state the block was last drawn with; the ones behind it are for redo. */
	at: number;
	/** The text when a format was chosen for what is typed next (K42). */
	unformatted?: TextState | null;
}

export const newSteps = (): TextSteps => ({ list: [], at: -1 });

const MOST = 200;

/** Keeps a text, unless it is the one kept last. */
function keep(steps: TextSteps, { json, sel }: TextState): void {
	const cur = steps.list[steps.at];
	if (cur?.json === json) {
		if (sel) cur.sel = sel;
		return;
	}
	steps.list.length = steps.at + 1;
	steps.list.push({ json, sel });
	if (steps.list.length > MOST) steps.list.shift();
	steps.at = steps.list.length - 1;
}

const empty = (paras: Paragraph[]): boolean => paras.every((p) => p.runs.every((r) => !r.text));

function onScreen(te: TextEdit): string {
	const paras = te.root ? parasFromDom(te.root, te.src) : [];
	/* A block without any text reads as one paragraph; a Return in an empty box has made two. */
	if (te.shows && empty(paras) && empty(JSON.parse(te.shows) as Paragraph[])) return te.shows;
	return JSON.stringify(paras);
}

/** Keeps the text that is in the block now: after a draw, and before a change that ends in one. */
export const keepShown = (te: TextEdit, sel: TextSel | null): void => keep(te.steps, { json: onScreen(te), sel });

/** A format is waiting for what is typed next. Until then the browser still has its steps, so the text is not kept
 *  yet, only remembered. */
export function beforeFormat(te: TextEdit, sel: TextSel | null): void {
	te.steps.unformatted = { json: onScreen(te), sel };
}

/** It has been typed, and is about to be drawn in the format. */
export function formatUsed(te: TextEdit): void {
	if (te.steps.unformatted) keep(te.steps, te.steps.unformatted);
	te.steps.unformatted = null;
}

/** The user has typed: what was undone before cannot be redone any more. */
export function typedOn(te: TextEdit, inputType: string): void {
	if (!inputType.startsWith("history")) te.steps.list.length = te.steps.at + 1;
}

/** Whether a kept text is there to redo. */
export function textRedoReady(ed: EditorInstance): boolean {
	const te = ed.textEdit;
	const later = te ? te.steps.list.slice(te.steps.at + 1) : [];
	if (!te || !later.length) return false;
	const now = onScreen(te);
	return later.some((s) => s.json !== now);
}

/** One press of the undo or redo keys in the text being edited. False when they are the browser's. */
export function textStep(ed: EditorInstance, redo: boolean): boolean {
	const te = ed.textEdit;
	const el = editEl(ed);
	const a = ed.viewDoc.activeElement;
	if (!te?.root || !el || te.composing || (a !== ed.root && !te.root.contains(a))) return false; // a field of the panel undoes its own text
	const { steps } = te;
	if (steps.list.length < 2) return false;
	const now = onScreen(te);
	const typed = now !== steps.list[steps.at]?.json;
	/* The browser's redo goes with its steps: the whole of what was typed is kept, once. */
	if (typed && !redo && steps.at === steps.list.length - 1) steps.list.push({ json: now, sel: readSel(ed) });
	if (typed || redo) {
		browserStep(ed, redo);
		if (onScreen(te) !== now) return true;
	}
	let to = steps.at + (redo ? 1 : typed ? 0 : -1);
	while (redo && steps.list[to]?.json === now) to++;
	const state = steps.list[to];
	if (!state) return false;
	dirty(ed);
	steps.at = to;
	el.paras = JSON.parse(state.json) as Paragraph[];
	te.carry = null;
	te.sel = state.sel ?? { p0: 0, o0: 0, p1: 0, o1: 0 };
	void ed.render();
	return true;
}
