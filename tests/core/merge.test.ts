import { describe, expect, it } from "vitest";
import { checkIncoming, mergePlan } from "../../src/core/model/merge";
import { normalizeDeck } from "../../src/core/model/normalize";
import type { Deck } from "../../src/core/model/types";
import { randomId } from "../../src/core/model/util";

const text = (id: string, extra: object = {}) => ({ id, type: "text", x: 10, y: 10, w: 100, h: 30, paras: [{ runs: [{ text: id }] }], ...extra });
const deck = (extra: object = {}): Deck => normalizeDeck({ format: "deckjson", version: 1, title: "mine", lang: "zh-TW", pages: [{ id: "p1", elements: [text("t1")] }, { id: "p2", section: "Part B", elements: [text("t2")] }], ...extra }).deck;
const incoming = (pages: object[], extra: object = {}): Deck => normalizeDeck({ format: "deckjson", version: 1, title: "theirs", lang: "en", pages, ...extra }).deck;
const pages = (raw: unknown): { id: string; section?: string; elements: { id: string }[] }[] => (raw as { pages: never[] }).pages;
const seq = (): ((prefix: string) => string) => {
	let n = 0;
	return (prefix) => `${prefix}${String(++n)}`;
};

describe("K39 merging another deck plans the pages after the current one", () => {
	it("K39 the pages go right after the page at the index and the first of them is the one to open", () => {
		const plan = mergePlan(deck(), incoming([{ id: "a", elements: [] }, { id: "b", elements: [] }]), 0, seq());
		const ids = pages(plan.raw).map((p) => p.id);
		expect(ids).toHaveLength(4);
		expect(ids[0]).toBe("p1");
		expect(ids[1]).toBe(plan.firstId);
		expect(ids[3]).toBe("p2");
		expect(plan.count).toBe(2);
	});

	it("K39 on the last page they go to the end", () => {
		const plan = mergePlan(deck(), incoming([{ id: "a", elements: [] }]), 1, seq());
		expect(pages(plan.raw).map((p) => p.id)).toEqual(["p1", "p2", plan.firstId]);
	});

	it("K39 every merged page gets a new id, also when the other deck uses the ids this deck has", () => {
		const plan = mergePlan(deck(), incoming([{ id: "p1", elements: [] }, { id: "p2", elements: [] }]), 0, seq());
		const ids = pages(plan.raw).map((p) => p.id);
		expect(new Set(ids).size).toBe(4);
		expect(ids[0]).toBe("p1");
		expect(ids[3]).toBe("p2");
	});

	it("K39 a new id that is taken is not used: the generator is asked again until the id is free", () => {
		const answers = ["p1", "p1", "p2", "fresh1", "fresh2"];
		const plan = mergePlan(deck(), incoming([{ id: "a", elements: [] }, { id: "b", elements: [] }]), 0, () => answers.shift() ?? randomId("p"));
		expect(pages(plan.raw).map((p) => p.id)).toEqual(["p1", "fresh1", "fresh2", "p2"]);
	});

	it("K39 the pages keep their colour, notes, section, skip, no-master flag, transition and name", () => {
		const other = incoming([{ id: "a", name: "in-one", bg: "E7F5FF", notes: "hello", section: "Merged A", skip: true, noMaster: true, transition: { type: "push" }, elements: [] }]);
		const page = pages(mergePlan(deck(), other, 0, seq()).raw)[1] as unknown as Record<string, unknown>;
		expect(page).toMatchObject({ name: "in-one", bg: "E7F5FF", notes: "hello", section: "Merged A", skip: true, noMaster: true });
		expect((page.transition as { type: string }).type).toBe("push");
	});

	it("K39 element ids stay as they are, also when they are the ids of another page of this deck", () => {
		const plan = mergePlan(deck(), incoming([{ id: "a", elements: [text("t1"), text("t2")] }]), 0, seq());
		expect(pages(plan.raw)[1]?.elements.map((e) => e.id)).toEqual(["t1", "t2"]);
	});

	it("K39 the other deck's master, title, language and size are not merged", () => {
		const other = incoming([{ id: "a", elements: [] }], { master: { on: true, elements: [text("mm")] }, stage: { w: 960, h: 540 } });
		const plan = mergePlan(deck(), other, 0, seq());
		const raw = plan.raw as unknown as Deck;
		expect(raw.master).toBeUndefined();
		expect(raw.title).toBe("mine");
		expect(raw.lang).toBe("zh-TW");
		expect(raw.stage).toEqual(deck().stage);
	});

	it("K39 a section name that this deck already has gets the suffix, the pages that were there keep their names", () => {
		const other = incoming([{ id: "a", section: "Part B", elements: [] }, { id: "b", section: "Other", elements: [] }]);
		const out = pages(mergePlan(deck(), other, 0, seq()).raw);
		expect(out.map((p) => p.section)).toEqual([undefined, "Part B (2)", "Other", "Part B"]);
	});

	it("K39 the suffix goes on counting: a name taken as Part B (2) becomes Part B (3), and merging twice keeps every name apart", () => {
		const d = deck();
		const one = pages(mergePlan(d, incoming([{ id: "a", section: "Part B", elements: [] }]), 0, seq()).raw);
		const second = { ...d, pages: one } as unknown as Deck;
		const two = pages(mergePlan(second, incoming([{ id: "a", section: "Part B", elements: [] }]), 0, seq()).raw);
		expect(two.map((p) => p.section)).toEqual([undefined, "Part B (3)", "Part B (2)", "Part B"]);
	});

	it("K39 a merged page after a section keeps no section of its own and joins that section", () => {
		const out = pages(mergePlan(deck(), incoming([{ id: "a", elements: [] }]), 1, seq()).raw);
		expect(out[2]?.section).toBeUndefined();
	});

	it("K39 after normalizing, an element id that a master element of this deck has is a new id and the others stay", () => {
		const d = deck({ master: { on: true, elements: [text("m1")] } });
		const plan = mergePlan(d, incoming([{ id: "a", elements: [text("m1"), text("keep")] }]), 0, seq());
		const next = normalizeDeck(plan.raw).deck;
		const ids = next.pages[1]?.elements.map((e) => e.id) ?? [];
		expect(ids[1]).toBe("keep");
		expect(ids[0]).not.toBe("m1");
		expect(next.master?.elements.map((e) => e.id)).toEqual(["m1"]);
	});

	it("K39 an id used twice on one merged page is made new for the second one", () => {
		const plan = mergePlan(deck(), incoming([{ id: "a", elements: [text("dup"), text("dup")] }]), 0, seq());
		const ids = pages(normalizeDeck(plan.raw).deck)[1]?.elements.map((e) => e.id) ?? [];
		expect(ids[0]).toBe("dup");
		expect(ids[1]).not.toBe("dup");
	});

	it("K39 neither deck is changed by planning", () => {
		const mine = deck();
		const other = incoming([{ id: "p1", section: "Part B", elements: [text("t1")] }]);
		const before = JSON.stringify([mine, other]);
		mergePlan(mine, other, 0, seq());
		expect(JSON.stringify([mine, other])).toBe(before);
	});

	it("K39 a link that could run something is taken off the merged pages and a safe one stays", () => {
		const bad = text("l1", { link: { url: "javascript:alert(1)" } });
		const good = text("l2", { link: { url: "https://example.com" } });
		const runLink = text("l3", { paras: [{ runs: [{ text: "x", link: { url: "data:text/html,<b>" } }] }] });
		const plan = mergePlan(deck(), incoming([{ id: "a", elements: [bad, good, runLink] }]), 0, seq());
		const els = pages(plan.raw)[1]?.elements as unknown as Record<string, unknown>[];
		expect(els[0]?.link).toBeUndefined();
		expect(els[1]?.link).toEqual({ url: "https://example.com" });
		expect(JSON.stringify(els[2])).not.toContain("data:text/html");
	});
});

describe("K39 what a merged file may be", () => {
	const nest = (depth: number): unknown => {
		let v: unknown = { x: 1 };
		for (let i = 0; i < depth; i++) v = { a: v };
		return v;
	};

	it("K39 a file nested too deeply is refused before anything walks it", () => {
		expect(() => checkIncoming({ pages: [{ elements: [{ extra: nest(200) }] }] })).toThrow();
		expect(() => checkIncoming({ pages: [{ elements: [{ extra: nest(5) }] }] })).not.toThrow();
	});

	it("K39 a page with more elements than a paste may bring is refused", () => {
		const many = Array.from({ length: 1001 }, (_, i) => ({ id: `e${String(i)}` }));
		expect(() => checkIncoming({ pages: [{ elements: many }] })).toThrow();
		expect(() => checkIncoming({ pages: [{ elements: many.slice(0, 1000) }] })).not.toThrow();
	});

	it("K39 something that is not an object is left to the normalization, which says what is wrong", () => {
		expect(() => checkIncoming(5)).not.toThrow();
		expect(() => checkIncoming(null)).not.toThrow();
	});
});
