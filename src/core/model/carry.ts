/* A character format chosen with only a caret in the text (K42): nothing in the deck changes then,
 * and the text typed next takes the style, as in PowerPoint. The editor keeps the choice (a Carry)
 * while the caret stays put; when text has been typed at the caret, applyCarry() gives exactly that
 * text the chosen style. No empty run is ever written, so a format that is chosen and never used
 * leaves the deck as it was. */
import { applyRange, insertText, panelRun, type PanelRun, type TextPos } from "./runs";
import type { Paragraph, Run } from "./types";
import { cloneJson } from "./util";

/** A change to a run (and its paragraph), as the property panel makes. */
export type CharFormat = (run: Run, para: Paragraph) => void;

/** The formats waiting for the text typed at caret (`p`, `o`). `text` is the paragraph's text and
 *  `paras` the number of paragraphs when they were chosen: what is typed is found by comparing. */
export interface Carry {
	p: number;
	o: number;
	paras: number;
	text: string;
	fns: CharFormat[];
}

const textOf = (p: Paragraph | undefined): string => (p?.runs ?? []).map((r) => String(r.text || "")).join("");

/** The text length of paragraph `p`. */
export const paraText = (paras: readonly Paragraph[], p: number): string => textOf(paras[p]);

/** Adds `fn` to the formats waiting at `at`; formats waiting at another place are dropped. */
export function startCarry(paras: readonly Paragraph[], at: TextPos, fn: CharFormat, prev: Carry | null): Carry {
	if (prev && prev.p === at.p && prev.o === at.o) return { ...prev, fns: [...prev.fns, fn] };
	return { p: at.p, o: at.o, paras: paras.length, text: textOf(paras[at.p]), fns: [fn] };
}

/** What the text typed at the caret will look like (what the panel shows while the formats wait):
 *  a character put in and styled on a copy of the paragraphs, read where the caret then is. */
export function carryPanel(paras: readonly Paragraph[], c: Carry): PanelRun {
	const copy = cloneJson(paras) as Paragraph[];
	insertText(copy, { p: c.p, o: c.o }, "x");
	for (const fn of c.fns) applyRange(copy, { p0: c.p, o0: c.o, p1: c.p, o1: c.o + 1 }, fn);
	const at = c.o + 1;
	return panelRun(copy, { p0: c.p, o0: at, p1: c.p, o1: at });
}

/** After text was typed (the paragraphs are read back from the editing block, the caret is `caret`):
 *  when exactly what was inserted at the waiting caret is new, styles it and returns the caret after
 *  it; null when the text did not change that way (the formats are then not used). */
export function applyCarry(paras: Paragraph[], c: Carry, caret: TextPos | null): TextPos | null {
	if (!caret || paras.length !== c.paras || caret.p !== c.p) return null;
	const now = textOf(paras[c.p]);
	const n = now.length - c.text.length;
	if (n <= 0 || caret.o !== c.o + n) return null;
	if (now.slice(0, c.o) !== c.text.slice(0, c.o) || now.slice(c.o + n) !== c.text.slice(c.o)) return null;
	for (const fn of c.fns) applyRange(paras, { p0: c.p, o0: c.o, p1: c.p, o1: c.o + n }, fn);
	return caret;
}
