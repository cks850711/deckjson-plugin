/* Run-level editing of paragraphs: cutting runs, merging neighbours with the same style, and the
 * edits the in-place text editor makes on the model (Enter, deleting a range, inserting pasted or
 * typed-by-shortcut text). Typing itself is left to the browser and read back from the DOM
 * (render/text-dom.ts); these functions mirror what that read-back gives for the same edit, so an
 * edit gives the same paragraphs whichever way it was made. Paragraphs are changed in place. */
import { DEFAULT_SIZE_PT, DEFAULT_TEXT_COLOR, PARA_OPT_KEYS, RUN_OPT_KEYS, mathPara, mathTex, mdMath, runStyle } from "./text";
import type { Bullet, Glow, MarkdownOptions, Paragraph, Run, TextOutline } from "./types";
import { cloneJson } from "./util";

/** A caret: character `o` of paragraph `p` (bullets are not characters). */
export interface TextPos {
	p: number;
	o: number;
}

/** A text selection from (p0, o0) to (p1, o1), start first. */
export interface TextSel {
	p0: number;
	o0: number;
	p1: number;
	o1: number;
}

const runText = (r: Run): string => String(r.text || "");
const paraLength = (p: Paragraph): number => p.runs.reduce((n, r) => n + runText(r).length, 0);
const sameStyle = (a: Run, b: Run): boolean => JSON.stringify(runStyle(a)) === JSON.stringify(runStyle(b));

/** Joins neighbouring runs with the same style and drops empty ones. A paragraph left without text
 *  keeps one empty run, so that new text typed into it has a style to take. */
export function mergeRuns(p: Paragraph): void {
	const out: Run[] = [];
	for (const r of p.runs) {
		if (!runText(r).length) continue;
		const last = out[out.length - 1];
		if (last && sameStyle(last, r)) last.text += runText(r);
		else out.push({ ...r, text: runText(r) });
	}
	/* runStyle() fills in color and size, which drawing and export expect on every run. */
	if (!out.length) out.push({ ...runStyle(p.runs[0] ?? {}), text: "" });
	p.runs = out;
}

/** Cuts the runs at character `pos` and returns the index of the run that starts there. A position
 *  on a run boundary cuts nothing. */
export function runsSplitAt(runs: Run[], pos: number): number {
	let acc = 0;
	for (let i = 0; i < runs.length; i++) {
		const r = runs[i] as Run;
		const t = runText(r);
		if (pos <= acc) return i;
		if (pos < acc + t.length) {
			const off = pos - acc;
			runs.splice(i, 1, { ...r, text: t.slice(0, off) }, { ...r, text: t.slice(off) });
			return i + 1;
		}
		acc += t.length;
	}
	return runs.length;
}

export function splitAt(p: Paragraph, pos: number): number {
	return runsSplitAt(p.runs, pos);
}

/** Applies `fn` to every run inside the selection, cutting runs at the two ends so only the selected
 *  characters change, then merges neighbours that now share a style. An empty paragraph in the range
 *  has its empty run passed, so paragraph options set through `fn` take effect there too. */
export function applyRange(paras: Paragraph[], sel: TextSel, fn: (run: Run, para: Paragraph) => void): void {
	for (let pi = sel.p0; pi <= sel.p1; pi++) {
		const p = paras[pi];
		if (!p) continue;
		const a = pi === sel.p0 ? sel.o0 : 0;
		const b = pi === sel.p1 ? sel.o1 : paraLength(p);
		if (b <= a) {
			const first = p.runs[0];
			if (first) fn(first, p);
			continue;
		}
		const i0 = splitAt(p, a);
		const i1 = splitAt(p, b);
		for (let i = i0; i < i1; i++) fn(p.runs[i] as Run, p);
		mergeRuns(p);
	}
}

/** Applies `fn` to every run of every paragraph (a format applied with no text selected). */
export function setAllRuns(paras: Paragraph[], fn: (run: Run, para: Paragraph) => void): void {
	for (const p of paras) for (const r of p.runs) fn(r, p);
}

/** A run change that sets the optional style `key`, or removes it when `value` is undefined (the
 *  deck keeps no empty keys). */
export function runOpt(key: (typeof RUN_OPT_KEYS)[number], value: unknown): (run: Run) => void {
	return (r) => {
		/* An object value (outline, glow) is copied per run, so runs never share one. */
		if (value === undefined) delete r[key];
		else Object.assign(r, { [key]: typeof value === "object" && value !== null ? cloneJson(value) : value });
	};
}

/** What the property panel shows for the text: bold, italic, underline, colour, size and alignment,
 *  and (only when set) the other run and paragraph options. */
export interface PanelRun {
	bold: boolean;
	italic: boolean;
	underline: boolean;
	color: string;
	sizePt: number;
	align: string;
	strike?: true;
	sup?: true;
	sub?: true;
	highlight?: string;
	charSpacing?: number;
	fontFace?: string;
	outline?: TextOutline;
	glow?: Glow;
	bullet?: Bullet;
	spaceBefore?: number;
	spaceAfter?: number;
}

/** The optional run styles the panel shows (the link is not one of them). */
const PANEL_RUN_KEYS = ["strike", "highlight", "charSpacing", "fontFace", "glow", "outline", "sup", "sub"] as const;

/** The run the panel reflects. With a selection (while editing) it is the run where the selection
 *  starts; a caret shows the character left of it (as Word does), so a caret at the end of a
 *  paragraph shows the last run. Without a selection it is the first run of the first paragraph. */
export function panelRun(paras: readonly Paragraph[], sel: TextSel | null): PanelRun {
	const p = sel ? paras[sel.p0] : paras[0];
	let r: Run | undefined = p?.runs[0];
	if (sel && p && p.runs.length) {
		const probe = sel.p0 === sel.p1 && sel.o0 === sel.o1 ? Math.max(0, sel.o0 - 1) : sel.o0;
		let acc = 0;
		r = p.runs[p.runs.length - 1];
		for (const q of p.runs) {
			const len = runText(q).length;
			if (probe < acc + len) {
				r = q;
				break;
			}
			acc += len;
		}
	}
	const out: PanelRun = {
		bold: !!r?.bold,
		italic: !!r?.italic,
		underline: !!r?.underline,
		color: r?.color || DEFAULT_TEXT_COLOR,
		sizePt: r?.sizePt || DEFAULT_SIZE_PT,
		align: p?.align || "left",
	};
	for (const k of PANEL_RUN_KEYS) if (r?.[k] !== null && r?.[k] !== undefined) Object.assign(out, { [k]: r[k] });
	for (const k of PARA_OPT_KEYS) if (p?.[k] !== null && p?.[k] !== undefined) Object.assign(out, { [k]: p[k] });
	return out;
}

/** A new paragraph with `p`'s alignment and paragraph options. */
function paraLike(p: Paragraph, runs: Run[]): Paragraph {
	const np: Paragraph = { align: p.align || "left", runs };
	for (const k of PARA_OPT_KEYS) if (p[k] !== null && p[k] !== undefined) Object.assign(np, { [k]: cloneJson(p[k]) });
	return np;
}

/** Enter: splits the paragraph at the caret. Each half that ends up empty keeps an empty run with
 *  the style of the text next to the cut. Returns the caret: the start of the new paragraph. */
export function splitParagraph(paras: Paragraph[], at: TextPos): TextPos {
	const p = paras[at.p];
	if (!p) return at;
	const i = splitAt(p, at.o);
	const head = p.runs.slice(0, i);
	const tail = p.runs.slice(i);
	const np: Paragraph = { align: p.align, runs: tail.length ? tail : [{ ...runStyle(head[head.length - 1] ?? {}), text: "" }] };
	if (np.align === undefined) delete np.align;
	for (const k of PARA_OPT_KEYS) if (p[k] !== null && p[k] !== undefined) Object.assign(np, { [k]: cloneJson(p[k]) });
	p.runs = head.length ? head : [{ ...runStyle(tail[0] ?? {}), text: "" }];
	paras.splice(at.p + 1, 0, np);
	return { p: at.p + 1, o: 0 };
}

/** Removes the selected text. A range over several paragraphs joins the first and the last: the
 *  joined paragraph keeps the first one's options, the text after the range keeps its own styles.
 *  Returns the caret where the range started. */
export function deleteRange(paras: Paragraph[], sel: TextSel): TextPos {
	const a = paras[sel.p0];
	const b = paras[sel.p1];
	if (!a || !b) return { p: sel.p0, o: sel.o0 };
	/* The browser leaves an emptied paragraph with the style of its first run (see parasFromDom). */
	const shell = runStyle(a.runs[0] ?? {});
	if (a === b) {
		const i0 = splitAt(a, sel.o0);
		const i1 = splitAt(a, sel.o1);
		a.runs.splice(i0, Math.max(0, i1 - i0));
	} else {
		const i0 = splitAt(a, sel.o0);
		const i1 = splitAt(b, sel.o1);
		a.runs = a.runs.slice(0, i0).concat(b.runs.slice(i1));
		paras.splice(sel.p0 + 1, sel.p1 - sel.p0);
	}
	if (!a.runs.some((r) => runText(r).length)) a.runs = [{ ...shell, text: "" }];
	mergeRuns(a);
	return { p: sel.p0, o: sel.o0 };
}

/** Inserts `text` at the caret in the style of the run left of it (the first run at the start of a
 *  paragraph), as the browser does when the caret sits at the end of that run's text. Every "\n"
 *  starts a new paragraph with the caret paragraph's options. Returns the caret after the text. */
export function insertText(paras: Paragraph[], at: TextPos, text: string): TextPos {
	const p = paras[at.p];
	if (!p) return at;
	const lines = text.split("\n");
	const i = splitAt(p, at.o);
	const head = p.runs.slice(0, i);
	const tail = p.runs.slice(i);
	const style = runStyle(head[head.length - 1] ?? tail[0] ?? {});
	const run = (t: string): Run => ({ ...style, text: t });
	const first = lines[0] ?? "";
	if (lines.length === 1) {
		p.runs = [...head, run(first), ...tail];
		mergeRuns(p);
		return { p: at.p, o: at.o + first.length };
	}
	const lastLine = lines[lines.length - 1] ?? "";
	p.runs = [...head, run(first)];
	mergeRuns(p);
	const added = lines.slice(1, -1).map((t) => paraLike(p, [run(t)]));
	const last = paraLike(p, [run(lastLine), ...tail]);
	mergeRuns(last);
	for (const q of added) mergeRuns(q);
	paras.splice(at.p + 1, 0, ...added, last);
	return { p: at.p + lines.length - 1, o: lastLine.length };
}

/** After in-place editing (where an equation shows as `$$source$$`): a paragraph that is exactly
 *  `$$...$$` becomes an equation again; one whose dollars were removed stays plain text. */
export function mathFold(paras: Paragraph[], opts: MarkdownOptions): void {
	for (const p of paras) {
		if (p.math) continue;
		const tex = mdMath(mathTex(p), opts);
		if (tex !== null) mathPara(p as unknown as Record<string, unknown>, tex);
	}
}
