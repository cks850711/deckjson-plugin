// @vitest-environment happy-dom
// Equations: KaTeX MathML -> OMML, and the paragraph replacement in a slide part. The comparison
// deck has no equations, so these are the only checks of this path for X01.
import { renderToString } from "katex";
import { describe, expect, it } from "vitest";
import { injectMath } from "../../src/core/export/math";
import { mathmlToOmml } from "../../src/core/export/omml";
import type { PageElement } from "../../src/core/model/types";

const mml = (tex: string): string => renderToString(tex, { output: "mathml", displayMode: true, throwOnError: true });
const omml = (tex: string): string => mathmlToOmml(mml(tex), "<a:rPr/>", new DOMParser()).omml ?? "";

describe("X01 equations", () => {
	it("X01 converts fractions, roots and scripts", () => {
		const s = omml("\\frac{a}{\\sqrt{b^2}}");
		expect(s).toMatch(/^<m:oMath><m:f>/);
		expect(s).toContain('<m:degHide m:val="on"/>');
		expect(s).toContain("<m:sSup>");
	});

	it("X01 puts the operand of a sum into the n-ary element, up to the next plus sign", () => {
		const s = omml("\\sum_{i=1}^{n} x_i + y");
		expect(s).toMatch(/<m:nary>.*<m:e><m:sSub>.*<\/m:sSub><\/m:e><\/m:nary><m:r>.*\+/);
	});

	it("X01 turns \\left( \\right) into a stretching delimiter", () => {
		expect(omml("\\left( x \\right)")).toContain('<m:d><m:dPr><m:begChr m:val="("/><m:endChr m:val=")"/>');
	});

	it("X01 replaces an equation paragraph and wraps mixed boxes with a plain-text fallback", () => {
		const sp = (body: string): string => `<p:sp><p:nvSpPr><p:cNvPr id="2" name="m1"/></p:nvSpPr><p:txBody>${body}</p:txBody></p:sp>`;
		const xml = sp('<a:p><a:pPr><a:lnSpc><a:spcPts val="1"/></a:lnSpc></a:pPr><a:r><a:t>x^2</a:t></a:r></a:p><a:p><a:r><a:t>text</a:t></a:r></a:p>');
		const el = { id: "m1", type: "text", paras: [{ runs: [{ text: "x^2" }], math: true }, { runs: [{ text: "text" }] }] } as unknown as PageElement;
		const out = injectMath(xml, [el], { mathml: mml, parser: new DOMParser(), lang: "en-US" });
		expect(out).toMatch(/^<mc:AlternateContent.*<mc:Choice[^>]*>.*<a14:m.*<\/mc:Choice><mc:Fallback>.*x\^2.*<\/mc:Fallback><\/mc:AlternateContent>$/);
		expect(out).toContain("<a:p><a:pPr></a:pPr><a14:m");
		expect(injectMath(xml, [el], { mathml: null, parser: new DOMParser(), lang: "en-US" })).toBe(xml);
	});
});
