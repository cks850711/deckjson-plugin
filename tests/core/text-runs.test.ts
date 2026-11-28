import { describe, expect, it } from "vitest";
import { deleteRange, insertText, mathFold, mergeRuns, runsSplitAt, splitParagraph } from "../../src/core/model/runs";
import { MD_DEF } from "../../src/core/model/text";
import type { Paragraph, Run } from "../../src/core/model/types";

const S = (text: string, extra: Partial<Run> = {}): Run => ({ text, bold: false, italic: false, color: "1A1A1A", sizePt: 18, ...extra });
const texts = (ps: Paragraph[]) => ps.map((p) => p.runs.map((r) => r.text));
/** t2 of the comparison fixture after editing has resolved its styles. */
const t2 = (): Paragraph[] => [
	{ align: "left", runs: [S("First paragraph", { sizePt: 20 })] },
	{ align: "left", runs: [S("Second ", { sizePt: 16 }), S("bold", { sizePt: 16, bold: true }), S(" tail", { sizePt: 16 })] },
];

describe("run helpers", () => {
	it("K13 mergeRuns joins neighbours with the same style and drops empty runs", () => {
		const p: Paragraph = { runs: [S("a"), S(""), S("b"), S("c", { bold: true }), S("d", { bold: true })] };
		mergeRuns(p);
		expect(p.runs).toEqual([S("ab"), S("cd", { bold: true })]);
	});

	it("K13 mergeRuns keeps one empty run with the style of the first run when all are empty", () => {
		const p: Paragraph = { runs: [{ text: "", sizePt: 30 }, S("")] };
		mergeRuns(p);
		expect(p.runs).toEqual([{ text: "", bold: false, italic: false, color: "1A1A1A", sizePt: 30 }]);
	});

	it("K13 runsSplitAt cuts inside a run, never at a boundary, and returns the run that starts at the position", () => {
		const runs = [S("ab"), S("cd")];
		expect(runsSplitAt(runs, 0)).toBe(0);
		expect(runsSplitAt(runs, 2)).toBe(1);
		expect(runs).toHaveLength(2);
		expect(runsSplitAt(runs, 3)).toBe(2);
		expect(runs.map((r) => r.text)).toEqual(["ab", "c", "d"]);
		expect(runsSplitAt(runs, 9)).toBe(3);
	});
});

describe("splitting a paragraph (Enter)", () => {
	it("K13 splits inside a bold run and keeps each half's style", () => {
		const ps = t2();
		expect(splitParagraph(ps, { p: 1, o: 9 })).toEqual({ p: 2, o: 0 });
		expect(texts(ps)).toEqual([["First paragraph"], ["Second ", "bo"], ["ld", " tail"]]);
		expect(ps[2]?.runs[0]?.bold).toBe(true);
		expect(ps[2]?.align).toBe("left");
	});

	it("K13 at the end adds an empty paragraph styled like the last run, with the paragraph options", () => {
		const ps: Paragraph[] = [{ align: "center", spaceAfter: 6, bullet: { type: "bullet", level: 1 }, runs: [S("x", { color: "FF0000" })] }];
		splitParagraph(ps, { p: 0, o: 1 });
		expect(ps[1]).toEqual({ align: "center", spaceAfter: 6, bullet: { type: "bullet", level: 1 }, runs: [S("", { color: "FF0000" })] });
		expect(ps[1]?.bullet).not.toBe(ps[0]?.bullet);
	});

	it("K13 at the start leaves an empty paragraph styled like the first run", () => {
		const ps: Paragraph[] = [{ align: "left", runs: [S("ab", { sizePt: 30 })] }];
		splitParagraph(ps, { p: 0, o: 0 });
		expect(ps).toEqual([
			{ align: "left", runs: [S("", { sizePt: 30 })] },
			{ align: "left", runs: [S("ab", { sizePt: 30 })] },
		]);
	});
});

describe("deleting a range", () => {
	it("K13 removes characters inside one paragraph and merges what is left", () => {
		const ps = t2();
		expect(deleteRange(ps, { p0: 1, o0: 5, p1: 1, o1: 9 })).toEqual({ p: 1, o: 5 });
		expect(texts(ps)[1]).toEqual(["Secon", "ld", " tail"]);
	});

	it("K13 joins two paragraphs: the first keeps its options, the tail keeps its own styles", () => {
		const ps = t2();
		ps[0] = { ...ps[0], align: "right", runs: ps[0]?.runs ?? [] };
		deleteRange(ps, { p0: 0, o0: 6, p1: 1, o1: 3 });
		expect(ps).toHaveLength(1);
		expect(ps[0]?.align).toBe("right");
		expect(ps[0]?.runs).toEqual([S("First ", { sizePt: 20 }), S("ond ", { sizePt: 16 }), S("bold", { sizePt: 16, bold: true }), S(" tail", { sizePt: 16 })]);
	});

	it("K13 deleting everything leaves one empty run styled like the paragraph's first run", () => {
		const ps = t2();
		deleteRange(ps, { p0: 1, o0: 0, p1: 1, o1: 16 });
		expect(ps[1]?.runs).toEqual([S("", { sizePt: 16 })]);
	});

	it("K13 a range over three paragraphs removes the middle one", () => {
		const ps: Paragraph[] = [{ runs: [S("aa")] }, { runs: [S("bb")] }, { runs: [S("cc")] }];
		deleteRange(ps, { p0: 0, o0: 1, p1: 2, o1: 1 });
		expect(texts(ps)).toEqual([["ac"]]);
	});
});

describe("inserting text (paste, no-break characters)", () => {
	it("K13 inserts into the run left of the caret", () => {
		const ps = t2();
		expect(insertText(ps, { p: 1, o: 7 }, "X")).toEqual({ p: 1, o: 8 });
		expect(texts(ps)[1]).toEqual(["Second X", "bold", " tail"]);
		const at0 = t2();
		insertText(at0, { p: 1, o: 0 }, ">");
		expect(texts(at0)[1]).toEqual([">Second ", "bold", " tail"]);
	});

	it("K13 inserts into an empty paragraph with the style of its empty run", () => {
		const ps: Paragraph[] = [{ align: "left", runs: [S("", { sizePt: 40 })] }];
		insertText(ps, { p: 0, o: 0 }, "hi");
		expect(ps[0]?.runs).toEqual([S("hi", { sizePt: 40 })]);
	});

	it("K13 several lines become several paragraphs with the caret paragraph's options; the caret ends after the text", () => {
		const ps: Paragraph[] = [{ align: "center", spaceBefore: 3, runs: [S("Hello world")] }];
		expect(insertText(ps, { p: 0, o: 5 }, " one\ntwo\nthree")).toEqual({ p: 2, o: 5 });
		expect(ps).toEqual([
			{ align: "center", spaceBefore: 3, runs: [S("Hello one")] },
			{ align: "center", spaceBefore: 3, runs: [S("two")] },
			{ align: "center", spaceBefore: 3, runs: [S("three world")] },
		]);
	});

	it("K13 the inserted text joins the run it lands in and takes that run's style", () => {
		const ps: Paragraph[] = [{ align: "left", runs: [{ text: "ab", sizePt: 12, bold: true }, S("cd")] }];
		insertText(ps, { p: 0, o: 2 }, " ");
		expect(ps[0]?.runs).toEqual([{ text: "ab ", sizePt: 12, bold: true }, S("cd")]);
	});
});

describe("equation paragraphs after editing", () => {
	it("K13 mathFold turns a whole $$...$$ paragraph back into an equation and leaves others alone", () => {
		const ps: Paragraph[] = [{ align: "left", runs: [S("$$x^2$$", { sizePt: 24 })] }, { align: "left", runs: [S("a $$b$$")] }];
		mathFold(ps, MD_DEF);
		expect(ps[0]).toEqual({ align: "left", math: true, runs: [S("x^2", { sizePt: 24 })] });
		expect(ps[1]?.math).toBeUndefined();
		const off: Paragraph[] = [{ runs: [S("$$y$$")] }];
		mathFold(off, { ...MD_DEF, syntax: { ...MD_DEF.syntax, math: false } });
		expect(off[0]?.math).toBeUndefined();
	});
});
