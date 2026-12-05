import { describe, expect, it } from "vitest";
import { breakHits, breakScan, breakTexts, BREAK_RULES } from "../../src/core/model/break-lint";

/* K31: the writing that a line break can split ("2 GHz", "F-42%", "2–18", "x > 5"). The rules and
   the scan are the same ones the reference editor uses; only a hint is raised, nothing is changed. */

const text = (id: string, ...runs: string[]) => ({ id, type: "text", x: 0, y: 0, w: 100, h: 50, paras: [{ runs: runs.map((t) => ({ text: t })) }] });
const flat = (texts: string[]) => breakHits(texts).flatMap((h) => h.hits);

describe("K31 which writings are reported", () => {
	it("K31 a number and a unit with an ordinary space are reported", () => {
		expect(flat(["Clock 2 GHz now"])).toEqual(["2 GHz"]);
		expect(flat(["3.5 mm and 40 %"])).toEqual(["3.5 mm", "40 %"]);
	});
	it("K31 a letter, a hyphen and a number are reported", () => {
		expect(flat(["Grade F-42% here"])).toEqual(["F-42%"]);
		expect(flat(["Model C-316"])).toEqual(["C-316"]);
	});
	it("K31 a numeric range with a dash is reported", () => {
		expect(flat(["Range 2–18 GHz"])).toContain("2–18");
		expect(flat(["10 ~ 20"])).toEqual(["10 ~ 20"]);
	});
	it("K31 a comparison sign between spaces is reported", () => {
		expect(flat(["when x > 5 holds"])).toEqual(["x > 5"]);
		expect(flat(["T ≤ −40"])).toEqual(["T ≤ −40"]);
	});
	it("K31 a no-break space or a non-breaking hyphen is not reported", () => {
		expect(flat(["2 GHz"])).toEqual([]);
		expect(flat(["F‑42%"])).toEqual([]);
		expect(flat(["x > 5"])).toEqual([]);
	});
	it("K31 a unit that only starts like a listed one is not reported", () => {
		expect(flat(["2 GHzz", "5 mmx"])).toEqual([]);
		expect(flat(["no numbers here, just words and a - dash"])).toEqual([]);
	});
	it("K31 the same fragment is listed once, and every hit says which rule found it", () => {
		const hits = breakHits(["2 GHz", "again 2 GHz"]);
		expect(hits).toHaveLength(1);
		expect(hits[0]?.hits).toEqual(["2 GHz"]);
		expect(BREAK_RULES[hits[0]?.rule ?? -1]?.why).toMatch(/no-break space/);
	});
	it("K31 a regular expression kept in the rule table does not remember where the last search ended", () => {
		expect(flat(["2 GHz"])).toEqual(["2 GHz"]);
		expect(flat(["2 GHz"])).toEqual(["2 GHz"]);
	});
});

describe("K31 which text of an element is read", () => {
	it("K31 the paragraphs of a text box and of a shape are read", () => {
		expect(breakTexts(text("a", "2 ", "GHz"))).toEqual(["2 GHz"]);
		expect(breakTexts({ id: "s", type: "shape", shape: "rect", paras: [{ runs: [{ text: "7 kg" }] }] })).toEqual(["7 kg"]);
	});
	it("K31 a hidden element and an element without text are not read", () => {
		expect(breakTexts({ ...text("a", "2 GHz"), hidden: true })).toEqual([]);
		expect(breakTexts({ id: "i", type: "image" })).toEqual([]);
		expect(breakTexts(null)).toEqual([]);
	});
	it("K31 an equation paragraph is not read", () => {
		const el = { id: "m", type: "text", paras: [{ math: true, runs: [{ text: "x-1" }] }, { md: "$$a-1$$" }, { runs: [{ text: "ok 2 GHz" }] }] };
		expect(breakTexts(el)).toEqual(["ok 2 GHz"]);
	});
	it("K31 the cells of a table are read and covered cells are skipped", () => {
		const el = { id: "t", type: "table", cells: [[{ runs: [{ text: "5 V" }] }, { covered: true, runs: [{ text: "9 V" }] }], [{ text: "10 mA" }, { md: "A-1" }]] };
		expect(breakTexts(el)).toEqual(["5 V", "10 mA", "A-1"]);
	});
	it("K31 odd data does not throw", () => {
		expect(() => breakTexts({ id: "x", type: "table", cells: [null, [null, 3, { runs: "no" }]] })).not.toThrow();
		expect(() => breakTexts({ id: "x", type: "text", paras: [null, { runs: [null, { text: null }] }] })).not.toThrow();
	});
});

describe("K31 scanning a whole deck", () => {
	const deck = {
		master: { on: true, elements: [text("m1", "Footer 5 V")] },
		pages: [
			{ id: "p1", elements: [text("a", "plain"), text("b", "2 GHz and F-42%")] },
			{ id: "p2", elements: [text("c", "x > 5"), { ...text("d", "9 mm"), hidden: true }] },
		],
	};
	it("K31 the result lists the master first, then the pages in order, each element with its fragments", () => {
		expect(breakScan(deck)).toEqual([
			{ page: "master", id: "m1", hits: ["5 V"] },
			{ page: "p1", id: "b", hits: ["2 GHz", "F-42%"] },
			{ page: "p2", id: "c", hits: ["x > 5"] },
		]);
	});
	it("K31 the master is skipped while it is off", () => {
		expect(breakScan({ ...deck, master: { on: false, elements: [text("m1", "Footer 5 V")] } }).map((r) => r.id)).toEqual(["b", "c"]);
	});
	it("K31 notes are not read, a deck with nothing to report gives an empty list", () => {
		expect(breakScan({ pages: [{ id: "p", notes: "2 GHz", elements: [text("a", "fine")] }] })).toEqual([]);
		expect(breakScan(null)).toEqual([]);
		expect(breakScan({})).toEqual([]);
	});
});
