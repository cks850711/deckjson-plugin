// @vitest-environment happy-dom
// happy-dom because the last E06 test draws the requested page of a deck with renderPage().
import { describe, expect, it, test } from "vitest";
import { embedPageIndex, fitSlide, parseEmbedTarget, parseSizeAlias } from "../../src/core/embed-target";
import { renderPage } from "../../src/core/render";
import { byId, mount } from "./render-dom";

// E06: the link syntax of existing notes must keep working.
// Input (parseEmbedTarget on the part after `![[`): "x.deck#page=3", "x.deck#p3", "x.deck#3",
// "x.deck", "x.deck#page=0", "x.deck#page=abc", "x.deck#page=3|600" (size alias), "x.deck#P3".
// Assert: the first three give file "x.deck" and page 3; the plain name gives page 1; out-of-range
// and non-numeric pages fall back to page 1 without throwing; a trailing size alias is split off
// and does not affect the page; the old forms are matched case-insensitively. Then, with a 5-page
// deck, the embed shows page 3 for the first three forms.

const FIVE_PAGES = {
	format: "deckjson",
	version: 1,
	pages: [1, 2, 3, 4, 5].map((n) => ({ id: `p${n}`, elements: [{ id: `t${n}`, type: "text", x: 0, y: 0, w: 300, h: 40, text: `page ${n}` }] })),
};

test("E06 legacy ![[x.deck#page=N]] links, including #pN and #N, show the requested page", async () => {
	for (const link of ["x.deck#page=3", "x.deck#p3", "x.deck#3"]) {
		const target = parseEmbedTarget(link);
		expect(target).toEqual({ file: "x.deck", page: 3 });
		const host = mount();
		await renderPage(FIVE_PAGES, embedPageIndex(target.page, FIVE_PAGES.pages.length), host, { idPrefix: "e06", math: () => () => undefined });
		expect(byId(host, "t3")?.textContent).toBe("page 3");
		expect(byId(host, "t1")).toBeNull();
	}
});

describe("E06 link parsing", () => {
	it("E06 a plain file name shows the first page", () => {
		expect(parseEmbedTarget("x.deck")).toEqual({ file: "x.deck", page: 1 });
		expect(parseEmbedTarget("folder/my deck.deck")).toEqual({ file: "folder/my deck.deck", page: 1 });
	});

	it("E06 out-of-range and non-numeric pages fall back to the first page", () => {
		for (const link of ["x.deck#page=0", "x.deck#page=abc", "x.deck#page=", "x.deck#p0", "x.deck#0", "x.deck#p", "x.deck#page=-2", "x.deck#page=1.5", "x.deck#intro", "x.deck#"]) {
			expect(parseEmbedTarget(link), link).toEqual({ file: "x.deck", page: 1 });
		}
	});

	it("E06 a size alias is split off and does not change the page", () => {
		expect(parseEmbedTarget("x.deck#page=3|600")).toEqual({ file: "x.deck", page: 3, width: 600 });
		expect(parseEmbedTarget("x.deck#p2|600x400")).toEqual({ file: "x.deck", page: 2, width: 600, height: 400 });
		expect(parseEmbedTarget("x.deck|480")).toEqual({ file: "x.deck", page: 1, width: 480 });
		expect(parseEmbedTarget("x.deck#4|caption")).toEqual({ file: "x.deck", page: 4 });
	});

	it("E06 the page forms are matched case-insensitively", () => {
		expect(parseEmbedTarget("x.deck#P3").page).toBe(3);
		expect(parseEmbedTarget("x.deck#PAGE=3").page).toBe(3);
		expect(parseEmbedTarget("x.deck#Page=3").page).toBe(3);
	});

	it("E06 page=N is found among other &-separated parameters, and leading zeros are read", () => {
		expect(parseEmbedTarget("x.deck#view=fit&page=4").page).toBe(4);
		expect(parseEmbedTarget("x.deck#page=4&zoom=2").page).toBe(4);
		expect(parseEmbedTarget("x.deck#page=007").page).toBe(7);
	});

	it("E06 the subpath alone, as Obsidian hands it to an embed, gives the same page", () => {
		expect(parseEmbedTarget("#page=3")).toEqual({ file: "", page: 3 });
		expect(parseEmbedTarget("#p3").page).toBe(3);
		expect(parseEmbedTarget("#3").page).toBe(3);
		expect(parseEmbedTarget("").page).toBe(1);
	});

	it("E06 a page past the end of the deck shows the first page", () => {
		expect(embedPageIndex(3, 5)).toBe(2);
		expect(embedPageIndex(5, 5)).toBe(4);
		expect(embedPageIndex(6, 5)).toBe(0);
		expect(embedPageIndex(1, 5)).toBe(0);
		expect(embedPageIndex(0, 5)).toBe(0);
		expect(embedPageIndex(Number.NaN, 5)).toBe(0);
	});
});

describe("E06 size alias", () => {
	it("E06 reads WIDTH and WIDTHxHEIGHT, nothing else", () => {
		expect(parseSizeAlias("600")).toEqual({ width: 600 });
		expect(parseSizeAlias(" 600 ")).toEqual({ width: 600 });
		expect(parseSizeAlias("600x400")).toEqual({ width: 600, height: 400 });
		expect(parseSizeAlias("600X400")).toEqual({ width: 600, height: 400 });
		for (const s of ["", "0", "abc", "600px", "x400", "600x", "-5", "6.5", null, undefined]) expect(parseSizeAlias(s), String(s)).toEqual({});
	});
});

// E01 guards: a slide is never fitted to nothing, which would leave the embed blank.
describe("E01 fitting the slide to the embed", () => {
	it("E01 shrinks to the available width but never enlarges without an alias", () => {
		expect(fitSlide(1280, 720, 640, {})).toEqual({ scale: 0.5, width: 640, height: 360 });
		expect(fitSlide(1280, 720, 2000, {})).toEqual({ scale: 1, width: 1280, height: 720 });
	});

	it("E01 a width alias sets the width, capped at the available width", () => {
		expect(fitSlide(1280, 720, 2000, { width: 1600 })).toEqual({ scale: 1.25, width: 1600, height: 900 });
		expect(fitSlide(1280, 720, 400, { width: 640 })).toEqual({ scale: 0.3125, width: 400, height: 225 });
	});

	it("E01 a height alias limits the height, keeping the slide's proportions", () => {
		expect(fitSlide(1280, 720, 2000, { height: 360 })).toEqual({ scale: 0.5, width: 640, height: 360 });
		expect(fitSlide(1280, 720, 2000, { width: 1280, height: 360 })).toEqual({ scale: 0.5, width: 640, height: 360 });
		expect(fitSlide(1280, 720, 2000, { width: 640, height: 720 })).toEqual({ scale: 0.5, width: 640, height: 360 });
	});

	it("E01 with no measurable width the slide keeps its own or the alias size", () => {
		expect(fitSlide(1280, 720, 0, {})).toEqual({ scale: 1, width: 1280, height: 720 });
		expect(fitSlide(1280, 720, Number.NaN, { width: 640 })).toEqual({ scale: 0.5, width: 640, height: 360 });
	});

	it("E01 never returns a zero or negative size", () => {
		const f = fitSlide(1280, 720, 0.2, {});
		expect(f.width).toBeGreaterThan(0);
		expect(f.height).toBeGreaterThan(0);
		expect(f.scale).toBeGreaterThan(0);
	});
});
