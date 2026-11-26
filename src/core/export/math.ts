/* Equation paragraphs become PowerPoint equations. The export library has no equations, so the
 * paragraph is first written as plain text (its TeX source) and replaced here by
 * <a14:m><m:oMathPara> (OMML from mathmlToOmml). Two wrappings, measured with PowerPoint 16.78 and
 * LibreOffice 26.2 (2026-10-10):
 * - a box holding a single paragraph that is an equation: a14:m directly, no fallback. PowerPoint
 *   shows it, LibreOffice imports an editable formula; PowerPoint for Mac saves it the same way.
 * - anything else (several paragraphs, text mixed with equations): LibreOffice only reads an
 *   equation that is alone in its box and drops the paragraph otherwise. The whole shape is wrapped
 *   in mc:AlternateContent: the Choice has the equations (PowerPoint), the Fallback the original
 *   with the TeX source, so LibreOffice at least shows the source.
 * TeX that does not parse or convert keeps its plain-text paragraph (the TeX source, in the same box
 * and style), and the failure is reported as a `math` problem: it never fails the export. */
import { mathTex } from "../model/text";
import type { PageElement, Paragraph } from "../model/types";
import { own } from "../model/util";
import { mathmlToOmml } from "./omml";
import type { ExportProblem } from "./context";
import { reEsc } from "./xml";

/** Turns TeX into KaTeX MathML (display mode); throws when the TeX does not parse. */
export type MathmlRender = (tex: string) => string;

const MATH_JC: Readonly<Record<string, string>> = { left: "left", center: "center", right: "right", justify: "centerGroup" };

export interface MathEnv {
	readonly mathml: MathmlRender | null;
	readonly parser: DOMParser;
	readonly lang: string;
	/** Where failures are reported (see ExportProblem); without it they are not recorded. */
	readonly problems?: ExportProblem[];
}

/** Longest error message kept in a problem. */
const DETAIL_MAX = 300;

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e)).slice(0, DETAIL_MAX) || "unknown error";

/** The MathML for a paragraph. A renderer is expected to answer synchronously; one that returns a
 *  promise (a lazily loaded KaTeX, say) is treated as failed, and the promise is told to stay quiet
 *  so that a rejection does not surface later as an unhandled one. */
function render(p: Paragraph, env: MathEnv & { mathml: MathmlRender }): string {
	const out: unknown = env.mathml(mathTex(p));
	if (typeof out === "string") return out;
	if (out && typeof (out as PromiseLike<unknown>).then === "function") {
		(out as PromiseLike<unknown>).then(undefined, () => undefined);
		throw new Error("the equation renderer answered asynchronously");
	}
	throw new Error("the equation renderer returned no MathML");
}

/** The OMML of a paragraph, or the reason it could not be made. */
function convert(p: Paragraph, env: MathEnv & { mathml: MathmlRender }): { xml: string; end: string } {
	const mml = render(p, env);
	const lang = env.lang || "en-US";
	const r = p.runs[0] ?? { text: "" };
	const sz = Math.round((r.sizePt || 18) * 100);
	const rPr = `<a:rPr lang="${lang}" sz="${sz}"><a:solidFill><a:srgbClr val="${r.color || "1A1A1A"}"/></a:solidFill>` + '<a:latin typeface="Cambria Math"/></a:rPr>';
	const { omml, warnings } = mathmlToOmml(mml, rPr, env.parser);
	if (!omml) throw new Error(warnings[0] ?? "the MathML could not be converted");
	return {
		xml:
			'<a14:m xmlns:a14="http://schemas.microsoft.com/office/drawing/2010/main">' +
			'<m:oMathPara xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math">' +
			`<m:oMathParaPr><m:jc m:val="${own(MATH_JC, p.align) || "left"}"/></m:oMathParaPr>${omml}</m:oMathPara></a14:m>`,
		end: `<a:endParaRPr lang="${lang}" sz="${sz}"/>`,
	};
}

/* Line spacing is removed: the library writes fixed points per paragraph (size x 1.2), and tall
   equations (fractions, matrices) would overlap the paragraphs around them. */
function mathBody(body: string, paras: Paragraph[], env: MathEnv, fail: (e: unknown) => void): { body: string; n: number } {
	let k = -1;
	let n = 0;
	const out = body.replace(/<a:p>([\s\S]*?)<\/a:p>/g, (m, inner: string) => {
		const p = paras[++k];
		if (!p || !p.math) return m;
		if (!env.mathml) return m;
		let eq: { xml: string; end: string };
		try {
			eq = convert(p, { ...env, mathml: env.mathml });
		} catch (e) {
			fail(e);
			return m;
		}
		n++;
		const pPr = (/^<a:pPr\b[^>]*\/>|^<a:pPr\b[^>]*>[\s\S]*?<\/a:pPr>/.exec(inner)?.[0] ?? "").replace(/<a:lnSpc>[\s\S]*?<\/a:lnSpc>/, "");
		return `<a:p>${pPr}${eq.xml}${eq.end}</a:p>`;
	});
	return { body: out, n };
}

/** Replaces the equation paragraphs of `els` (on `page`, 0 for the master) in a slide part. Must run after the font fix, which would otherwise replace Cambria Math in the equation runs. */
export function injectMath(xml: string, els: readonly PageElement[], env: MathEnv, page = 0): string {
	let s = xml;
	for (const el of els) {
		const paras = (el as { paras?: unknown }).paras;
		if (el.hidden || !Array.isArray(paras) || !(paras as Paragraph[]).some((p) => p && p.math)) continue;
		const at = s.search(new RegExp(`<p:cNvPr id="\\d+" name="${reEsc(el.id)}"`));
		if (at < 0) continue;
		const b0 = s.indexOf("<p:txBody>", at);
		const b1 = s.indexOf("</p:txBody>", b0);
		if (b0 < 0 || b1 < 0) continue;
		const s0 = s.lastIndexOf("<p:sp>", at);
		const s1 = s.indexOf("</p:sp>", at) + "</p:sp>".length;
		if (s0 < 0 || s1 < b1) continue;
		const orig = s.slice(s0, s1);
		const fail = (e: unknown): void => void env.problems?.push({ kind: "math", page, elementId: el.id, detail: messageOf(e) });
		const r = mathBody(s.slice(b0, b1), paras as Paragraph[], env, fail);
		if (!r.n) continue;
		const sp = s.slice(s0, b0) + r.body + s.slice(b1, s1);
		const wrapped =
			paras.length === 1
				? sp
				: '<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006">' +
					`<mc:Choice xmlns:a14="http://schemas.microsoft.com/office/drawing/2010/main" Requires="a14">${sp}</mc:Choice>` +
					`<mc:Fallback>${orig}</mc:Fallback></mc:AlternateContent>`;
		s = s.slice(0, s0) + wrapped + s.slice(s1);
	}
	return s;
}
