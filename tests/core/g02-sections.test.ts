/* G02: the pages of a section, and where a whole section can land: between two sections, never inside one. */
import { describe, expect, it } from "vitest";
import type { GridPage } from "../../src/core/model/page-grid";
import { movePages, slotAmongOthers } from "../../src/core/model/pages";
import { sectionDrop, sectionPages } from "../../src/core/model/sections";
import type { Page } from "../../src/core/model/types";

const W = 100;
const H = 80;
const GAP = 20;
const BAR = 20;
const COLS = 3;
const WIDE = COLS * (W + GAP) - GAP;

/** Pages a, b, c...; `sections` names the ones a section starts on. */
const make = (names: string, sections: Record<string, string> = {}): Page[] =>
	[...names].map((id) => ({ id, name: `page ${id}`, ...(sections[id] ? { section: sections[id] } : {}), elements: [] }) as unknown as Page);
const ids = (pages: Page[]): string => pages.map((p) => p.id).join("");

/** The pages as they are drawn, three in a row, each section on a row of its own under its bar. */
function grid(pages: Page[]): GridPage[] {
	let col = 0;
	let top = 20;
	return pages.map((p) => {
		let bar = null;
		if (p.section) {
			if (col > 0) top += H + GAP;
			bar = { left: 0, top, right: WIDE, bottom: top + BAR };
			top += BAR + GAP;
			col = 0;
		} else if (col === COLS) {
			col = 0;
			top += H + GAP;
		}
		const left = col++ * (W + GAP);
		return { box: { left, top, right: left + W, bottom: top + H }, bar };
	});
}
const ALL = { top: 0, bottom: 100000 };

/** Numbers that look random and are the same in every run. */
function numbers(seed: number): (below: number) => number {
	let s = seed;
	return (below) => {
		s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff;
		return Math.floor((s / 0x80000000) * below);
	};
}

describe("G02 the pages of a section", () => {
	it("G02 from the page it starts on to the one before the next section, or to the end", () => {
		const pages = make("abcdefg", { c: "One", e: "Two" });
		expect(sectionPages(pages, "c")).toEqual(["c", "d"]);
		expect(sectionPages(pages, "e")).toEqual(["e", "f", "g"]);
	});

	it("G02 one page, the same name twice, a start that is not shown; no section starts there: none", () => {
		const pages = make("abcd", { a: "S", b: "S" });
		Object.assign(pages[1] as Page, { skip: true });
		expect(sectionPages(pages, "a")).toEqual(["a"]);
		expect(sectionPages(pages, "b")).toEqual(["b", "c", "d"]);
		expect(sectionPages(pages, "c")).toEqual([]);
		expect(sectionPages(pages, "x")).toEqual([]);
	});
});

describe("G02 where a section can land", () => {
	/* y:  20 a b c | 120 d | 220 bar e | 260 e f | 360 bar g | 400 g h i | 500 j, the last one ends at 580 */
	const pages = make("abcdefghij", { e: "One", g: "Two" });
	const g = grid(pages);

	it("G02 over a bar, in the middle of the space there, and behind the last page; the line is as wide as a bar", () => {
		expect(sectionDrop(g, 215, ALL)).toEqual({ before: 4, line: { left: 0, top: 208, width: WIDE, height: 4 } });
		expect(sectionDrop(g, 340, ALL)).toEqual({ before: 6, line: { left: 0, top: 348, width: WIDE, height: 4 } });
		expect(sectionDrop(g, 9999, ALL)).toEqual({ before: 10, line: { left: 0, top: 588, width: WIDE, height: 4 } });
	});

	it("G02 from anywhere inside a section it is the nearest of its two ends", () => {
		expect([230, 270, 279, 281, 340, 400, 469, 471, 560].map((y) => sectionDrop(g, y, ALL)?.before)).toEqual([4, 4, 4, 6, 6, 6, 6, 10, 10]);
	});

	it("G02 pages before the first section: there is no place before them, or they would join the section", () => {
		expect([-50, 0, 30, 130].map((y) => sectionDrop(g, y, ALL)?.before)).toEqual([4, 4, 4, 4]);
	});

	it("G02 a deck that begins with a section has a place at the front", () => {
		const first = grid(make("abcd", { a: "One", c: "Two" }));
		expect(sectionDrop(first, 0, ALL)).toEqual({ before: 0, line: { left: 0, top: 14, width: WIDE, height: 4 } });
	});

	it("G02 only places in sight, and the whole line; none in sight: nowhere", () => {
		expect(sectionDrop(g, 300, { top: 270, bottom: 345 })).toBeNull();
		expect(sectionDrop(g, 290, { top: 270, bottom: 352 })?.before).toBe(6);
		expect(sectionDrop(g, 290, { top: 270, bottom: 351 })).toBeNull();
		expect(sectionDrop(g, 560, { top: 360, bottom: 575 })?.before).toBe(6);
		expect(sectionDrop([], 10, ALL)).toBeNull();
	});

	it("G02 half a bar is in sight, or the last page to its very end: the line is moved to the edge", () => {
		expect(sectionDrop(g, 300, { top: 225, bottom: 340 })).toMatchObject({ before: 4, line: { top: 225 } });
		expect(sectionDrop(g, 300, { top: 235, bottom: 340 })).toBeNull();
		expect(sectionDrop(g, 560, { top: 400, bottom: 582 })).toMatchObject({ before: 10, line: { top: 578 } });
	});

	it("G02 at random: every page stays in its section, no section is cut, no name or page is lost or changed", () => {
		const n = numbers(20270102);
		/** What belongs together, as it is drawn: the pages before the first section, then each section with its name. */
		const groups = (list: Page[]): string[] => list.reduce<string[]>((all, p) => {
			if (p.section || !all.length) all.push(`${p.section ?? ""}:`);
			all[all.length - 1] += p.id;
			return all;
		}, []);
		let moved = 0;
		let alone = 0;
		let loose = 0;
		for (let round = 0; round < 4000; round++) {
			const names = "abcdefghijklmnop".slice(0, 1 + n(16));
			const sections: Record<string, string> = {};
			const often = 2 + n(5);
			for (const c of names) if (n(often) === 0) sections[c] = `S${String(n(3))}`;
			const list = make(names, sections);
			for (const p of list) if (n(4) === 0) Object.assign(p, { skip: true });
			const starts = Object.keys(sections);
			const from = starts[n(starts.length || 1)];
			if (from === undefined) continue;
			if (starts.length === 1) alone++;
			const was = new Map(list.map((p) => [p.id, JSON.stringify(p)]));
			const before = groups(list);
			const order = ids(list);
			const mine = sectionPages(list, from);
			const drawn = grid(list);
			const at = sectionDrop(drawn, n((drawn.at(-1)?.box.bottom ?? 0) + 40), ALL);
			expect(at).not.toBeNull();
			const changed = movePages(list, mine, slotAmongOthers(list, mine, at?.before ?? -1));

			const after = groups(list);
			expect([...after].sort(), `${order} ${from} ${String(at?.before)}`).toEqual([...before].sort());
			if (!sections[order[0] as string]) {
				loose++;
				expect(after[0]).toBe(before[0]);
			}
			/* The others keep their order. */
			const mineAs = before.find((s) => s.split(":")[1]?.startsWith(from));
			expect(after.filter((s) => s !== mineAs)).toEqual(before.filter((s) => s !== mineAs));
			expect(list.length).toBe(names.length);
			for (const p of list) expect(JSON.stringify(p)).toBe(was.get(p.id));
			expect(changed).toBe(ids(list) !== order);
			if (changed) moved++;
			if (starts.length === 1) expect(changed).toBe(false);
		}
		expect(Math.min(moved, alone, loose)).toBeGreaterThan(300);
	});
});
