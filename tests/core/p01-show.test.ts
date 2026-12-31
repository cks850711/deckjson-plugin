/* P01: which page the slide show goes to, which transition it plays, and where a link leads. */
import { describe, expect, it } from "vitest";
import { firstShown, lastShown, linkTarget, nextShown, previousShown, showTransition } from "../../src/core/model/show";
import type { Page } from "../../src/core/model/types";

const pages = (skips: string, transition: Page["transition"] = null): Page[] =>
	Array.from(skips, (c, i) => ({ id: `p${String(i + 1)}`, bg: "FFFFFF", notes: "", transition, elements: [], ...(c === "x" ? { skip: true as const } : {}) }));

describe("P01 the order of the pages", () => {
	it("P01 skipped pages are passed over in both directions, several in a row too", () => {
		const p = pages(".xx.x.");
		expect([0, 3, 5].map((i) => nextShown(p, i))).toEqual([3, 5, null]);
		expect([5, 3, 0].map((i) => previousShown(p, i))).toEqual([3, 0, null]);
	});

	it("P01 from a skipped page the show goes on with the pages around it", () => {
		const p = pages(".x.");
		expect([nextShown(p, 1), previousShown(p, 1)]).toEqual([2, 0]);
	});

	it("P01 skipped pages at the ends are not the first and the last page", () => {
		const p = pages("x..x");
		expect([firstShown(p), lastShown(p), nextShown(p, 2), previousShown(p, 1)]).toEqual([1, 2, null, null]);
		expect([firstShown(pages("xx")), lastShown(pages("xx"))]).toEqual([null, null]);
	});
});

describe("P01 the transition into a page", () => {
	const into = (transition: Page["transition"], from = 0, to = 1) => showTransition(pages("...", transition), from, to);

	it("P01 fade, push and wipe are played as they are; Morph is a fade as long as the page says", () => {
		expect(into({ type: "fade" })).toEqual({ type: "fade", ms: 750 });
		expect(into({ type: "push" })).toEqual({ type: "push", ms: 750 });
		expect(into({ type: "wipe" })).toEqual({ type: "wipe", ms: 750 });
		expect(into({ type: "morph", dur: 1200 })).toEqual({ type: "fade", ms: 1200 });
		expect(into({ type: "morph" })).toEqual({ type: "fade", ms: 600 });
	});

	it("P01 none without one, for a type nobody knows, and on the way back", () => {
		expect(into(null)).toBeNull();
		expect(into({ type: "constructor" })).toBeNull();
		expect(into({ type: "fade" }, 2, 1)).toBeNull();
		expect(into({ type: "fade" }, 1, 1)).toBeNull();
		expect(into({ type: "fade" }, 0, 2)).not.toBeNull();
	});
});

describe("P01 where a link leads", () => {
	it("P01 a page of the deck, counted from one; none the deck does not have", () => {
		expect(linkTarget({ slide: 3 }, 3)).toEqual({ page: 2 });
		for (const slide of [0, 4, 1.5, NaN]) expect(linkTarget({ slide }, 3), String(slide)).toBeNull();
	});

	it("P01 web, mail and telephone addresses; nothing that opens a file or another program", () => {
		for (const url of ["https://example.com/a?b#c", "http://example.com", "HTTPS://EXAMPLE.COM", "mailto:a@example.com", "tel:123"]) expect(linkTarget({ url }, 3), url).toEqual({ url });
		for (const url of ["file:///etc/hosts", "\\\\server\\x", "//server/x", "javascript:alert(1)", " java\tscript:alert(1)", "C:\\a.exe", "obsidian://open", "page.html", ""]) expect(linkTarget({ url }, 3), url).toBeNull();
	});
});
