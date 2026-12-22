// @vitest-environment happy-dom
// S09: which links of a deck deserve a reminder. Only the address of a file on another computer
// (`network`) and a protocol besides http, https, mailto and tel (`unusual`) are counted; a path on
// this computer, a web address, a mail box, a phone number and a jump to a page are not. The ones
// opening dropped (S06) are reported with the page and the address.
import { describe, expect, it } from "vitest";
import { countElementLinks, countRiskLinks, linkFlag, removeLink, removeRiskLinks, scanLinks } from "../../src/core/model/link-scan";
import { normalizeDeck } from "../../src/core/model/normalize";
import type { Deck } from "../../src/core/model/types";

const run = (text: string, url?: string): Record<string, unknown> => ({ text, ...(url ? { link: { url } } : {}) });
const shape = (id: string, y: number, link: unknown): Record<string, unknown> => ({ id, type: "shape", shape: "rect", x: 10, y, w: 50, h: 30, fill: "E63946", link });

const NETWORK = "\\\\server\\share\\a.pdf";
const FILE_HOST = "file://server/share/b.pdf";
const UNUSUAL = "ftp://files.example/c";

function make(): Record<string, unknown> {
	return {
		format: "deckjson",
		version: 1,
		master: { elements: [shape("m1", 300, { url: NETWORK })] },
		pages: [
			{
				id: "p1",
				elements: [
					{ id: "t1", type: "text", x: 0, y: 0, w: 300, h: 40, paras: [{ runs: [run("a", UNUSUAL), run("b", "https://ok.example"), run("c")] }] },
					shape("s1", 60, { url: FILE_HOST, tooltip: "tip" }),
					shape("s2", 100, { url: "https://ok.example/x" }),
					shape("s3", 140, { slide: 2 }),
				],
			},
			{
				id: "p2",
				elements: [
					{ id: "tb1", type: "table", x: 0, y: 150, colW: [60, 60], rowH: [24], cells: [[{ runs: [run("d", "smb://host/share")] }, { runs: [run("e", "資料/報告.pdf")] }]] },
					shape("s4", 200, { url: "mailto:a@b.example" }),
					shape("s5", 240, { url: "tel:+886123" }),
					shape("s6", 280, { url: "C:\\Files\\a.pdf" }),
					shape("s7", 320, { url: "#2" }),
				],
			},
		],
	};
}

const deckOf = (raw: Record<string, unknown> = make()): Deck => normalizeDeck(raw).deck;

describe("S09 counting the links that deserve a reminder", () => {
	it("S09 only network and unusual links are found, in an element, a text run and a table cell run, on the master and on pages", () => {
		const spots = scanLinks(deckOf());
		expect(spots.map((s) => [s.page, s.id, s.url, s.kind])).toEqual([
			["master", "m1", NETWORK, "network"],
			["p1", "t1", UNUSUAL, "unusual"],
			["p1", "s1", FILE_HOST, "network"],
			["p2", "tb1", "smb://host/share", "unusual"],
		]);
	});

	it("S09 a web address, a mail box, a phone number, a jump to a page and a path on this computer are not counted", () => {
		const plain = ["https://a.example/x", "http://a.example", "mailto:a@b.example", "tel:+886123", "#3", "資料/報告.pdf", "../附件.xlsx", "C:\\Files\\a.pdf", "C:/Files/a.pdf", "www.example.com", "/srv/files/a.pdf"];
		const raw = { format: "deckjson", version: 1, pages: [{ id: "p1", elements: plain.map((u, i) => shape(`e${String(i)}`, i * 40, { url: u })) }] };
		expect(scanLinks(deckOf(raw))).toEqual([]);
		expect(countRiskLinks(deckOf(raw))).toBe(0);
	});

	it("S09 the count of a deck is the number of links found, and odd input counts as none", () => {
		expect(countRiskLinks(deckOf())).toBe(4);
		for (const odd of [null, undefined, 5, "x", [], {}, { pages: 5 }, { pages: [null, 1, { elements: 7 }] }, { master: 3, pages: [{ elements: [{ link: 5 }, { paras: "x" }] }] }]) {
			expect(countRiskLinks(odd)).toBe(0);
		}
	});

	it("S09 the links of a list of elements are counted the same way (a paste, an element list)", () => {
		const els = [shape("a", 0, { url: NETWORK }), shape("b", 40, { url: "https://ok.example" }), { id: "c", type: "text", paras: [{ runs: [run("x", UNUSUAL), run("y", "ftp://other/x")] }] }];
		expect(countElementLinks(els)).toBe(3);
		expect(countElementLinks([])).toBe(0);
		expect(countElementLinks(null)).toBe(0);
	});

	it.each([
		[{ url: NETWORK }, "network"],
		[{ url: FILE_HOST, tooltip: "t" }, "network"],
		[{ url: UNUSUAL }, "unusual"],
		[{ url: "https://ok.example" }, ""],
		[{ url: "資料/報告.pdf" }, ""],
		[{ slide: 2 }, ""],
		[undefined, ""],
		[null, ""],
		[{ url: 5 }, ""],
	])("S09 the flag of the link %j is %j", (link, flag) => {
		expect(linkFlag(link)).toBe(flag);
	});
});

describe("S09 the links opening dropped are reported with their page and address", () => {
	const blocked = {
		format: "deckjson",
		version: 1,
		master: { elements: [shape("m1", 0, { url: "javascript:alert(1)" })] },
		pages: [
			{ id: "p1", elements: [shape("a", 0, { url: "https://ok.example" })] },
			{ id: "p2", elements: [{ id: "t", type: "text", x: 0, y: 0, w: 200, h: 40, paras: [{ runs: [run("x", "vbscript:x"), run("y", "data:text/html,x")] }] }, shape("b", 60, { url: "javascript:b" })] },
		],
	};

	it("S09 the report lists each dropped link with the page number (0 is the master) and the address as written", () => {
		const { report } = normalizeDeck(blocked);
		expect(report.linksDropped).toBe(4);
		expect(report.linksDroppedAt).toEqual([
			{ page: 0, url: "javascript:alert(1)" },
			{ page: 2, url: "vbscript:x" },
			{ page: 2, url: "data:text/html,x" },
			{ page: 2, url: "javascript:b" },
		]);
	});

	it("S09 a deck with nothing dropped reports an empty list, and the count and the list agree", () => {
		expect(normalizeDeck(make()).report.linksDroppedAt).toEqual([]);
		const r = normalizeDeck(blocked).report;
		expect(r.linksDroppedAt).toHaveLength(r.linksDropped);
	});
});

describe("S09 removing a link", () => {
	it("S09 removing one takes the link off its place, keeps the text and the others, and says whether it did", () => {
		const deck = deckOf();
		const spot = scanLinks(deck)[1];
		if (!spot) throw new Error("no spot");
		expect(removeLink(deck, spot)).toBe(true);
		const text = JSON.stringify(deck);
		expect(text).not.toContain(UNUSUAL);
		expect(text).toContain('"text":"a"');
		expect(text).toContain("https://ok.example");
		expect(scanLinks(deck)).toHaveLength(3);
		expect(removeLink(deck, spot)).toBe(false);
	});

	it("S09 each of the places is removed on its own: the master element, an element's own link, a cell run", () => {
		for (const at of [0, 2, 3]) {
			const deck = deckOf();
			const spot = scanLinks(deck)[at];
			if (!spot) throw new Error("no spot");
			expect(removeLink(deck, spot)).toBe(true);
			expect(scanLinks(deck).map((s) => s.url)).not.toContain(spot.url);
			expect(scanLinks(deck)).toHaveLength(3);
		}
	});

	it("S09 a link that is not a reminder kind cannot be removed this way", () => {
		const deck = deckOf();
		expect(removeLink(deck, { page: "p1", id: "s2", key: "" })).toBe(false);
		expect(removeLink(deck, { page: "nope", id: "s1", key: "" })).toBe(false);
		expect(removeLink(deck, { page: "p1", id: "nope", key: "" })).toBe(false);
		expect(JSON.stringify(deck)).toContain("https://ok.example/x");
	});

	it("S09 removing all takes every network and unusual link, leaves the rest as written, and counts them", () => {
		const deck = deckOf();
		const before = JSON.stringify(deck);
		expect(removeRiskLinks(deck)).toBe(4);
		expect(scanLinks(deck)).toEqual([]);
		const after = JSON.stringify(deck);
		for (const kept of ["https://ok.example", "mailto:a@b.example", "tel:+886123", "資料/報告.pdf", "C:\\\\Files\\\\a.pdf", '"slide":2']) expect(after).toContain(kept);
		expect(after.length).toBeLessThan(before.length);
		expect(removeRiskLinks(deck)).toBe(0);
	});
});
