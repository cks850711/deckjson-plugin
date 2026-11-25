/* Text runs as export-library run options. Text boxes and table cells share runPptxOpts(), so a
 * style supported in one is supported in the other without keeping two lists in sync. */
import { BULLET_CHAR, BULLET_INDENT } from "../model/constants";
import { cellRuns } from "../model/table";
import { numberSeqs, paraPt } from "../model/text";
import type { Paragraph, Run, TableCell } from "../model/types";

export type Opts = Record<string, unknown>;

/** One run as the export library takes it. */
export interface PText {
	text: string;
	options: Opts;
}

/** `defSizePt` is the size of a run without one: 18 in text boxes, 12 in table cells. */
export function runPptxOpts(r: Run, defSizePt: number): Opts {
	const link = r.link;
	return {
		bold: !!r.bold,
		italic: !!r.italic,
		color: r.color || "1A1A1A",
		fontSize: r.sizePt || defSizePt,
		superscript: r.sup || undefined,
		subscript: r.sub || undefined,
		underline: r.underline ? { style: "sng" } : undefined,
		strike: r.strike ? "sngStrike" : undefined,
		highlight: r.highlight || undefined,
		charSpacing: r.charSpacing || undefined,
		fontFace: r.fontFace || undefined,
		outline: r.outline ? { size: r.outline.size || 0.75, color: r.outline.color || "FFFFFF" } : undefined,
		glow: r.glow ? { size: r.glow.size || 8, color: r.glow.color || "FFFF00", opacity: r.glow.opacity ?? 0.6 } : undefined,
		hyperlink: link ? (link.url ? { url: link.url } : { slide: Math.max(1, Math.round(link.slide ?? 0) || 1) }) : undefined,
	};
}

/* Bullets and paragraph spacing are run options in the export library, written into <a:pPr> by the
   first run of the paragraph. startAt is the start of the numbering run, not the paragraph's own
   field: PowerPoint restarts numbering whenever neighbouring paragraphs of one level differ. */
function bulletOpts(p: Paragraph, start: number | undefined): Opts | undefined {
	const b = p.bullet;
	if (!b) return undefined;
	if (b.type === "number") return { type: "number", style: "arabicPeriod", startAt: start ?? Math.max(1, Math.round(b.startAt ?? 0) || 1), indent: BULLET_INDENT };
	return { code: b.code || BULLET_CHAR, indent: BULLET_INDENT };
}

/* Line spacing is written per paragraph. The canvas line height is a unitless factor applied to each
   run's own size, while the library takes absolute points; one value for the whole box would give a
   40 pt title's spacing to 8 pt text in the same box. Each paragraph uses its own largest size, so
   only mixed sizes within one paragraph differ, where CSS also uses the largest. */
function paraOpts(el: { lineSpacing?: number }, p: Paragraph, start: number | undefined): Opts {
	return {
		bullet: bulletOpts(p, start),
		indentLevel: p.bullet?.level || undefined,
		lineSpacing: Math.round(paraPt(p) * (el.lineSpacing || 1.2) * 10) / 10,
		paraSpaceBefore: p.spaceBefore || undefined,
		paraSpaceAfter: p.spaceAfter || undefined,
	};
}

export function parasToPptx(el: { paras?: Paragraph[]; lineSpacing?: number }): PText[] {
	const out: PText[] = [];
	const seqs = numberSeqs(el.paras);
	(el.paras || []).forEach((p, pi) => {
		const rr: Run[] = p.runs && p.runs.length ? p.runs : [{ text: "" }];
		rr.forEach((r, i) =>
			out.push({
				text: String(r.text ?? ""),
				options: {
					...runPptxOpts(r, 18),
					...(i === 0 ? paraOpts(el, p, seqs[pi]?.start) : {}),
					align: p.align || "left",
					breakLine: i === rr.length - 1,
				},
			}),
		);
	});
	return out.length ? out : [{ text: "", options: { fontSize: 18 } }];
}

/* Mixed runs of a table cell, with line breaks split here so that no text handed over contains one.
   The library splits a run containing "\n" itself but marks every piece, the last one too, as the
   end of a paragraph: "Iron oxide\nFe" + subscript "3" exported as three paragraphs. A run ending
   in "\n" it does not split at all and writes "\r\n" into <a:t>. So lines are built first and only
   the last run of each line but the last ends the paragraph. An empty line gets an empty run so the
   paragraph is written at all; the library writes no XML for the run itself, so the line height
   comes from the cell's line spacing. "\r\n" is split too: a "\r" left in <a:t> shows as an extra
   line in PowerPoint. One trailing "\n" adds no line on the canvas (pre-wrap) and none here. */
export function cellRunsPptx(cell: TableCell): PText[] {
	const lines: { opts: Opts; runs: PText[] }[] = [];
	let cur: { opts: Opts; runs: PText[] } | null = null;
	for (const r of cellRuns(cell)) {
		const opts = runPptxOpts(r, 12);
		String(r.text || "")
			.split(/\r?\n/)
			.forEach((t, i) => {
				if (i || !cur) lines.push((cur = { opts, runs: [] }));
				// ⚠ Each run gets its own copy: the library rewrites the options object in place.
				if (t) cur.runs.push({ text: t, options: { ...opts } });
			});
	}
	if (lines.length > 1 && !lines[lines.length - 1]?.runs.length) lines.pop();
	const out: PText[] = [];
	lines.forEach((ln, li) => {
		const rs = ln.runs.length ? ln.runs : [{ text: "", options: { ...ln.opts } }];
		const last = rs[rs.length - 1];
		if (li < lines.length - 1 && last) last.options.breakLine = true;
		out.push(...rs);
	});
	return out;
}
