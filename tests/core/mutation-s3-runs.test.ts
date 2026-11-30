/* Tests added after the stage 3 mutation run: edges of the run-level text edits. */
import { describe, expect, it } from "vitest";
import { applyRange, deleteRange, insertText, mathFold, panelRun, splitParagraph } from "../../src/core/model/runs";
import { MD_DEF } from "../../src/core/model/text";
import type { Paragraph, Run } from "../../src/core/model/types";

const S = (text: string, extra: Partial<Run> = {}): Run => ({ text, bold: false, italic: false, color: "1A1A1A", sizePt: 18, ...extra });
const texts = (ps: Paragraph[]) => ps.map((p) => p.runs.map((r) => r.text));

describe("formatting a range", () => {
	it("K14 a range over three paragraphs formats the middle one whole", () => {
		const ps: Paragraph[] = [{ align: "left", runs: [S("aaaa")] }, { align: "left", runs: [S("bbbb")] }, { align: "left", runs: [S("cccc")] }];
		applyRange(ps, { p0: 0, o0: 2, p1: 2, o1: 1 }, (r) => {
			r.bold = true;
		});
		expect(ps.map((p) => p.runs.map((r) => [r.text, r.bold]))).toEqual([
			[["aa", false], ["aa", true]],
			[["bbbb", true]],
			[["c", true], ["ccc", false]],
		]);
	});
	it("K14 a paragraph with no runs in the range is skipped without error", () => {
		const ps: Paragraph[] = [{ align: "left", runs: [S("aa")] }, { align: "left", runs: [] }, { align: "left", runs: [S("cc")] }];
		expect(() =>
			applyRange(ps, { p0: 0, o0: 0, p1: 2, o1: 2 }, (r) => {
				r.bold = true;
			}),
		).not.toThrow();
		expect(ps[1]?.runs).toEqual([]);
	});
});

describe("what the panel shows", () => {
	const para = (): Paragraph[] => [{ align: "left", runs: [S("ab"), S("cd", { bold: true })] }];
	it("K14 a range shows the run where it starts, a caret the character before it", () => {
		expect(panelRun(para(), { p0: 0, o0: 2, p1: 0, o1: 4 }).bold).toBe(true);
		expect(panelRun(para(), { p0: 0, o0: 2, p1: 0, o1: 2 }).bold).toBe(false);
		expect(panelRun(para(), { p0: 0, o0: 3, p1: 0, o1: 3 }).bold).toBe(true);
	});
	it("K14 a selection that ends at the same offset in another paragraph is a range, not a caret", () => {
		const two: Paragraph[] = [{ align: "left", runs: [S("ab"), S("cd", { bold: true })] }, { align: "left", runs: [S("efgh")] }];
		expect(panelRun(two, { p0: 0, o0: 2, p1: 1, o1: 2 }).bold).toBe(true);
	});
	it("K14 a caret past the end of the text shows the last run", () => {
		expect(panelRun(para(), { p0: 0, o0: 10, p1: 0, o1: 10 }).bold).toBe(true);
	});
});

describe("Enter, delete and insert", () => {
	it("K13 Enter at a paragraph that does not exist changes nothing", () => {
		const ps: Paragraph[] = [{ align: "left", runs: [S("ab")] }];
		expect(splitParagraph(ps, { p: 3, o: 1 })).toEqual({ p: 3, o: 1 });
		expect(texts(ps)).toEqual([["ab"]]);
	});
	it("K13 Enter copies bullets and spacing to the new paragraph, and only the ones that are set", () => {
		const ps: Paragraph[] = [{ align: "left", bullet: true, spaceBefore: null, runs: [S("abcd")] } as unknown as Paragraph];
		splitParagraph(ps, { p: 0, o: 2 });
		expect(ps[1]).toMatchObject({ align: "left", bullet: true });
		expect("spaceBefore" in (ps[1] ?? {})).toBe(false);
		expect("spaceAfter" in (ps[1] ?? {})).toBe(false);
	});
	it("K13 Enter in a paragraph with no alignment leaves the new one without alignment too", () => {
		const ps: Paragraph[] = [{ runs: [S("abcd")] }];
		splitParagraph(ps, { p: 0, o: 2 });
		expect("align" in (ps[1] ?? {})).toBe(false);
	});
	it("K13 deleting a range that reaches past the last paragraph changes nothing", () => {
		const ps: Paragraph[] = [{ align: "left", runs: [S("ab")] }];
		expect(deleteRange(ps, { p0: 0, o0: 1, p1: 4, o1: 0 })).toEqual({ p: 0, o: 1 });
		expect(deleteRange(ps, { p0: 3, o0: 2, p1: 4, o1: 0 })).toEqual({ p: 3, o: 2 });
		expect(texts(ps)).toEqual([["ab"]]);
	});
	it("K13 deleting from one paragraph to the next removes only the paragraphs in between", () => {
		const ps: Paragraph[] = ["a1", "b2", "c3", "d4"].map((t) => ({ align: "left", runs: [S(t)] }));
		deleteRange(ps, { p0: 1, o0: 1, p1: 2, o1: 1 });
		expect(texts(ps)).toEqual([["a1"], ["b3"], ["d4"]]);
	});
	it("K13 typed text at a paragraph that does not exist changes nothing", () => {
		const ps: Paragraph[] = [{ align: "left", runs: [S("ab")] }];
		expect(insertText(ps, { p: 2, o: 0 }, "x\ny")).toEqual({ p: 2, o: 0 });
		expect(texts(ps)).toEqual([["ab"]]);
	});
	it("K13 pasted lines become paragraphs that carry the options of the paragraph they came from", () => {
		const ps: Paragraph[] = [{ bullet: true, runs: [S("ab")] } as unknown as Paragraph];
		insertText(ps, { p: 0, o: 1 }, "x\ny\nz");
		expect(texts(ps)).toEqual([["ax"], ["y"], ["zb"]]);
		expect(ps.map((p) => p.align)).toEqual([undefined, "left", "left"]);
		expect(ps.map((p) => (p as unknown as { bullet?: boolean }).bullet)).toEqual([true, true, true]);
		expect("spaceAfter" in (ps[1] ?? {})).toBe(false);
	});
});

describe("pasted lines", () => {
	it("K13 a paragraph option that is null is not copied to the pasted paragraphs", () => {
		const ps = [{ align: "left", spaceBefore: null, spaceAfter: 6, runs: [S("ab")] }] as unknown as Paragraph[];
		insertText(ps, { p: 0, o: 1 }, "x\ny\nz");
		expect(ps.map((p) => "spaceBefore" in p)).toEqual([true, false, false]);
		expect(ps.map((p) => (p as unknown as { spaceAfter?: number }).spaceAfter)).toEqual([6, 6, 6]);
	});
});

describe("folding equations back", () => {
	it("K13 an equation whose source happens to be written with dollars stays as it is", () => {
		const ps = [{ align: "left", math: "$$y$$", runs: [S("$$y$$")] }] as unknown as Paragraph[];
		mathFold(ps, MD_DEF);
		expect(ps[0]?.runs[0]?.text).toBe("$$y$$");
	});
});
