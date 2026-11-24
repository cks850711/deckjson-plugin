/* Runs and paragraphs: style resolution, plain text, numbering and equation paragraphs. Optional
 * run and paragraph styles are written only when they have a value, so existing decks do not grow. */
import type { MarkdownOptions, Paragraph, Run, RunStyle } from "./types";
import { cloneJson, hex6, isObj, str, type Rec } from "./util";

export const RUN_OPT_KEYS = ["underline", "strike", "highlight", "charSpacing", "fontFace", "link", "glow", "outline", "sup", "sub"] as const;
export const PARA_OPT_KEYS = ["bullet", "spaceBefore", "spaceAfter"] as const;

export const DEFAULT_TEXT_COLOR = "1A1A1A";
export const DEFAULT_SIZE_PT = 18;

/** Reads any deck object as a record. */
export const asRec = (o: object): Rec => o as Rec;

function list(v: unknown): Rec[] {
	return Array.isArray(v) ? (v as unknown[]).map((x) => (isObj(x) ? x : {})) : [];
}

/** Plain text -> paragraphs, one per line, every run styled from `style`. */
export function mkParas(source: unknown, style?: object): Paragraph[] {
	const s = asRec(style ?? {});
	return str(source)
		.split("\n")
		.map((t) => {
			const run: Rec = {
				text: t,
				bold: !!s.bold,
				italic: !!s.italic,
				color: s.color || DEFAULT_TEXT_COLOR,
				sizePt: s.sizePt || DEFAULT_SIZE_PT,
			};
			const p: Rec = { align: s.align || "left", runs: [run] };
			for (const k of RUN_OPT_KEYS) if (s[k] !== null && s[k] !== undefined) run[k] = cloneJson(s[k]);
			for (const k of PARA_OPT_KEYS) if (s[k] !== null && s[k] !== undefined) p[k] = cloneJson(s[k]);
			return p as unknown as Paragraph;
		});
}

export function plainText(el: object): string {
	return list(asRec(el).paras)
		.map((p) => list(p.runs).map((r) => (r.text === null || r.text === undefined ? "" : str(r.text))).join(""))
		.join("\n");
}

/** Style of the element's first run, used as the single style after plain-text editing. */
export function baseRun(el: object): Rec {
	const p0 = list(asRec(el).paras)[0] ?? {};
	const r = list(p0.runs)[0] ?? {};
	const o: Rec = {
		bold: !!r.bold,
		italic: !!r.italic,
		color: r.color || DEFAULT_TEXT_COLOR,
		sizePt: r.sizePt || DEFAULT_SIZE_PT,
		align: p0.align || "left",
	};
	for (const k of RUN_OPT_KEYS) if (r[k] !== null && r[k] !== undefined) o[k] = r[k];
	for (const k of PARA_OPT_KEYS) if (p0[k] !== null && p0[k] !== undefined) o[k] = p0[k];
	return o;
}

/** A run's resolved style. Key order is fixed, so two styles compare equal as JSON strings. */
export function runStyle(r: object): RunStyle {
	const s = asRec(r);
	const o: Rec = { bold: !!s.bold, italic: !!s.italic, color: s.color || DEFAULT_TEXT_COLOR, sizePt: s.sizePt || DEFAULT_SIZE_PT };
	for (const k of RUN_OPT_KEYS) if (s[k] !== null && s[k] !== undefined && s[k] !== false) o[k] = cloneJson(s[k]);
	return o as unknown as RunStyle;
}

export const sameStyle = (a: object, b: object): boolean => JSON.stringify(runStyle(a)) === JSON.stringify(runStyle(b));

export const paraLen = (p: object): number => list(asRec(p).runs).reduce((n, r) => n + str(r.text || "").length, 0);

/* ---- equation paragraphs ----
   math:true keeps a single run whose text is the LaTeX source and whose style is the equation's.
   The source lives in the run, not in `math`, because "is the paragraph empty", "first 40
   characters" and height measurement all read run text. */
const MATH_RE = /^\s*\$\$([\s\S]*?)\$\$\s*$/;

/** A whole-paragraph `$$...$$` -> its LaTeX source; anything else -> null. */
export function mdMath(s: unknown, opts: MarkdownOptions): string | null {
	if (!opts.syntax.math) return null;
	const m = MATH_RE.exec(str(s));
	const tex = m ? m[1] : undefined;
	return tex !== undefined && tex.trim() && !tex.includes("$$") ? tex.trim() : null;
}

export function mathPara(p: Rec, tex: string): void {
	p.runs = [{ ...runStyle(list(p.runs)[0] ?? {}), text: tex }];
	p.math = true;
}

export const mathTex = (p: object): string =>
	list(asRec(p).runs)
		.map((r) => str(r.text ?? ""))
		.join("");

/* ---- markdown settings ---- */
export const MD_DEF: Readonly<MarkdownOptions> = { highlight: "FFFF00", syntax: { strike: true, mark: true, html: true, math: true } };

/** deck.markdown stores only keys that differ from the defaults; this fills in the rest. */
export function mdOptsOf(d: unknown): MarkdownOptions {
	const md = isObj(d) && isObj(d.markdown) ? d.markdown : {};
	const syn = { ...MD_DEF.syntax };
	const given = isObj(md.syntax) ? md.syntax : null;
	for (const k of ["strike", "mark", "html", "math"] as const) {
		const v = given ? given[k] : undefined;
		if (typeof v === "boolean") syn[k] = v;
	}
	return { highlight: hex6(md.highlight) || MD_DEF.highlight, syntax: syn };
}

/* ---- bullets and numbering ---- */

/** Bullet text shown before a paragraph; numbered paragraphs show `seq` followed by a dot. */
export function bulletMark(p: Paragraph | null | undefined, seq: number): string {
	const b = p ? p.bullet : undefined;
	if (!b) return "";
	if (b.type === "number") return `${seq}.`;
	return b.code ? String.fromCodePoint(parseInt(b.code, 16)) : "•";
}

export interface NumberSeq {
	seq: number;
	/** First value of this run of numbers; export writes it as startAt on every paragraph so that
	 *  PowerPoint keeps counting. */
	start: number;
}

/* Numbered-list counters, shared by drawing and export so the two cannot disagree. Rules measured
   in PowerPoint: each level counts on its own; entering a deeper level restarts it, returning to a
   shallower one continues; a paragraph without a bullet, or a bullet (not number) at the same or a
   shallower level, breaks the run; startAt restarts only when it differs from the run's start;
   empty paragraphs take no number. */
export function numberSeqs(paras: readonly Paragraph[] | null | undefined): (NumberSeq | null)[] {
	const lv: ({ start: number; n: number } | null | undefined)[] = [];
	const out: (NumberSeq | null)[] = [];
	for (const p of paras ?? []) {
		const b = p ? p.bullet : undefined;
		if (!b) {
			lv.length = 0;
			out.push(null);
			continue;
		}
		const runs: Run[] = p.runs || [];
		if (!runs.length || runs.every((r) => !str(r.text))) {
			out.push(null);
			continue;
		}
		const L = Math.max(0, Math.round(b.level) || 0);
		lv.length = L + 1;
		if (b.type !== "number") {
			lv[L] = null;
			out.push(null);
			continue;
		}
		const want = (b.startAt ?? 0) > 0 ? Math.round(b.startAt ?? 0) : 0;
		const c = lv[L];
		if (c && (!want || want === c.start)) c.n++;
		else lv[L] = { start: want || 1, n: want || 1 };
		const cur = lv[L] ?? { start: 1, n: 1 };
		out.push({ seq: cur.n, start: cur.start });
	}
	return out;
}

/** Largest font size in an element, in pt. */
export function maxPt(el: { paras?: readonly Paragraph[] }): number {
	let m = 0;
	for (const p of el.paras ?? []) for (const r of p.runs || []) m = Math.max(m, r.sizePt || DEFAULT_SIZE_PT);
	return m || DEFAULT_SIZE_PT;
}

/** Largest font size in one paragraph. Line spacing is per paragraph, so this, not maxPt(). */
export function paraPt(p: Paragraph | null | undefined): number {
	let m = 0;
	for (const r of (p && p.runs) || []) m = Math.max(m, r.sizePt || DEFAULT_SIZE_PT);
	return m || DEFAULT_SIZE_PT;
}
