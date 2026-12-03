import { describe, expect, it } from "vitest";
import { clearFormat, highlightToggle, patchCellRuns, probeRun } from "../../src/core/model/cell-text";
import { MD_DEF } from "../../src/core/model/text";
import { cellRuns, defCell } from "../../src/core/model/table";
import { supSub, toggleRun } from "../../src/core/model/text-props";
import type { TableCell } from "../../src/core/model/types";

const cell = (extra: Record<string, unknown> = {}): TableCell => ({ ...defCell(), ...extra });
const texts = (c: TableCell): string[] => cellRuns(c).map((r) => r.text);
const md = MD_DEF;

describe("K21 reading the style at a selection", () => {
	it("K21 the style of a selection is the style of the run its first character is in", () => {
		const c = cell({ text: "ab cd", runs: [{ text: "ab" }, { text: " cd", bold: true }] });
		expect(probeRun(c, { o0: 0, o1: 5 })?.bold).toBe(false);
		expect(probeRun(c, { o0: 2, o1: 5 })?.bold).toBe(true);
		expect(probeRun(c, { o0: 4, o1: 5 })?.bold).toBe(true);
	});

	it("K21 a caret, or no selection, has no style of its own", () => {
		const c = cell({ text: "abc" });
		expect(probeRun(c, null)).toBeNull();
		expect(probeRun(c, { o0: 2, o1: 2 })).toBeNull();
	});
});

describe("K21 formats on the selected characters", () => {
	it("K21 superscript touches only the selected characters and the cell goes back to flat when it is taken off", () => {
		const c = cell({ text: "E=mc2" });
		patchCellRuns(c, { o0: 4, o1: 5 }, md, toggleRun("sup", true));
		expect(c.runs).toEqual([{ text: "E=mc" }, { text: "2", sup: true }]);
		expect(c.text).toBe("E=mc2");
		patchCellRuns(c, { o0: 4, o1: 5 }, md, toggleRun("sup", false));
		expect(c.runs).toBeUndefined();
		expect(c.text).toBe("E=mc2");
	});

	it("K21 subscript takes over from superscript on the same characters", () => {
		const c = cell({ text: "x2", runs: [{ text: "x" }, { text: "2", sup: true }] });
		patchCellRuns(c, { o0: 1, o1: 2 }, md, supSub("sub", true));
		expect(c.runs).toEqual([{ text: "x" }, { text: "2", sub: true }]);
	});

	it("K21 underline, strikethrough and highlight pile up on one selection", () => {
		const c = cell({ text: "abcdef" });
		patchCellRuns(c, { o0: 2, o1: 4 }, md, toggleRun("underline", true));
		patchCellRuns(c, { o0: 2, o1: 4 }, md, toggleRun("strike", true));
		patchCellRuns(c, { o0: 2, o1: 4 }, md, highlightToggle(true));
		expect(c.runs).toEqual([{ text: "ab" }, { text: "cd", underline: true, strike: true, highlight: "FFFF00" }, { text: "ef" }]);
		patchCellRuns(c, { o0: 2, o1: 4 }, md, highlightToggle(false));
		expect(c.runs?.[1]).toEqual({ text: "cd", underline: true, strike: true });
	});

	it("K21 clear format takes every run style off the selection and leaves the rest alone", () => {
		const c = cell({ text: "undermark plain", runs: [{ text: "under", underline: true, bold: true }, { text: "mark", highlight: "FFFF00", sizePt: 20, color: "C00000" }, { text: " plain" }] });
		patchCellRuns(c, { o0: 2, o1: 7 }, md, clearFormat);
		expect(texts(c).join("")).toBe("undermark plain");
		const at = (o: number) => probeRun(c, { o0: o, o1: o + 1 });
		expect(at(0)).toMatchObject({ underline: true, bold: true });
		expect(at(3)).toMatchObject({ bold: false, sizePt: 12, color: "1A1A1A" });
		expect(at(3)?.underline).toBeUndefined();
		expect(at(7)).toMatchObject({ highlight: "FFFF00", sizePt: 20 });
	});

	it("K21 clear format over everything makes the cell flat again", () => {
		const c = cell({ text: "ab", runs: [{ text: "a", underline: true }, { text: "b", highlight: "FFFF00" }] });
		patchCellRuns(c, { o0: 0, o1: 2 }, md, clearFormat);
		expect(c.runs).toBeUndefined();
	});

	it("K21 bold off on part of a bold cell is a run that says bold is false", () => {
		const c = cell({ text: "abcdef", bold: true });
		patchCellRuns(c, { o0: 0, o1: 3 }, md, toggleRun("bold", false));
		expect(c.runs).toEqual([{ text: "abc", bold: false }, { text: "def" }]);
		expect(c.bold).toBe(true);
	});

	it("K21 a selection past the end of the text is cut to it", () => {
		const c = cell({ text: "abc" });
		patchCellRuns(c, { o0: 1, o1: 99 }, md, toggleRun("bold", true));
		expect(c.runs).toEqual([{ text: "a" }, { text: "bc", bold: true }]);
	});
});
