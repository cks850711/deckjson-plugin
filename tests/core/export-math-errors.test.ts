// @vitest-environment happy-dom
// Mutation tests for math.ts: what an equation paragraph becomes, how a failing renderer is
// reported, and which shapes of a slide part are touched. injectMath() is called directly with a
// hand-made slide part so that every line of markup is under the test's control.
import { describe, expect, it } from "vitest";
import { injectMath, type MathEnv, type MathmlRender } from "../../src/core/export/math";
import type { ExportProblem } from "../../src/core/export/context";
import type { PageElement } from "../../src/core/model/types";

const MML = '<math xmlns="http://www.w3.org/1998/Math/MathML"><mrow><mi>x</mi></mrow></math>';
const ok: MathmlRender = () => MML;

type Para = Record<string, unknown>;
const eqPara = (extra: Para = {}, run: Para = {}): Para => ({ runs: [{ text: "x", ...run }], math: true, ...extra });
const textPara: Para = { runs: [{ text: "plain" }] };
const el = (id: string, paras: unknown, extra: Para = {}): PageElement => ({ id, type: "text", ...extra, paras });
const raise = (v: unknown): never => {
	throw v as Error;
};
const ap = (inner: string): string => `<a:p>${inner}<a:r><a:t>src</a:t></a:r></a:p>`;
const sp = (id: number, name: string, body: string): string => `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/></p:nvSpPr><p:spPr/><p:txBody>${body}</p:txBody></p:sp>`;
const env = (mathml: MathmlRender | null, problems?: ExportProblem[], lang = "en-US"): MathEnv => ({ mathml, parser: new DOMParser(), lang, ...(problems ? { problems } : {}) });
const A14 = '<a14:m xmlns:a14="http://schemas.microsoft.com/office/drawing/2010/main"><m:oMathPara xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math">';

describe("X08 mutation what an equation paragraph becomes", () => {
	it("X08 the paragraph becomes the equation with the exact wrapper, run properties and end mark", () => {
		const xml = sp(2, "m1", ap(""));
		const out = injectMath(xml, [el("m1", [eqPara({}, { sizePt: 24, color: "FF0000" })])], env(ok, [], "fr-FR"));
		const rPr = '<a:rPr lang="fr-FR" sz="2400"><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill><a:latin typeface="Cambria Math"/></a:rPr>';
		expect(out).toBe(sp(2, "m1", `<a:p>${A14}<m:oMathParaPr><m:jc m:val="left"/></m:oMathParaPr><m:oMath><m:r>${rPr}<m:t>x</m:t></m:r></m:oMath></m:oMathPara></a14:m><a:endParaRPr lang="fr-FR" sz="2400"/></a:p>`));
	});

	it("X08 size 18 pt, colour 1A1A1A and the language en-US are the defaults; a size with a fraction is kept in hundredths", () => {
		const xml = sp(2, "m1", ap(""));
		const dflt = injectMath(xml, [el("m1", [eqPara()])], env(ok, [], ""));
		expect(dflt).toContain('<a:rPr lang="en-US" sz="1800"><a:solidFill><a:srgbClr val="1A1A1A"/></a:solidFill><a:latin typeface="Cambria Math"/></a:rPr>');
		expect(dflt).toContain('<a:endParaRPr lang="en-US" sz="1800"/>');
		expect(injectMath(xml, [el("m1", [eqPara({}, { sizePt: 10.5 })])], env(ok))).toContain('sz="1050"');
		expect(injectMath(xml, [el("m1", [eqPara({}, { sizePt: 0 })])], env(ok))).toContain('sz="1800"');
		expect(injectMath(xml, [el("m1", [eqPara({}, { color: "" })])], env(ok))).toContain('val="1A1A1A"');
	});

	it("X08 a paragraph with no runs still gets an equation, with the defaults", () => {
		const out = injectMath(sp(2, "m1", ap("")), [el("m1", [{ runs: [], math: true }])], env(ok));
		expect(out).toContain("<a14:m ");
		expect(out).toContain('sz="1800"');
		expect(out).toContain('val="1A1A1A"');
	});

	it("X08 the alignment maps to the equation's own justification, and anything else is left", () => {
		const jc = (align: unknown): string => /<m:jc m:val="([^"]+)"\/>/.exec(injectMath(sp(2, "m1", ap("")), [el("m1", [eqPara({ align })])], env(ok)))?.[1] ?? "";
		expect(jc("left")).toBe("left");
		expect(jc("center")).toBe("center");
		expect(jc("right")).toBe("right");
		expect(jc("justify")).toBe("centerGroup");
		expect(jc(undefined)).toBe("left");
		expect(jc("diagonal")).toBe("left");
		expect(jc("toString")).toBe("left");
		expect(jc("__proto__")).toBe("left");
	});

	it("X08 the paragraph properties stay, without the line spacing; no properties means none, and nothing is left in between", () => {
		const keep = '<a:pPr algn="ctr" marL="0"><a:lnSpc><a:spcPts val="2160"/></a:lnSpc><a:buNone/></a:pPr>';
		const out = injectMath(sp(2, "m1", `<a:p>${keep}<a:r><a:t>s</a:t></a:r></a:p>`), [el("m1", [eqPara()])], env(ok));
		expect(out).toContain('<a:p><a:pPr algn="ctr" marL="0"><a:buNone/></a:pPr><a14:m ');
		const self = injectMath(sp(2, "m1", '<a:p><a:pPr algn="r"/><a:r><a:t>s</a:t></a:r></a:p>'), [el("m1", [eqPara()])], env(ok));
		expect(self).toContain('<a:p><a:pPr algn="r"/><a14:m ');
		const none = injectMath(sp(2, "m1", "<a:p><a:r><a:t>s</a:t></a:r></a:p>"), [el("m1", [eqPara()])], env(ok));
		expect(none).toContain("<a:p><a14:m ");
		expect(none).not.toMatch(/<a:p>[^<]/);
		// A properties element that is not the first thing in the paragraph is not taken for the paragraph's
		const late = injectMath(sp(2, "m1", '<a:p><a:r><a:t>s</a:t></a:r><a:pPr algn="r"/></a:p>'), [el("m1", [eqPara()])], env(ok));
		expect(late).toContain("<a:p><a14:m ");
		expect(late).not.toContain('algn="r"');
		const latePair = injectMath(sp(2, "m1", '<a:p><a:r><a:t>s</a:t></a:r><a:pPr algn="r"><a:buNone/></a:pPr></a:p>'), [el("m1", [eqPara()])], env(ok));
		expect(latePair).toContain("<a:p><a14:m ");
		expect(latePair).not.toContain('algn="r"');
	});

	it("X08 a box with one paragraph is the equation alone; a box with more paragraphs keeps its original as the fallback, byte for byte", () => {
		const before = '<p:sp><p:nvSpPr><p:cNvPr id="1" name="other"/></p:nvSpPr><p:txBody><a:p><a:r><a:t>o</a:t></a:r></a:p></p:txBody></p:sp>';
		const after = '<p:pic><p:nvPicPr><p:cNvPr id="9" name="pic"/></p:nvPicPr></p:pic>';
		const one = sp(2, "m1", ap(""));
		const alone = injectMath(`${before}${one}${after}`, [el("m1", [eqPara()])], env(ok));
		expect(alone).not.toContain("mc:AlternateContent");
		expect(alone.startsWith(before)).toBe(true);
		expect(alone.endsWith(after)).toBe(true);
		const two = sp(2, "m1", ap("") + ap(""));
		const wrapped = injectMath(`${before}${two}${after}`, [el("m1", [eqPara(), textPara])], env(ok));
		expect(wrapped.startsWith(`${before}<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice xmlns:a14="http://schemas.microsoft.com/office/drawing/2010/main" Requires="a14"><p:sp>`)).toBe(true);
		expect(wrapped.endsWith(`</p:sp></mc:Choice><mc:Fallback>${two}</mc:Fallback></mc:AlternateContent>${after}`)).toBe(true);
		expect(wrapped.match(/<a14:m /g)).toHaveLength(1);
		// The choice keeps the box's second paragraph as it was
		const choice = /<mc:Choice[^>]*>([\s\S]*?)<\/mc:Choice>/.exec(wrapped)?.[1] ?? "";
		expect(choice).toContain("<a:r><a:t>src</a:t></a:r></a:p>");
	});
});

describe("X08 mutation which shapes are touched", () => {
	it("X08 a box that is not in the part, or only in the part's first shape's neighbourhood, leaves the part as it is", () => {
		const xml = `${sp(2, "a", ap(""))}${sp(3, "b", ap(""))}`;
		expect(injectMath(xml, [el("ghost", [eqPara()])], env(ok))).toBe(xml);
		expect(injectMath(xml, [el("a", [textPara])], env(ok))).toBe(xml);
	});

	it("X08 hidden elements, boxes without a paragraph list, and null entries in the list are skipped without error", () => {
		const xml = `${sp(2, "a", ap(""))}${sp(3, "b", ap(""))}`;
		expect(injectMath(xml, [el("a", [eqPara()], { hidden: true })], env(ok))).toBe(xml);
		expect(injectMath(xml, [el("a", undefined)], env(ok))).toBe(xml);
		expect(injectMath(xml, [el("a", "not a list")], env(ok))).toBe(xml);
		expect(injectMath(xml, [{ id: "a", type: "shape" }], env(ok))).toBe(xml);
		const two = `${sp(2, "a", ap(""))}${sp(3, "b", ap("") + ap(""))}`;
		const withNull = injectMath(two, [el("b", [null, eqPara()])], env(ok));
		expect(withNull.match(/<a14:m /g)).toHaveLength(1);
		expect(withNull.startsWith(sp(2, "a", ap("")))).toBe(true);
	});

	it("X08 an element whose shape has no text body, or sits in something that is not a shape, is left alone", () => {
		const noBody = '<p:sp><p:nvSpPr><p:cNvPr id="2" name="m1"/></p:nvSpPr><p:spPr/></p:sp>';
		expect(injectMath(noBody, [el("m1", [eqPara()])], env(ok))).toBe(noBody);
		const connector = '<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="2" name="m1"/></p:nvCxnSpPr><p:txBody><a:p><a:r><a:t>s</a:t></a:r></a:p></p:txBody></p:cxnSp>';
		expect(injectMath(connector, [el("m1", [eqPara()])], env(ok))).toBe(connector);
		// The same when a shape of the usual kind closes after the text body
		const connectorThenShape = `${connector}${sp(3, "b", ap(""))}`;
		expect(injectMath(connectorThenShape, [el("m1", [eqPara()])], env(ok))).toBe(connectorThenShape);
		// A text body that belongs to a later shape is not this element's
		const split = `<p:sp><p:nvSpPr><p:cNvPr id="2" name="m1"/></p:nvSpPr></p:sp>${sp(3, "b", ap(""))}`;
		expect(injectMath(split, [el("m1", [eqPara()])], env(ok))).toBe(split);
	});

	it("X08 paragraphs beyond the list, and those that are not equations, stay as they were", () => {
		const body = ap("") + ap("") + ap("");
		const out = injectMath(sp(2, "m1", body), [el("m1", [textPara, eqPara()])], env(ok));
		expect(out.match(/<a14:m /g)).toHaveLength(1);
		const choice = /<mc:Choice[^>]*>([\s\S]*?)<\/mc:Choice>/.exec(out)?.[1] ?? "";
		const paras = choice.match(/<a:p>[\s\S]*?<\/a:p>/g) ?? [];
		expect(paras).toHaveLength(3);
		expect(paras[0]).toBe(ap(""));
		expect(paras[1]).toContain("<a14:m ");
		expect(paras[2]).toBe(ap(""));
	});

	it("X08 equations of several elements in one part are each replaced in their own shape", () => {
		const xml = `${sp(2, "a", ap(""))}${sp(3, "b", ap(""))}`;
		const out = injectMath(xml, [el("a", [eqPara()]), el("b", [eqPara()])], env(ok));
		expect(out.match(/<a14:m /g)).toHaveLength(2);
		expect(out.match(/<p:sp>/g)).toHaveLength(2);
		expect(out).not.toContain("<a:t>src</a:t>");
	});
});

describe("X08 mutation how a failure is reported", () => {
	const problemsOf = (render: MathmlRender, page?: number): { out: string; problems: ExportProblem[] } => {
		const problems: ExportProblem[] = [];
		const out = injectMath(sp(2, "m1", ap("")), [el("m1", [eqPara()])], env(render, problems), page);
		return { out, problems };
	};

	it("X08 a failure keeps the paragraph, and the notice has the page, the element and the renderer's own words", () => {
		const { out, problems } = problemsOf(() => {
			throw new Error("the TeX is wrong");
		}, 4);
		expect(out).toBe(sp(2, "m1", ap("")));
		expect(problems).toEqual([{ kind: "math", page: 4, elementId: "m1", detail: "the TeX is wrong" }]);
	});

	it("X08 the page of a notice is 0 unless one is given", () => {
		expect(problemsOf(() => { throw new Error("x"); }).problems[0]?.page).toBe(0);
	});

	it("X08 whatever is thrown becomes text: an error's message, a string, a number; an empty one is called unknown", () => {
		const detail = (v: unknown): string | undefined => problemsOf(() => raise(v)).problems[0]?.detail;
		expect(detail(new TypeError("typed"))).toBe("typed");
		expect(detail("plain string")).toBe("plain string");
		expect(detail(42)).toBe("42");
		expect(detail(null)).toBe("null");
		expect(detail(new Error(""))).toBe("unknown error");
		expect(detail("")).toBe("unknown error");
	});

	it("X08 a long message is cut at 300 characters", () => {
		const long = "e".repeat(500);
		expect(problemsOf(() => { throw new Error(long); }).problems[0]?.detail).toBe("e".repeat(300));
		expect(problemsOf(() => raise(long)).problems[0]?.detail).toBe("e".repeat(300));
		expect(problemsOf(() => { throw new Error("e".repeat(300)); }).problems[0]?.detail).toBe("e".repeat(300));
	});

	it("X08 an answer that is no string is a failure with its own message: a promise, nothing at all, an object", async () => {
		const later = Promise.reject(new Error("late"));
		const a = problemsOf(() => later as unknown as string);
		expect(a.problems[0]?.detail).toBe("the equation renderer answered asynchronously");
		expect(a.out).toBe(sp(2, "m1", ap("")));
		await new Promise((r) => setTimeout(r, 0));
		for (const v of [undefined, null, 0, false, {}, { then: 5 }, 12]) expect(problemsOf(() => v as unknown as string).problems[0]?.detail, JSON.stringify(v) ?? "undefined").toBe("the equation renderer returned no MathML");
		expect(problemsOf(() => Promise.resolve(MML) as unknown as string).problems[0]?.detail).toBe("the equation renderer answered asynchronously");
	});

	it("X08 MathML the converter cannot read is a failure with the converter's reason", () => {
		for (const v of ["", "not xml <<", "<div>hi</div>"]) {
			const { out, problems } = problemsOf(() => v);
			expect(problems, v).toEqual([{ kind: "math", page: 0, elementId: "m1", detail: "MathML could not be parsed" }]);
			expect(out, v).toBe(sp(2, "m1", ap("")));
		}
	});

	it("X08 failures are not recorded when no list is given, and still leave the paragraph", () => {
		const out = injectMath(sp(2, "m1", ap("")), [el("m1", [eqPara()])], env(() => { throw new Error("x"); }));
		expect(out).toBe(sp(2, "m1", ap("")));
	});

	it("X08 with no renderer the paragraphs are left untouched, with no notice", () => {
		const problems: ExportProblem[] = [];
		const xml = sp(2, "m1", ap(""));
		expect(injectMath(xml, [el("m1", [eqPara()])], env(null, problems))).toBe(xml);
		expect(problems).toEqual([]);
	});

	it("X08 one failure in a box does not stop the equations after it, and each one is reported", () => {
		const problems: ExportProblem[] = [];
		let n = 0;
		const flaky: MathmlRender = () => {
			if (++n === 2) throw new Error("second");
			return MML;
		};
		const out = injectMath(sp(2, "m1", ap("") + ap("") + ap("")), [el("m1", [eqPara(), eqPara(), eqPara()])], env(flaky, problems));
		expect(out.match(/<a14:m /g)).toHaveLength(2);
		expect(problems).toEqual([{ kind: "math", page: 0, elementId: "m1", detail: "second" }]);
	});
});
