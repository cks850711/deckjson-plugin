// @vitest-environment happy-dom
// Strings from a deck are escaped exactly once on their way into the package. The export library
// escapes some fields itself (run links, shape links, tooltips) and not others (picture links, font
// faces, the company), so escaping is done per field; a field escaped twice would show "&amp;" in
// PowerPoint, one escaped never would break the part. Each address is read back with an XML parser
// and must equal the deck's own string.
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { exportPptx } from "../../src/core/export/pptx";
import { xmlAttr, xmlChars, xmlSafe } from "../../src/core/export/xml";
import { installFakeCanvas } from "./render-dom";

installFakeCanvas();

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const URL_AMP = "https://example.com/search?q=a&hl=en";
const URL_ESC = "https://example.com/search?q=a&amp;hl=en";

async function parts(deck: Record<string, unknown>): Promise<Record<string, string>> {
	const zip = await JSZip.loadAsync((await exportPptx({ format: "deckjson", version: 1, ...deck }, { doc: document, lang: "en" })).bytes);
	const out: Record<string, string> = {};
	for (const n of Object.keys(zip.files)) if (/\.(xml|rels)$/.test(n)) out[n] = (await zip.file(n)?.async("string")) ?? "";
	return out;
}

const BARE_AMP = /&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/;
/** The parsed part; a part with a bare & or that does not parse fails the test (the DOM parser of
 *  the test environment is lenient about a bare &, so that is checked on the text). */
function parse(xml: string): Document {
	expect(BARE_AMP.test(xml)).toBe(false);
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	expect(doc.getElementsByTagName("parsererror").length).toBe(0);
	return doc;
}

/** Targets of the external hyperlink relationships, as an XML reader sees them. */
function linkTargets(rels: string): string[] {
	return Array.from(parse(rels).getElementsByTagName("Relationship"))
		.filter((r) => r.getAttribute("TargetMode") === "External")
		.map((r) => r.getAttribute("Target") ?? "");
}

const page = (elements: unknown[]): Record<string, unknown> => ({ pages: [{ id: "p1", elements }] });
const SLIDE_RELS = "ppt/slides/_rels/slide1.xml.rels";
const box = (id: string, y: number, extra: Record<string, unknown>): Record<string, unknown> => ({ id, type: "text", x: 0, y, w: 200, h: 30, paras: [{ runs: [{ text: "x" }] }], ...extra });

describe("X01 deck strings are escaped exactly once", () => {
	it("X01 a picture link and a run link with & each give one &amp; in the relationships and read back as the address", async () => {
		const p = await parts(
			page([
				{ id: "im", type: "image", x: 0, y: 0, w: 10, h: 10, dataUrl: PNG, link: { url: URL_AMP, tooltip: "a & b" } },
				box("t1", 40, { paras: [{ runs: [{ text: "run", link: { url: URL_AMP } }] }] }),
				box("t2", 80, { link: { url: URL_AMP } }),
				{ id: "ln", type: "shape", shape: "line", x: 0, y: 120, w: 100, h: 0, link: { url: URL_AMP } },
			]),
		);
		const rels = p[SLIDE_RELS] ?? "";
		expect(rels).not.toContain("&amp;amp;");
		expect(rels.split(`Target="${URL_ESC}"`).length - 1).toBe(4);
		expect(linkTargets(rels)).toEqual([URL_AMP, URL_AMP, URL_AMP, URL_AMP]);
		// The picture's tooltip is escaped by the library, once
		expect(p["ppt/slides/slide1.xml"]).toContain('tooltip="a &amp; b"');
	});

	it("X01 chart image and local video cover links are escaped once too", async () => {
		const option = { xAxis: { type: "category", data: ["a"] }, yAxis: { type: "value" }, series: [{ type: "bar", data: [1] }] };
		const p = await parts(
			page([
				{ id: "c", type: "chart", x: 0, y: 0, w: 200, h: 100, option, link: { url: URL_AMP } },
				{ id: "v", type: "video", mode: "local", x: 0, y: 120, w: 100, h: 60, src: { name: "a.mp4" }, link: { url: URL_AMP } },
			]),
		);
		expect(linkTargets(p[SLIDE_RELS] ?? "")).toEqual([URL_AMP, URL_AMP]);
	});

	it("X01 a picture link and a run font on the master layout are escaped once", async () => {
		const master = {
			on: true,
			elements: [
				{ id: "mi", type: "image", x: 0, y: 0, w: 10, h: 10, dataUrl: PNG, link: { url: URL_AMP } },
				box("mt", 40, { paras: [{ runs: [{ text: "m", fontFace: 'A&B "C"' }] }] }),
			],
		};
		const p = await parts({ master, ...page([box("t", 0, {})]) });
		const layout = Object.keys(p).find((n) => /^ppt\/slideLayouts\/slideLayout\d+\.xml$/.test(n) && p[n]?.includes('name="mt"'));
		expect(layout).toBeDefined();
		const xml = p[layout ?? ""] ?? "";
		const rels = p[(layout ?? "").replace("slideLayouts/", "slideLayouts/_rels/") + ".rels"] ?? "";
		expect(linkTargets(rels)).toEqual([URL_AMP]);
		expect(xml).toContain('typeface="A&amp;B &quot;C&quot;"');
		expect(xml).not.toContain("&amp;amp;");
		const faces = Array.from(parse(xml).getElementsByTagName("a:latin")).map((e) => e.getAttribute("typeface"));
		expect(faces).toContain('A&B "C"');
	});

	it("X01 a run font in a text box and in a table cell, the deck fonts and the company are escaped once", async () => {
		const p = await parts({
			company: "AT&T",
			fonts: { latin: "L&x", ea: 'E"y', tableLatin: "T<z" },
			...page([
				box("t", 0, { paras: [{ runs: [{ text: "a", fontFace: "F&1" }, { text: "b" }] }] }),
				{ id: "tb", type: "table", x: 0, y: 40, colW: [100], rowH: [30], cells: [[{ text: "", runs: [{ text: "x", fontFace: "G&2" }] }], [{ text: "y" }]] },
			]),
		});
		expect(p["docProps/app.xml"]).toContain("<Company>AT&amp;T</Company>");
		const slide = p["ppt/slides/slide1.xml"] ?? "";
		expect(slide).not.toContain("&amp;amp;");
		const faces = new Set(Array.from(parse(slide).getElementsByTagName("a:latin")).map((e) => e.getAttribute("typeface")));
		const ea = new Set(Array.from(parse(slide).getElementsByTagName("a:ea")).map((e) => e.getAttribute("typeface")));
		for (const f of ["F&1", "G&2", "L&x", "T<z"]) expect(faces, f).toContain(f);
		expect(ea).toContain('E"y');
	});

	it("X01 an equation fence or accent with a quote stays a well-formed attribute", async () => {
		const p = await parts(page([box("m", 0, { paras: [{ math: true, runs: [{ text: '\\left( \\text{"q"} \\right)' }] }] })]));
		const xml = p["ppt/slides/slide1.xml"] ?? "";
		expect(xml).toContain('<m:begChr m:val="("/>');
		parse(xml);
	});
});

describe("X01 characters XML 1.0 cannot hold", () => {
	it("X01 xmlChars drops C0 controls but tab, line feed and carriage return, U+FFFE, U+FFFF and lone surrogates", () => {
		expect(xmlChars("a\u0000b\u0001c\u0008d\u000be\u000cf\u000eg\u001fh")).toBe("abcdefgh");
		expect(xmlChars("t\tn\nr\r")).toBe("t\tn\nr\r");
		expect(xmlChars("a￾b￿c�d")).toBe("abc�d");
		expect(xmlChars("a\ud800b\udc00c")).toBe("abc");
		expect(xmlChars("pair 😀 end ퟿")).toBe("pair 😀 end ퟿");
		expect(xmlChars(" \u007f\u0085")).toBe(" \u007f\u0085");
	});

	it("X01 xmlAttr drops them before escaping", () => {
		expect(xmlAttr("a\u0001&￾\"")).toBe("a&amp;&quot;");
	});

	it("X01 xmlSafe cleans every string of a deck in a copy and leaves the original as it is", () => {
		const nested = { s: "x\u0001y", n: 3, b: true, z: null };
		const orig = Object.freeze({ title: "t\u0002", list: Object.freeze(["a￿", 1, Object.freeze(nested)]), u: undefined });
		const out = xmlSafe(orig);
		expect(out).toEqual({ title: "t", list: ["a", 1, { s: "xy", n: 3, b: true, z: null }], u: undefined });
		expect(orig.title).toBe("t\u0002");
		expect(nested.s).toBe("x\u0001y");
		const bare = Object.assign(Object.create(null) as Record<string, unknown>, { k: "v\u0003" });
		expect(xmlSafe(bare)).toEqual({ k: "v" });
		const date = new Date(0);
		expect(xmlSafe({ d: date }).d).toBe(date);
	});

	it("X01 a lone surrogate in deck text is not written into any part", async () => {
		const p = await parts({ title: "t\ud800", ...page([box("t", 0, { alt: "a\udc00", paras: [{ runs: [{ text: "r\ud800un" }] }] })]) });
		for (const [n, xml] of Object.entries(p)) expect(/[\ud800-\udfff]/u.test(xml.replace(/[\ud800-\udbff][\udc00-\udfff]/g, "")), n).toBe(false);
		expect(p["ppt/slides/slide1.xml"]).toContain(">run<");
	});
});
