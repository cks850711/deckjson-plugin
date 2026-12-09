/* Tests added after the stage 3b mutation run: the format chosen with only a caret (K42). */
import { describe, expect, it } from "vitest";
import { applyCarry, carryPanel, paraText, startCarry, type Carry, type CharFormat } from "../../src/core/model/carry";
import type { Paragraph, Run } from "../../src/core/model/types";

const S = (text: string, extra: Partial<Run> = {}): Run => ({ text, bold: false, italic: false, color: "1A1A1A", sizePt: 18, ...extra });
const P = (...runs: Run[]): Paragraph => ({ align: "left", runs });
const bold: CharFormat = (r) => {
	r.bold = true;
};
const red: CharFormat = (r) => {
	r.color = "FF0000";
};
const carry = (over: Partial<Carry> = {}): Carry => ({ p: 0, o: 2, paras: 1, text: "abcd", fns: [bold], ...over });
const dump = (ps: Paragraph[]) => ps.map((p) => p.runs.map((r) => [r.text, r.bold, r.color]));

describe("paraText and startCarry", () => {
	it("S3b-mut K42 the text of a paragraph that does not exist is empty", () => {
		expect(paraText([P(S("ab"))], 5)).toBe("");
		expect(paraText([P(S("ab"), S("cd"))], 0)).toBe("abcd");
	});

	it("S3b-mut K42 a second format at the same caret is added to the waiting ones", () => {
		const paras = [P(S("abcd"))];
		const first = startCarry(paras, { p: 0, o: 2 }, bold, null);
		expect(first).toMatchObject({ p: 0, o: 2, paras: 1, text: "abcd" });
		const second = startCarry(paras, { p: 0, o: 2 }, red, first);
		expect(second.fns).toEqual([bold, red]);
	});

	it("S3b-mut K42 a caret in another paragraph or at another offset starts over", () => {
		const paras = [P(S("abcd")), P(S("efgh"))];
		const prev = startCarry(paras, { p: 0, o: 2 }, bold, null);
		const otherParagraph = startCarry(paras, { p: 1, o: 2 }, red, prev);
		expect(otherParagraph).toMatchObject({ p: 1, o: 2, text: "efgh" });
		expect(otherParagraph.fns).toEqual([red]);
		const otherOffset = startCarry(paras, { p: 0, o: 3 }, red, prev);
		expect(otherOffset).toMatchObject({ p: 0, o: 3 });
		expect(otherOffset.fns).toEqual([red]);
	});

	it("S3b-mut K42 starting a carry remembers the paragraph count and leaves the paragraphs alone", () => {
		const paras = [P(S("abcd")), P(S("efgh"))];
		const c = startCarry(paras, { p: 1, o: 0 }, bold, null);
		expect(c.paras).toBe(2);
		expect(dump(paras)).toEqual([[["abcd", false, "1A1A1A"]], [["efgh", false, "1A1A1A"]]]);
	});
});

describe("what the panel shows while formats wait", () => {
	it("S3b-mut K42 at the end of a paragraph of two runs the panel shows the waiting format on the left run's style", () => {
		const paras = [P(S("ab"), S("cd", { sizePt: 30 }))];
		const panel = carryPanel(paras, carry({ o: 4, fns: [red] }));
		expect(panel.color).toBe("FF0000");
		expect(panel.sizePt).toBe(30);
		expect(panel.bold).toBe(false);
	});

	it("S3b-mut K42 the format shows on the character that would be typed, not on the one before it", () => {
		const paras = [P(S("abcd"))];
		expect(carryPanel(paras, carry({ o: 2 })).bold).toBe(true);
		expect(carryPanel(paras, carry({ o: 2, fns: [red] })).bold).toBe(false);
	});

	it("S3b-mut K42 the paragraphs are not changed by asking", () => {
		const paras = [P(S("abcd"))];
		carryPanel(paras, carry());
		expect(dump(paras)).toEqual([[["abcd", false, "1A1A1A"]]]);
	});
});

describe("applyCarry", () => {
	it("S3b-mut K42 text typed at the waiting caret takes the formats, in order, and the caret is returned", () => {
		const paras = [P(S("abXYcd"))];
		const caret = { p: 0, o: 4 };
		expect(applyCarry(paras, carry({ fns: [bold, red] }), caret)).toBe(caret);
		expect(dump(paras)).toEqual([
			[
				["ab", false, "1A1A1A"],
				["XY", true, "FF0000"],
				["cd", false, "1A1A1A"],
			],
		]);
	});

	it("S3b-mut K42 no caret means the formats are not used", () => {
		const paras = [P(S("abXcd"))];
		expect(applyCarry(paras, carry(), null)).toBeNull();
		expect(paras[0]?.runs.length).toBe(1);
	});

	it("S3b-mut K42 a different number of paragraphs means the formats are not used", () => {
		const paras = [P(S("abXcd")), P(S("zz"))];
		expect(applyCarry(paras, carry({ paras: 1 }), { p: 0, o: 3 })).toBeNull();
		expect(paras[0]?.runs.length).toBe(1);
	});

	it("S3b-mut K42 a caret in another paragraph means the formats are not used", () => {
		const paras = [P(S("abXcd")), P(S("zz"))];
		expect(applyCarry(paras, carry({ paras: 2 }), { p: 1, o: 3 })).toBeNull();
		expect(paras[0]?.runs.length).toBe(1);
	});

	it("S3b-mut K42 text that did not grow is not styled: nothing typed, or something deleted", () => {
		const same = [P(S("abcd"))];
		expect(applyCarry(same, carry(), { p: 0, o: 2 })).toBeNull();
		expect(same[0]?.runs).toEqual([S("abcd")]);
		const shorter = [P(S("acd"))];
		expect(applyCarry(shorter, carry(), { p: 0, o: 1 })).toBeNull();
		expect(shorter[0]?.runs).toEqual([S("acd")]);
	});

	it("S3b-mut K42 a caret that is not right after the typed text is not used", () => {
		const paras = [P(S("abXYcd"))];
		expect(applyCarry(paras, carry(), { p: 0, o: 3 })).toBeNull();
		expect(applyCarry(paras, carry(), { p: 0, o: 5 })).toBeNull();
		expect(paras[0]?.runs.length).toBe(1);
	});

	it("S3b-mut K42 text that changed before the caret, as well as growing, is not styled", () => {
		const paras = [P(S("xbZcd"))];
		expect(applyCarry(paras, carry(), { p: 0, o: 3 })).toBeNull();
		expect(paras[0]?.runs.length).toBe(1);
	});

	it("S3b-mut K42 text that changed after the caret, as well as growing, is not styled", () => {
		const paras = [P(S("abZce"))];
		expect(applyCarry(paras, carry(), { p: 0, o: 3 })).toBeNull();
		expect(paras[0]?.runs.length).toBe(1);
	});
});
