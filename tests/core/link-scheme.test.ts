// @vitest-environment happy-dom
// S06: a hyperlink in a deck may only be an http, https, mailto or tel address, or a jump to a page.
// The one rule (isSafeUrl) is applied on opening a deck (and so on export, which normalizes the
// same way); the panel field and the paste apply it too (tests/editor/editor-link-scheme.test.ts).
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { exportPptx } from "../../src/core/export/pptx";
import { isSafeUrl } from "../../src/core/model/link-safety";
import { normalizeDeck } from "../../src/core/model/normalize";
import type { Deck } from "../../src/core/model/types";
import { installFakeCanvas } from "./render-dom";

installFakeCanvas();

const DANGEROUS = [
	"javascript:alert(1)",
	"JaVaScRiPt:alert(1)",
	"  \tjavascript:alert(1)",
	"java\tscr\nipt:alert(1)",
	"\u0001javascript:x",
	"​javascript:x",
	"file:///etc/passwd",
	"FILE://host/share",
	"data:text/html,<b>x</b>",
	"vbscript:msgbox(1)",
	"&#106;avascript:alert(1)",
	"&#x6A;avascript:alert(1)",
	"javascript&colon;alert(1)",
	"java&Tab;script:alert(1)",
	"&#0000106avascript:x",
];
const SAFE = ["https://a.example/x?q=1&r=2", "HTTP://a.example", "mailto:a@b.example", "tel:+886123", "https://a.example/?q=a&amp;b=1"];

describe("S06 the one rule for a link address", () => {
	it.each(DANGEROUS)("S06 %j is refused", (url) => {
		expect(isSafeUrl(url)).toBe(false);
	});
	it.each(SAFE)("S06 %j is kept", (url) => {
		expect(isSafeUrl(url)).toBe(true);
	});
});

const run = (text: string, url?: string): Record<string, unknown> => ({ text, ...(url ? { link: { url } } : {}) });
const shape = (id: string, y: number, link: unknown): Record<string, unknown> => ({ id, type: "shape", shape: "rect", x: 10, y, w: 50, h: 30, fill: "E63946", link });

/** One deck holding every kind of place a link can be, each with the given address. */
const linked = (url: string): Record<string, unknown> => ({
	format: "deckjson",
	version: 1,
	master: { elements: [shape("m1", 300, { url })] },
	pages: [
		{
			id: "p1",
			elements: [
				{ id: "t1", type: "text", x: 0, y: 0, w: 300, h: 40, paras: [{ runs: [run("a", url), run("b", "https://ok.example")] }] },
				shape("s1", 60, { url, tooltip: "tip" }),
				{ id: "im1", type: "image", x: 0, y: 100, w: 20, h: 20, dataUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", link: { url } },
				{ id: "tb1", type: "table", x: 0, y: 150, colW: [60], rowH: [24], cells: [[{ runs: [run("c", url)] }]] },
				{ id: "t2", type: "text", x: 0, y: 200, w: 300, h: 40, paras: [{ md: `[x](${url}) and [y](#2)` }] },
				shape("s2", 250, { slide: 2 }),
			],
		},
		{ id: "p2", elements: [] },
	],
});

const dump = (d: Deck): string => JSON.stringify(d);

describe("S06 opening a deck drops unsafe links and reports them", () => {
	it.each(DANGEROUS)("S06 %j: every link of it is gone, the text stays, the safe and page links stay, and the report counts them", (url) => {
		const { deck, report } = normalizeDeck(linked(url));
		const text = dump(deck);
		expect(text).not.toMatch(/javascript|vbscript|file:|data:text|&#|&colon|&Tab/i);
		// master shape, text run, shape, picture, cell run: five; the markdown link is a sixth where
		// the markdown reader accepts the address as a link at all (it does not with a space in it)
		expect(report.linksDropped).toBeGreaterThanOrEqual(5);
		expect(report.linksDropped).toBeLessThanOrEqual(6);
		expect(text).toContain("https://ok.example");
		expect(text).toContain('"slide":2');
		expect(text).toContain('"text":"a"');
		expect(text).toContain('"text":"c"');
	});

	it.each(SAFE)("S06 %j is kept and nothing is reported", (url) => {
		const { deck, report } = normalizeDeck(linked(url));
		expect(report.linksDropped).toBe(0);
		expect(dump(deck).split(JSON.stringify(url).slice(1, -1)).length - 1).toBeGreaterThanOrEqual(5);
	});

	it("S06 a deck with no links reports none", () => {
		expect(normalizeDeck({ pages: [{ id: "p", elements: [] }] }).report.linksDropped).toBe(0);
	});
});

async function rels(deck: unknown): Promise<{ targets: string[]; all: string }> {
	const zip = await JSZip.loadAsync((await exportPptx(deck, { doc: document, lang: "en" })).bytes);
	const targets: string[] = [];
	let all = "";
	for (const n of Object.keys(zip.files)) {
		if (!/\.(xml|rels)$/.test(n)) continue;
		const s = (await zip.file(n)?.async("string")) ?? "";
		all += s;
		if (n.endsWith(".rels")) for (const m of s.matchAll(/Target="([^"]*)"[^>]*TargetMode="External"/g)) targets.push(m[1] ?? "");
	}
	return { targets, all };
}

describe("S06 an exported pptx has no unsafe link", () => {
	it.each(DANGEROUS)("S06 %j is not in any part of the package; the safe link and the page jump are", async (url) => {
		const { targets, all } = await rels(linked(url));
		expect(all).not.toMatch(/javascript|vbscript|file:|data:text|&#106|&#x6A|&colon|&Tab/i);
		expect(targets).toContain("https://ok.example");
		expect(all).toContain("ppaction://hlinksldjump");
	});

	it.each(SAFE)("S06 %j is written as the link target", async (url) => {
		const { targets } = await rels(linked(url));
		// The relationships file is XML: one level of escaping is undone to read the address back.
		expect(targets.filter((t) => t.replace(/&amp;/g, "&") === url).length).toBeGreaterThanOrEqual(3);
	});
});
