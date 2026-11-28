import { describe, expect, it } from "vitest";
import { applyRange, panelRun, runOpt, setAllRuns } from "../../src/core/model/runs";
import { formatShortcut } from "../../src/core/model/text-input";
import type { Paragraph, Run } from "../../src/core/model/types";

const S = (text: string, extra: Partial<Run> = {}): Run => ({ text, bold: false, italic: false, color: "1A1A1A", sizePt: 18, ...extra });
const texts = (ps: Paragraph[]) => ps.map((p) => p.runs.map((r) => r.text));
const bold = (r: Run) => {
	r.bold = true;
};
const t2 = (): Paragraph[] => [
	{ align: "left", runs: [S("First paragraph", { sizePt: 20 })] },
	{ align: "left", runs: [S("Second ", { sizePt: 16 }), S("bold", { sizePt: 16, bold: true }), S(" tail", { sizePt: 16 })] },
];

describe("applying a style to a text range", () => {
	it("K14 cuts the run at both ends and styles only the part inside", () => {
		const ps: Paragraph[] = [{ align: "left", runs: [S("Hello world")] }];
		applyRange(ps, { p0: 0, o0: 2, p1: 0, o1: 8 }, bold);
		expect(texts(ps)).toEqual([["He", "llo wo", "rld"]]);
		expect(ps[0]?.runs.map((r) => r.bold)).toEqual([false, true, false]);
	});

	it("K14 a range on run boundaries cuts nothing and neighbours with the same style merge again", () => {
		const ps = t2();
		applyRange(ps, { p0: 1, o0: 0, p1: 1, o1: 7 }, bold);
		expect(texts(ps)[1]).toEqual(["Second bold", " tail"]);
		applyRange(ps, { p0: 1, o0: 7, p1: 1, o1: 11 }, (r) => {
			r.bold = false;
		});
		expect(texts(ps)[1]).toEqual(["Second ", "bold tail"]);
		expect(ps[1]?.runs.map((r) => r.bold)).toEqual([true, false]);
	});

	it("K14 a range over two paragraphs styles the end of the first and the start of the second", () => {
		const ps = t2();
		applyRange(ps, { p0: 0, o0: 6, p1: 1, o1: 3 }, (r) => {
			r.italic = true;
		});
		expect(texts(ps)).toEqual([["First ", "paragraph"], ["Sec", "ond ", "bold", " tail"]]);
		expect(ps[0]?.runs.map((r) => r.italic)).toEqual([false, true]);
		expect(ps[1]?.runs.map((r) => r.italic)).toEqual([true, false, false, false]);
	});

	it("K14 an empty paragraph inside the range is styled on its empty run, and the paragraph is passed to fn", () => {
		const ps: Paragraph[] = [{ align: "left", runs: [S("a")] }, { align: "left", runs: [S("")] }, { align: "left", runs: [S("b")] }];
		const seen: boolean[] = [];
		applyRange(ps, { p0: 0, o0: 0, p1: 2, o1: 1 }, (r, p) => {
			r.bold = true;
			seen.push(p === ps[1]);
		});
		expect(ps[1]?.runs).toEqual([S("", { bold: true })]);
		expect(seen).toEqual([false, true, false]);
	});

	it("K14 skips paragraphs that do not exist and does nothing for a selection past the end", () => {
		const ps = t2();
		applyRange(ps, { p0: 5, o0: 0, p1: 6, o1: 2 }, bold);
		expect(ps).toEqual(t2());
	});

	it("K14 setAllRuns styles every run of every paragraph", () => {
		const ps = t2();
		setAllRuns(ps, bold);
		expect(ps.flatMap((p) => p.runs.map((r) => r.bold))).toEqual([true, true, true, true]);
	});

	it("K14 runOpt sets a flag, and deletes the key when the value is undefined", () => {
		const r = S("x");
		runOpt("underline", true)(r);
		expect(r.underline).toBe(true);
		runOpt("underline", undefined)(r);
		expect("underline" in r).toBe(false);
	});
});

describe("the style the panel shows", () => {
	const ps = (): Paragraph[] => [{ align: "center", runs: [S("Second ", { sizePt: 16 }), S("bold", { sizePt: 16, bold: true, underline: true, color: "E63946" }), S(" tail", { sizePt: 16 })] }];

	it("K14 a range shows the run where it starts", () => {
		expect(panelRun(ps(), { p0: 0, o0: 7, p1: 0, o1: 9 })).toMatchObject({ bold: true, underline: true, color: "E63946", sizePt: 16, align: "center" });
		expect(panelRun(ps(), { p0: 0, o0: 0, p1: 0, o1: 9 })).toMatchObject({ bold: false, underline: false, color: "1A1A1A" });
	});

	it("K14 a caret shows the run left of it, the last run at the end of the paragraph, the first at the start", () => {
		expect(panelRun(ps(), { p0: 0, o0: 8, p1: 0, o1: 8 })).toMatchObject({ bold: true });
		expect(panelRun(ps(), { p0: 0, o0: 7, p1: 0, o1: 7 })).toMatchObject({ bold: false });
		expect(panelRun(ps(), { p0: 0, o0: 12, p1: 0, o1: 12 })).toMatchObject({ bold: false, sizePt: 16 });
		expect(panelRun(ps(), { p0: 0, o0: 0, p1: 0, o1: 0 })).toMatchObject({ bold: false });
	});

	it("K14 without a selection it shows the first run of the first paragraph, with the defaults filled in", () => {
		expect(panelRun([{ runs: [{ text: "x" }] }], null)).toEqual({ bold: false, italic: false, underline: false, color: "1A1A1A", sizePt: 18, align: "left" });
		expect(panelRun([], null)).toMatchObject({ sizePt: 18 });
	});
});

describe("the bold and italic shortcuts", () => {
	const key = (k: string, code: string, mods: Partial<{ shiftKey: boolean; metaKey: boolean; ctrlKey: boolean; altKey: boolean }>) => ({ key: k, code, shiftKey: false, metaKey: false, ctrlKey: false, altKey: false, ...mods });

	it("K01 Cmd or Ctrl + B is bold and + I is italic", () => {
		for (const mod of [{ metaKey: true }, { ctrlKey: true }]) {
			expect(formatShortcut(key("b", "KeyB", mod))).toBe("bold");
			expect(formatShortcut(key("i", "KeyI", mod))).toBe("italic");
		}
	});

	it("K01 an upper-case key (Caps Lock) counts, and the physical key counts on a layout that types other letters", () => {
		expect(formatShortcut(key("B", "KeyB", { metaKey: true }))).toBe("bold");
		expect(formatShortcut(key("ㄖ", "KeyI", { metaKey: true }))).toBe("italic");
		expect(formatShortcut(key("b", "", { ctrlKey: true }))).toBe("bold");
	});

	it("K01 the typed letter wins over the physical key when it is a Latin letter (Dvorak)", () => {
		expect(formatShortcut(key("b", "KeyN", { metaKey: true }))).toBe("bold");
		expect(formatShortcut(key("x", "KeyB", { metaKey: true }))).toBeNull();
	});

	it("K01 needs Cmd or Ctrl, and not Shift or Alt", () => {
		expect(formatShortcut(key("b", "KeyB", {}))).toBeNull();
		expect(formatShortcut(key("b", "KeyB", { metaKey: true, shiftKey: true }))).toBeNull();
		expect(formatShortcut(key("i", "KeyI", { ctrlKey: true, altKey: true }))).toBeNull();
		expect(formatShortcut(key("u", "KeyU", { metaKey: true }))).toBeNull();
	});
});
