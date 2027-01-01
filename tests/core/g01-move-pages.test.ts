/* G01: moving a set of pages in one go. What it has to give is worked out a second way, page by page with movePage(),
 * on decks made at random. */
import { describe, expect, it } from "vitest";
import { movePage, movePages, pageRows, slotAmongOthers } from "../../src/core/model/pages";
import type { Page } from "../../src/core/model/types";

const make = (names: string, sections: Record<string, string> = {}): Page[] =>
	[...names].map((id) => ({ id, name: `page ${id}`, ...(sections[id] ? { section: sections[id] } : {}), elements: [] }) as unknown as Page);
const ids = (pages: Page[]): string => pages.map((p) => p.id).join("");

/** Numbers that look random and are the same in every run. */
function numbers(seed: number): (below: number) => number {
	let s = seed;
	return (below) => {
		s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff;
		return Math.floor((s / 0x80000000) * below);
	};
}

describe("G01 moving a set of pages", () => {
	it("G01 pages that are apart come to stand together, in the order they had, whatever order they are named in", () => {
		const pages = make("abcdefg");
		expect(movePages(pages, ["f", "b", "d"], 4)).toBe(true);
		expect(ids(pages)).toBe("acegbdf");
		expect(movePages(pages, new Set(["g", "b", "d"]), 1)).toBe(true);
		expect(ids(pages)).toBe("agbdcef");
	});

	it("G01 to the front, and past either end", () => {
		const pages = make("abcde");
		expect(movePages(pages, ["c", "e"], 0)).toBe(true);
		expect(ids(pages)).toBe("ceabd");
		expect(movePages(pages, ["c", "a"], 99)).toBe(true);
		expect(ids(pages)).toBe("ebdca");
		expect(movePages(pages, ["d", "a"], -3)).toBe(true);
		expect(ids(pages)).toBe("daebc");
	});

	it("G01 nothing changes: the place they have, all pages, none, unknown ones", () => {
		const pages = make("abcde");
		expect(movePages(pages, ["b", "c"], 1)).toBe(false);
		expect(movePages(pages, [..."abcde"], 0)).toBe(false);
		expect(movePages(pages, [], 2)).toBe(false);
		expect(movePages(pages, ["x", "y"], 2)).toBe(false);
		expect(ids(pages)).toBe("abcde");
		expect(movePages(pages, ["x", "b"], 3)).toBe(true);
		expect(ids(pages)).toBe("acdbe");
	});

	it("G01 a section's name goes with the page it is on", () => {
		const pages = make("abcdef", { a: "One", d: "Two" });
		movePages(pages, ["b", "d"], 4);
		expect(pageRows(pages).map((r) => (r.kind === "section" ? `[${r.name}]` : r.page.id)).join("")).toBe("[One]acefb[Two]d");
	});

	it("G01 the place among the pages that stay, from the place among all", () => {
		const pages = make("abcdef");
		const at = (moved: string, before: number): number => slotAmongOthers(pages, [...moved], before);
		expect([at("bd", 0), at("bd", 1), at("bd", 2), at("bd", 3), at("bd", 4), at("bd", 6)]).toEqual([0, 1, 1, 2, 2, 4]);
		expect(at("abcdef", 6)).toBe(0);
	});

	it("G01 at random: the same as page by page, no page or section name lost or doubled, no page changed", () => {
		const n = numbers(20270102);
		let moved = 0;
		for (let round = 0; round < 3000; round++) {
			const names = "abcdefghijklmnop".slice(0, 1 + n(16));
			const sections: Record<string, string> = {};
			for (const c of names) if (n(3) === 0) sections[c] = `S${String(n(4))}`;
			const pages = make(names, sections);
			const was = new Map(pages.map((p) => [p.id, JSON.stringify(p)]));
			const before = [...pages];
			const pick = [...names].filter(() => n(2) === 0);
			const slot = n(names.length + 1);

			/* The first goes to its place among all others that stay; each of the next right behind the one before. */
			const oneByOne = [...pages];
			const rest = before.filter((p) => !pick.includes(p.id));
			const next = rest[slot]?.id;
			for (const id of pick) {
				const others = oneByOne.filter((p) => p.id !== id);
				movePage(oneByOne, id, next === undefined ? others.length : others.findIndex((p) => p.id === next));
			}

			const changed = movePages(pages, pick, slot);
			expect(ids(pages), `${names} ${pick.join("")} ${String(slot)}`).toBe(ids(oneByOne));
			expect(changed).toBe(ids(pages) !== ids(before));
			expect(pages.length).toBe(before.length);
			expect(new Set(pages.map((p) => p.id)).size).toBe(before.length);
			for (const p of pages) expect(JSON.stringify(p)).toBe(was.get(p.id));
			expect(pages.flatMap((p) => p.section ?? []).sort()).toEqual(Object.values(sections).sort());
			if (changed) moved++;
		}
		expect(moved).toBeGreaterThan(1000);
	});
});
