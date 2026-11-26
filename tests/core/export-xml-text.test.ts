// @vitest-environment happy-dom
// Mutation tests for the XML written around strings from a deck: alt text, link addresses and
// tooltips, the fixed date, title, author and notes. Every part of the package is checked, not
// only the attribute the string was meant for.
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { exportPptx } from "../../src/core/export/pptx";

const HOSTILE = `a&b<c>d"e'f]]>g&amp;h&#38;<script>x</script>`;
const ESCAPED_ATTR = `a&amp;b&lt;c&gt;d&quot;e'f]]&gt;g&amp;amp;h&amp;#38;&lt;script&gt;x&lt;/script&gt;`;

const BARE_AMP = /&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/;
/** What a strict reader would object to in escaping: a bare ampersand, or a tag or attribute that does not parse. */
function escapingProblems(name: string, xml: string): string[] {
	const out: string[] = [];
	if (BARE_AMP.test(xml)) out.push(`${name}: bare &`);
	for (const tag of xml.matchAll(/<[^>]*>/g)) {
		const t = tag[0];
		if (t.startsWith("<?") || t.startsWith("<!")) continue;
		if (!/^<\/?[\w:.-]+(?:\s+[\w:.-]+="[^"<]*")*\s*\/?>$/.test(t)) out.push(`${name}: tag does not parse: ${t.slice(0, 80)}`);
	}
	return out;
}

const textBox = { id: "t1", type: "text", x: 0, y: 0, w: 200, h: 50, paras: [{ runs: [{ text: "hello" }] }] };
const shapeBox = { id: "s1", type: "shape", shape: "rect", x: 0, y: 60, w: 100, h: 50, fill: "FF0000" };
const tableBox = { id: "tb1", type: "table", x: 0, y: 120, colW: [100], rowH: [30], cells: [[{ text: "c" }]] };

async function build(elements: Record<string, unknown>[], extra: Record<string, unknown> = {}): Promise<JSZip> {
	const deck = { format: "deckjson", version: 1, ...extra, pages: [{ id: "p1", elements }] };
	return JSZip.loadAsync((await exportPptx(deck, { doc: document, lang: "en" })).bytes);
}
const read = async (zip: JSZip, name: string): Promise<string> => (await zip.file(name)?.async("string")) ?? "";
async function xmlParts(zip: JSZip): Promise<[string, string][]> {
	const names = Object.keys(zip.files).filter((n) => /\.(xml|rels)$/.test(n));
	return Promise.all(names.map(async (n) => [n, await read(zip, n)] as [string, string]));
}

describe("X01 mutation text from the deck reaches XML escaped", () => {
	it("X01 alt text of a shape, a text box and a table is escaped in the description attribute", async () => {
		const zip = await build([
			{ ...textBox, alt: HOSTILE },
			{ ...shapeBox, alt: HOSTILE },
			{ ...tableBox, alt: HOSTILE },
		]);
		const xml = await read(zip, "ppt/slides/slide1.xml");
		for (const id of ["t1", "s1", "tb1"]) expect(xml, id).toContain(`name="${id}" descr="${ESCAPED_ATTR}"`);
		expect(xml).not.toContain("<script>");
	});

	it("X01 a link address and its tooltip are escaped in the relationship and in the click element", async () => {
		const zip = await build([
			{ ...textBox, link: { url: `https://example.com/?a=1&b="${HOSTILE}`, tooltip: HOSTILE } },
			{ ...shapeBox, link: { url: "https://example.com/plain", tooltip: 'say "hi" & <go>' } },
		]);
		const xml = await read(zip, "ppt/slides/slide1.xml");
		const rels = await read(zip, "ppt/slides/_rels/slide1.xml.rels");
		expect(rels).toContain(`Target="https://example.com/?a=1&amp;b=&quot;${ESCAPED_ATTR}" TargetMode="External"`);
		expect(rels).toContain('Target="https://example.com/plain" TargetMode="External"');
		expect(xml).toContain(`tooltip="${ESCAPED_ATTR}"`);
		expect(xml).toContain('tooltip="say &quot;hi&quot; &amp; &lt;go&gt;"');
	});

	it("X01 a fixed date is escaped inside the footer text", async () => {
		const zip = await build([textBox], { date: { fmt: "fixed", text: `  ${HOSTILE}  ` } });
		const xml = await read(zip, "ppt/slides/slide1.xml");
		expect(xml).toContain(`<a:t>${ESCAPED_ATTR}</a:t>`);
		expect(xml).not.toContain("<script>");
	});

	it("X01 no part of the package has a bare ampersand or a tag that does not parse, with hostile text in every field", async () => {
		const zip = await build(
			[
				{ ...textBox, alt: HOSTILE, link: { url: `https://example.com/?${HOSTILE}`, tooltip: HOSTILE }, paras: [{ runs: [{ text: HOSTILE }] }] },
				{ ...shapeBox, alt: HOSTILE, link: { url: `https://example.com/?${HOSTILE}`, tooltip: HOSTILE } },
				{ ...tableBox, alt: HOSTILE, cells: [[{ text: HOSTILE }]] },
			],
			{ title: HOSTILE, author: HOSTILE, subject: HOSTILE, pageNum: {}, date: { fmt: "fixed", text: HOSTILE } },
		);
		const parts = await xmlParts(zip);
		expect(parts.length).toBeGreaterThan(10);
		expect(parts.flatMap(([n, s]) => escapingProblems(n, s))).toEqual([]);
		const joined = parts.map(([, s]) => s).join("\n");
		expect(joined).not.toContain("<script>");
	});

	it("X01 text in notes, runs, title and author never lets a markup character through unescaped", async () => {
		const deck = {
			format: "deckjson", version: 1, title: HOSTILE, author: HOSTILE,
			pages: [{ id: "p1", notes: HOSTILE, elements: [{ ...textBox, paras: [{ runs: [{ text: HOSTILE }] }] }] }],
		};
		const zip = await JSZip.loadAsync((await exportPptx(deck, { doc: document, lang: "en" })).bytes);
		for (const n of ["ppt/slides/slide1.xml", "ppt/notesSlides/notesSlide1.xml", "docProps/core.xml"]) {
			const xml = await read(zip, n);
			expect(xml, n).not.toContain("<script>");
			expect(xml, n).toContain("a&amp;b&lt;c&gt;d");
			expect(escapingProblems(n, xml), n).toEqual([]);
		}
	});

	// Gap table (deckjson-plugin, export): the export library writes the company into
	// docProps/app.xml without escaping it, so "&" or "<" there makes the part malformed. Passes
	// while the gap exists; remove the it.fails marker when it is fixed.
	it.fails("X01 a company name with markup characters is escaped in docProps/app.xml", async () => {
		const zip = await build([textBox], { company: "A&B <Co>" });
		expect(escapingProblems("docProps/app.xml", await read(zip, "docProps/app.xml"))).toEqual([]);
	});

	// Gap table (deckjson-plugin, export): characters XML 1.0 forbids (most control characters,
	// U+FFFE, U+FFFF) are written as they are by the export library and by the code above, and
	// PowerPoint asks to repair such a file. This test passes while the gap exists; when it is
	// fixed, vitest reports it as failing and the it.fails marker is to be removed.
	it.fails("X01 characters XML 1.0 forbids (control characters, U+FFFE) are not written into any part", async () => {
		const bad = "a\u0001b\u0008c\u000bd\u000ce\u001ff￾g";
		const zip = await build(
			[{ ...textBox, alt: bad, link: { url: `https://example.com/${bad}`, tooltip: bad }, paras: [{ runs: [{ text: bad }] }] }],
			{ title: bad },
		);
		const forbidden = (v: string): boolean =>
			[...v].some((c) => {
				const n = c.codePointAt(0) ?? 0;
				return (n < 0x20 && n !== 0x09 && n !== 0x0a && n !== 0x0d) || n === 0xfffe || n === 0xffff;
			});
		const parts = await xmlParts(zip);
		expect(parts.filter(([, v]) => forbidden(v)).map(([n]) => n)).toEqual([]);
	});
});
