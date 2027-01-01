/* Text: runs, paragraphs, text blocks and equations. Paragraphs of text boxes and shapes and the
 * runs of table cells share runSpan(), so the two previews cannot drift apart. */
import { BULLET_INDENT, VERT_MODES, pt2px } from "../model/constants";
import { bulletMark, mathTex, numberSeqs, paraPt } from "../model/text";
import type { Link, Paragraph, Run } from "../model/types";
import { own, str } from "../model/util";
import { el, type RenderContext } from "./context";

const ALIGN: Readonly<Record<string, string>> = { left: "left", center: "center", right: "right", justify: "justify" };
const VALIGN: Readonly<Record<string, string>> = { top: "flex-start", middle: "center", bottom: "flex-end" };

/** Tooltip text of a link target: the URL, or "slide N of this deck". */
export function linkLabel(ctx: RenderContext, l: Link | undefined): string {
	return l ? l.url || ctx.labels.slideOfDeck(Number(l.slide)) : "";
}

/** The look of a run on an element: size, color, bold, italic, decoration, spacing, font, outline
 *  and glow. `runSpan()` puts it on a span; an empty paragraph being edited carries it on its div
 *  (see text-dom.ts). */
export function styleRun(sp: HTMLElement, r: Run, defSizePt: number): void {
	sp.style.fontSize = `${pt2px((r.sizePt || defSizePt) * (r.sup || r.sub ? 0.7 : 1))}px`;
	sp.style.color = `#${r.color || "1A1A1A"}`;
	if (r.bold) sp.classList.add("isB");
	if (r.italic) sp.classList.add("isI");
	if (r.sup) sp.classList.add("isSup");
	if (r.sub) sp.classList.add("isSub");
	// Links are underlined because the pptx writer adds u="sng" to linked runs; preview = output.
	const dec: string[] = [];
	if (r.underline || r.link) dec.push("underline");
	if (r.strike) dec.push("line-through");
	if (dec.length) sp.style.textDecoration = dec.join(" ");
	if (r.highlight) sp.style.background = `#${r.highlight}`;
	if (r.charSpacing) sp.style.letterSpacing = `${pt2px(r.charSpacing)}px`;
	if (r.fontFace) sp.style.fontFamily = `"${r.fontFace}"`;
	if (r.outline) sp.style.webkitTextStroke = `${pt2px(r.outline.size || 0.75)}px #${r.outline.color || "FFFFFF"}`;
	if (r.glow) sp.style.textShadow = `0 0 ${pt2px(r.glow.size || 8)}px #${r.glow.color || "FFFF00"}`;
}

/** One run as a <span>. `defSizePt` is the size of a run without one: 18 in text boxes, 12 in cells. */
export function runSpan(ctx: RenderContext, r: Run, defSizePt: number): HTMLSpanElement {
	const sp = el(ctx, "span");
	sp.textContent = str(r.text);
	styleRun(sp, r, defSizePt);
	if (r.link) {
		sp.title = ctx.labels.hyperlink(linkLabel(ctx, r.link));
		ctx.onLink?.(sp, r.link);
	}
	return sp;
}

/* An equation paragraph. Size and color come from its single run. The renderer runs after the
   page is built (it may load asynchronously); until then, and for good if it fails, the paragraph
   shows its TeX source as plain text. */
function mathInto(ctx: RenderContext, div: HTMLDivElement, p: Paragraph): void {
	const r: Partial<Run> = (p.runs || [])[0] ?? {};
	div.classList.add("math");
	div.style.fontSize = `${pt2px(r.sizePt || 18)}px`;
	div.style.color = `#${r.color || "1A1A1A"}`;
	const tex = mathTex(p);
	div.textContent = tex;
	ctx.mathJobs.push({ target: div, tex, elementId: ctx.elementId });
}

function bulletSpan(ctx: RenderContext, p: Paragraph, first: Run, seq: number): HTMLSpanElement {
	const ind = pt2px(BULLET_INDENT);
	const mk = el(ctx, "span");
	mk.dataset.mk = "1";
	mk.textContent = bulletMark(p, seq);
	/* At least one indent wide and never wrapped: when "10." is wider than the indent, PowerPoint
	   keeps the marker whole and starts the text right after it (checked in PowerPoint). A fixed
	   width breaks "1." into "1" and "." on two lines. */
	mk.style.cssText = `display:inline-block;min-width:${ind}px;white-space:nowrap;text-indent:0`;
	mk.style.fontSize = `${pt2px(first.sizePt || 18)}px`;
	mk.style.color = `#${first.color || "1A1A1A"}`;
	return mk;
}

export function paraDiv(ctx: RenderContext, p: Paragraph, nowrap: boolean, seq: number, lineFactor: number): HTMLDivElement {
	const div = el(ctx, "div");
	const align = own(ALIGN, p.align || "left");
	if (align) div.style.textAlign = align;
	// No-wrap goes on the paragraph: `.txt>div{white-space:pre-wrap}` is more specific than `.txt`.
	if (nowrap) div.classList.add("nw");
	if ((p.spaceBefore ?? 0) > 0) div.style.marginTop = `${pt2px(p.spaceBefore ?? 0)}px`;
	if ((p.spaceAfter ?? 0) > 0) div.style.marginBottom = `${pt2px(p.spaceAfter ?? 0)}px`;
	/* While edited in place an equation is plain `$$source$$` text; mathFold() turns it back. */
	const editing = ctx.editingId !== null && ctx.editingId === ctx.elementId;
	if (p.math && !editing) {
		mathInto(ctx, div, p);
		return div;
	}
	const runs = p.math ? [{ ...(p.runs[0] ?? { text: "" }), text: `$$${mathTex(p)}$$` }] : p.runs || [];
	const first = runs[0];
	if (!first || runs.every((r) => !str(r.text))) {
		const br = el(ctx, "br");
		br.dataset.mk = "1"; // placeholder of an empty paragraph, not a hard line break
		div.appendChild(br);
		/* The placeholder alone is as tall as the slide's own 14 px line, so an empty line shrank on leaving
		   the editor. Only the height is set, the one the export writes (paraPt); size and color belong to the
		   editing aid (text-dom.ts), and while edited the height has to follow that size. */
		if (!editing) div.style.lineHeight = `${pt2px(paraPt(p)) * lineFactor}px`;
		return div;
	}
	if (p.bullet) {
		// marL = (level + 1) x indent with a hanging -indent; the marker takes one indent (as in PowerPoint)
		const ind = pt2px(BULLET_INDENT);
		div.style.paddingLeft = `${ind * ((p.bullet.level || 0) + 1)}px`;
		div.style.textIndent = `${-ind}px`;
		div.appendChild(bulletSpan(ctx, p, first, seq));
	}
	runs.forEach((r, ri) => {
		const sp = runSpan(ctx, r, 18);
		sp.dataset.r = String(ri);
		div.appendChild(sp);
	});
	return div;
}

export interface TextBoxLike {
	paras?: Paragraph[];
	valign?: string;
	lineSpacing?: number;
	inset?: number;
	nowrap?: true;
	vert?: string;
}

/** The text block of a text box or shape: a flex column of paragraphs. */
export function txtBlock(ctx: RenderContext, box: TextBoxLike): HTMLDivElement {
	const t = el(ctx, "div", "txt");
	const v = own(VALIGN, box.valign || "top");
	if (v) t.style.justifyContent = v;
	const lineFactor = box.lineSpacing || 1.2;
	t.style.lineHeight = String(lineFactor);
	if ((box.inset ?? 0) > 0) t.style.padding = `${pt2px(box.inset ?? 0)}px`;
	if (box.nowrap) t.classList.add("nw");
	// Vertical text: with the writing mode changed, the flex column stacks paragraphs along the new block axis.
	const vert = own(VERT_MODES, box.vert);
	if (vert) Object.assign(t.style, vert);
	const ps = box.paras || [];
	const seqs = numberSeqs(ps);
	ps.forEach((p, pi) => {
		const d = paraDiv(ctx, p, !!box.nowrap, seqs[pi]?.seq ?? 0, lineFactor);
		d.dataset.p = String(pi);
		// "paragraph:run" keys: they still find their style after the browser moves a span to another paragraph
		for (const sp of Array.from(d.querySelectorAll<HTMLElement>("[data-r]"))) sp.dataset.r = `${pi}:${sp.dataset.r ?? ""}`;
		t.appendChild(d);
	});
	return t;
}
