// @vitest-environment happy-dom
// S06: a hyperlink in a deck is refused only when its address is a javascript:, vbscript: or data:
// one (as PowerPoint does); every other address is kept as written, on opening, saving and export.
// The one rule (isSafeUrl) is applied on opening a deck (and so on export, which normalizes the
// same way); the panel field and the paste apply it too (tests/editor/editor-link-scheme.test.ts).
// classifyUrl names the kind of an address for the reminders (S09).
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { exportPptx } from "../../src/core/export/pptx";
import { classifyUrl, isSafeUrl, type LinkClass } from "../../src/core/model/link-safety";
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
	"data:text/html,<b>x</b>",
	"vbscript:msgbox(1)",
	"&#106;avascript:alert(1)",
	"&#x6A;avascript:alert(1)",
	"javascript&colon;alert(1)",
	"java&Tab;script:alert(1)",
	"&#0000106avascript:x",
	"%6Aavascript:x",
	"%09javascript:x",
	"%64ata:text/html,x",
];
/** Addresses a deck keeps as written, whatever they point at. */
const KEPT = [
	"file:///etc/passwd",
	"FILE://host/share",
	"file:///C:/Files/a/b.pdf",
	"\\\\server\\share\\a.pdf",
	"//server/share/a.pdf",
	"資料/報告.pdf",
	"../附件.xlsx",
	"..\\附件.xlsx",
	"其他簡報.pptx",
	"C:\\Files\\a\\b.pdf",
	"C:/Files/a/b.pdf",
	"/srv/a/b.pdf",
	"ftp://a.example/b",
	"notes://open/x",
	"ms-msdt:id=x",
	"search-ms:query=x",
	"ppaction://program",
	"obsidian://open?vault=x",
	"#top",
	"www.example.com",
];
const SAFE = ["https://a.example/x?q=1&r=2", "HTTP://a.example", "mailto:a@b.example", "tel:+886123", "https://a.example/?q=a&amp;b=1"];

describe("S06 the one rule for a link address", () => {
	it.each(DANGEROUS)("S06 %j is refused", (url) => {
		expect(isSafeUrl(url)).toBe(false);
		expect(classifyUrl(url)).toBe("blocked");
	});
	it.each(SAFE)("S06 %j is kept", (url) => {
		expect(isSafeUrl(url)).toBe(true);
	});
	it.each(KEPT)("S06 %j is kept", (url) => {
		expect(isSafeUrl(url)).toBe(true);
		expect(classifyUrl(url)).not.toBe("blocked");
	});
});

// The kind of an address, for the reminders of S09: network (another computer's file, which Windows
// may open with the person's sign-in), unusual (a protocol other than http, https, mailto, tel),
// ok (everything else that is kept), blocked (the three that are refused).
const KINDS: ReadonlyArray<readonly [string, LinkClass]> = [
	["https://a.example/x", "ok"],
	["HTTP://a.example", "ok"],
	["mailto:a@b.example", "ok"],
	["tel:+886123", "ok"],
	["#top", "ok"],
	["#3", "ok"],
	["", "ok"],
	["資料/報告.pdf", "ok"],
	["../附件.xlsx", "ok"],
	["..\\附件.xlsx", "ok"],
	["其他簡報.pptx#3", "ok"],
	["/srv/a/b.pdf", "ok"],
	["C:\\Files\\a\\b.pdf", "ok"],
	["c:/Files/a/b.pdf", "ok"],
	["C:\\", "ok"],
	["javascript:alert(1)", "blocked"],
	["VBScript:x", "blocked"],
	["data:text/html,x", "blocked"],
	["\\\\server\\share\\a.pdf", "network"],
	["//server/share/a.pdf", "network"],
	["\\/server/share", "network"],
	["/\\server/share", "network"],
	["\\\\?\\UNC\\server\\share", "network"],
	["\\\\.\\pipe\\x", "network"],
	["\\\\server@SSL@443\\DavWWWRoot\\a", "network"],
	[" \t\\\\server\\share", "network"],
	["file://server/share/a.pdf", "network"],
	["FILE://host/share", "network"],
	["file:////server/share/a.pdf", "network"],
	["file:\\\\server\\share", "network"],
	["file:\\/server/share", "network"],
	["file://192.168.0.5/share", "network"],
	["file:///etc/passwd", "unusual"],
	["file:///C:/Files/a/b.pdf", "unusual"],
	["file://localhost/C:/a.pdf", "unusual"],
	["FILE://LOCALHOST/etc/x", "unusual"],
	["file:/etc/x", "unusual"],
	["file:x.pdf", "unusual"],
	["file://C:/a.pdf", "unusual"],
	["ftp://a.example/b", "unusual"],
	["notes://open/x", "unusual"],
	["ms-msdt:id=x", "unusual"],
	["search-ms:query=x", "unusual"],
	["ms-word:ofe|u|https://a.example/x", "unusual"],
	["ppaction://program", "unusual"],
	["obsidian://open?vault=x", "unusual"],
	["smb://server/share", "unusual"],
	["blob:https://a/b", "unusual"],
	["x-custom:y", "unusual"],
	// the same addresses spelled to slip past a reading of the raw text
	["%5C%5Cserver\\share", "network"],
	["%5c%5cserver/share", "network"],
	["%2F%2Fserver/share", "network"],
	["%5C%5C伺服器%", "network"],
	["%5C%5C伺服器%zz\\x", "network"],
	["&#92;&#92;server\\share", "network"],
	["\u200b\\\\server\\share", "network"],
	["file%3A%2F%2Fserver/share", "network"],
	["%66ile://server/share", "network"],
	["%6Aavascript:x", "blocked"],
	["%6a%61va%73cript%3Ax", "blocked"],
	["java%0Ascript:x", "blocked"],
	["file%3A///etc/x", "unusual"],
	["ms-%6Dsdt:x", "unusual"],
	["C%3A%5Cx.pdf", "ok"],
];

describe("S06 classifying an address", () => {
	it.each(KINDS)("S06 %j is %s", (url, kind) => {
		expect(classifyUrl(url)).toBe(kind);
		expect(isSafeUrl(url)).toBe(kind !== "blocked");
	});

	it("S06 an address that cannot be decoded is judged as written, and one with a stray percent sign still is judged by what decodes", () => {
		expect(classifyUrl("100%/a.pdf")).toBe("ok");
		expect(classifyUrl("%E0%A4%A/x")).toBe("ok");
		expect(classifyUrl("%")).toBe("ok");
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
		expect(text).not.toMatch(/javascript|vbscript|data:text|&#|&colon|&Tab|%6A|%09|%64ata/i);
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

	it.each(KEPT)("S06 %j is kept in every place and nothing is reported", (url) => {
		const { deck, report } = normalizeDeck(linked(url));
		expect(report.linksDropped).toBe(0);
		expect(dump(deck).split(JSON.stringify(url).slice(1, -1)).length - 1).toBeGreaterThanOrEqual(5);
	});

	it("S06 only the refused ones of a mixed deck are counted and dropped", () => {
		const mixed = {
			format: "deckjson",
			version: 1,
			pages: [{ id: "p1", elements: [shape("a", 0, { url: "javascript:x" }), shape("b", 40, { url: "\\\\server\\share" }), shape("c", 80, { url: "資料/報告.pdf" }), shape("d", 120, { url: "data:text/html,x" }), shape("e", 160, { url: "vbscript:x" }), shape("f", 200, { url: "ftp://a/b" })] }],
		};
		const { deck, report } = normalizeDeck(mixed);
		expect(report.linksDropped).toBe(3);
		const links = (deck.pages[0]?.elements ?? []).map((e) => (e as { link?: { url: string } }).link?.url);
		expect(links).toEqual([undefined, "\\\\server\\share", "資料/報告.pdf", undefined, undefined, "ftp://a/b"]);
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
		expect(all).not.toMatch(/javascript|vbscript|data:text|&#106|&#x6A|&colon|&Tab/i);
		expect(targets).toContain("https://ok.example");
		expect(all).toContain("ppaction://hlinksldjump");
	});

	it.each(SAFE)("S06 %j is written as the link target", async (url) => {
		const { targets } = await rels(linked(url));
		// The relationships file is XML: one level of escaping is undone to read the address back.
		expect(targets.filter((t) => t.replace(/&amp;/g, "&") === url).length).toBeGreaterThanOrEqual(3);
	});

	it.each(KEPT)("S06 %j is written as the link target, as it was typed", async (url) => {
		const { targets } = await rels(linked(url));
		expect(targets.filter((t) => t.replace(/&amp;/g, "&") === url).length).toBeGreaterThanOrEqual(3);
	});
});
