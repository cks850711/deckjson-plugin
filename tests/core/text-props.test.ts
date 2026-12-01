import { describe, expect, it } from "vitest";
import { applyRange, panelRun, setAllRuns } from "../../src/core/model/runs";
import {
	GLOW_DEFAULT,
	NUM_FIELDS,
	OUTLINE_DEFAULT,
	bulletOf,
	fieldValue,
	fittedSize,
	fontFaceValue,
	lineSpacingValue,
	overflows,
	shiftBullet,
	supSub,
	toggleRun,
} from "../../src/core/model/text-props";
import type { Paragraph, Run } from "../../src/core/model/types";

const S = (text: string, extra: Partial<Run> = {}): Run => ({ text, bold: false, italic: false, color: "1A1A1A", sizePt: 18, ...extra });
const para = (): Paragraph[] => [{ align: "left", runs: [S("H"), S("2"), S("O")] }];

describe("superscript and subscript", () => {
	it("K15 superscript on the selected characters only, and the neighbours are left alone", () => {
		const ps: Paragraph[] = [{ align: "left", runs: [S("E=mc2")] }];
		applyRange(ps, { p0: 0, o0: 4, p1: 0, o1: 5 }, toggleRun("sup", true));
		expect(ps[0]?.runs.map((r) => [r.text, r.sup])).toEqual([["E=mc", undefined], ["2", true]]);
	});

	it("K15 subscript on the whole box when nothing is selected", () => {
		const ps = para();
		setAllRuns(ps, toggleRun("sub", true));
		expect(ps[0]?.runs.every((r) => r.sub === true)).toBe(true);
	});

	it("K15 superscript and subscript exclude each other", () => {
		const r = S("x", { sup: true });
		toggleRun("sub", true)(r);
		expect(r.sub).toBe(true);
		expect("sup" in r).toBe(false);
		toggleRun("sup", true)(r);
		expect(r.sup).toBe(true);
		expect("sub" in r).toBe(false);
	});

	it("K15 pressing it again removes the key and leaves no false value behind", () => {
		const r = S("x", { sub: true });
		supSub("sub", false)(r);
		expect("sub" in r).toBe(false);
		expect("sup" in r).toBe(false);
		const other = S("y", { sup: true });
		supSub("sub", false)(other);
		expect(other.sup).toBe(true);
	});

	it("K15 the panel shows superscript and subscript of the run at the selection, nothing when there is none", () => {
		const ps: Paragraph[] = [{ align: "left", runs: [S("a"), S("b", { sup: true })] }];
		expect(panelRun(ps, { p0: 0, o0: 1, p1: 0, o1: 2 }).sup).toBe(true);
		expect(panelRun(ps, { p0: 0, o0: 0, p1: 0, o1: 1 })).not.toHaveProperty("sup");
	});

	it("K15 the other toggles: bold and italic are set to the value, underline and strike are removed when off", () => {
		const r = S("x");
		toggleRun("bold", true)(r);
		toggleRun("strike", true)(r);
		toggleRun("underline", true)(r);
		expect(r).toMatchObject({ bold: true, strike: true, underline: true });
		toggleRun("bold", false)(r);
		toggleRun("strike", false)(r);
		expect(r.bold).toBe(false);
		expect("strike" in r).toBe(false);
	});
});

describe("limits of the numeric fields", () => {
	it("K15 inset, space before and space after are held to 0 to 72", () => {
		for (const spec of [NUM_FIELDS.inset, NUM_FIELDS.spaceBefore, NUM_FIELDS.spaceAfter]) {
			expect(fieldValue("-4", spec)).toBe(0);
			expect(fieldValue("30", spec)).toBe(30);
			expect(fieldValue("99", spec)).toBe(72);
		}
	});

	it("K15 character spacing is held to -5 to 30", () => {
		expect(fieldValue("-9", NUM_FIELDS.charSpacing)).toBe(-5);
		expect(fieldValue("-2.5", NUM_FIELDS.charSpacing)).toBe(-2.5);
		expect(fieldValue("31", NUM_FIELDS.charSpacing)).toBe(30);
	});

	it("K15 outline width is held to 0.25 to 8 and glow radius to 1 to 50", () => {
		expect(fieldValue("0.1", NUM_FIELDS.outlineWidth)).toBe(0.25);
		expect(fieldValue("12", NUM_FIELDS.outlineWidth)).toBe(8);
		expect(fieldValue("0", NUM_FIELDS.glowSize)).toBe(1);
		expect(fieldValue("80", NUM_FIELDS.glowSize)).toBe(50);
		expect(fieldValue("14", NUM_FIELDS.glowSize)).toBe(14);
	});

	it("K15 text that is not a number counts as 0 before the limits", () => {
		expect(fieldValue("", NUM_FIELDS.charSpacing)).toBe(0);
		expect(fieldValue("abc", NUM_FIELDS.inset)).toBe(0);
		expect(fieldValue("", NUM_FIELDS.outlineWidth)).toBe(0.25);
	});

	it("K15 line spacing has no limits: 8 and 0.1 are written as typed", () => {
		expect(NUM_FIELDS.lineSpacing).not.toHaveProperty("min");
		expect(NUM_FIELDS.lineSpacing).not.toHaveProperty("max");
		expect(fieldValue("8", NUM_FIELDS.lineSpacing)).toBe(8);
		expect(fieldValue("0.1", NUM_FIELDS.lineSpacing)).toBe(0.1);
		expect(lineSpacingValue("8")).toBe(8);
		expect(lineSpacingValue("0.1")).toBe(0.1);
	});

	it("K15 line spacing equal to the default 1.2 is not written, and neither is nothing, zero or a negative number", () => {
		expect(lineSpacingValue("1.2")).toBeUndefined();
		expect(lineSpacingValue("1.20")).toBeUndefined();
		expect(lineSpacingValue("")).toBeUndefined();
		expect(lineSpacingValue("0")).toBeUndefined();
		expect(lineSpacingValue("-2")).toBeUndefined();
		expect(lineSpacingValue("1.5")).toBe(1.5);
	});

	it("K15 an empty font name means the deck's fonts; spaces around a name are dropped", () => {
		expect(fontFaceValue("  ")).toBeUndefined();
		expect(fontFaceValue(" Georgia ")).toBe("Georgia");
	});
});

describe("lists and indent levels", () => {
	it("K15 a list button keeps the indent level the panel shows, none removes the bullet", () => {
		expect(bulletOf("bullet", undefined)).toEqual({ type: "bullet", level: 0 });
		expect(bulletOf("number", { type: "bullet", level: 3 })).toEqual({ type: "number", level: 3 });
		expect(bulletOf("none", { type: "bullet", level: 3 })).toBeUndefined();
	});

	it("K15 the indent level goes from 0 to 8 and no further either way", () => {
		let b = { type: "bullet" as const, level: 0 };
		expect(shiftBullet(b, "out").level).toBe(0);
		for (let i = 0; i < 12; i++) b = shiftBullet(b, "in") as typeof b;
		expect(b.level).toBe(8);
		expect(shiftBullet(b, "out").level).toBe(7);
	});

	it("K15 changing the level keeps the rest of the bullet (type, symbol, first number)", () => {
		expect(shiftBullet({ type: "number", level: 1, startAt: 4 }, "in")).toEqual({ type: "number", level: 2, startAt: 4 });
	});
});

describe("outline and glow", () => {
	it("K15 switching outline or glow on writes the defaults", () => {
		expect(OUTLINE_DEFAULT).toEqual({ size: 1, color: "FFFFFF" });
		expect(GLOW_DEFAULT).toEqual({ size: 8, color: "FFFF00", opacity: 0.6 });
	});

	it("K15 the panel shows the outline, glow, highlight, spacing and font of the run at the selection, and the paragraph's spacing and bullet", () => {
		const ps: Paragraph[] = [{ align: "left", spaceBefore: 6, bullet: { type: "bullet", level: 1 }, runs: [S("a", { outline: { size: 2, color: "112233" }, glow: { ...GLOW_DEFAULT }, highlight: "FFFF00", charSpacing: 2, fontFace: "Georgia", strike: true })] }];
		expect(panelRun(ps, null)).toMatchObject({ outline: { size: 2, color: "112233" }, glow: GLOW_DEFAULT, highlight: "FFFF00", charSpacing: 2, fontFace: "Georgia", strike: true, spaceBefore: 6, bullet: { type: "bullet", level: 1 } });
	});
});

describe("overflow and fit to text", () => {
	it("K15 horizontal text overflows when its height exceeds the box by more than 2 px", () => {
		expect(overflows(false, { w: 500, h: 102 }, { w: 100, h: 100 })).toBe(false);
		expect(overflows(false, { w: 500, h: 103 }, { w: 100, h: 100 })).toBe(true);
	});

	it("K15 vertical text overflows by its width, not its height", () => {
		expect(overflows(true, { w: 103, h: 50 }, { w: 100, h: 100 })).toBe(true);
		expect(overflows(true, { w: 102, h: 500 }, { w: 100, h: 100 })).toBe(false);
		expect(overflows(false, { w: 500, h: 50 }, { w: 100, h: 100 })).toBe(false);
	});

	it("K15 fitting takes the height for horizontal text and the width for vertical text, and never goes below 4 px", () => {
		expect(fittedSize(false, { w: 300, h: 80 }, { w: 999, h: 55 })).toEqual({ w: 300, h: 55 });
		expect(fittedSize(true, { w: 300, h: 80 }, { w: 40, h: 999 })).toEqual({ w: 40, h: 80 });
		expect(fittedSize(false, { w: 300, h: 80 }, { w: 0, h: 1 })).toEqual({ w: 300, h: 4 });
		expect(fittedSize(true, { w: 300, h: 80 }, { w: 2, h: 0 })).toEqual({ w: 4, h: 80 });
	});
});
