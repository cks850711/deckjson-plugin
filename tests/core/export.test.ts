// @vitest-environment happy-dom
// Stage 2 (pptx export) unit items. Each todo becomes a real test with the same name when the
// item is built; the comparison items X01-X05 live in the private harness (npm run compare:export).
import JSZip from "jszip";
import { renderToString } from "katex";
import { describe, expect, it } from "vitest";
import { CHART_PLACEHOLDER } from "../../src/core/export/placeholder";
import { exportPptx } from "../../src/core/export/pptx";
import { installFakeCanvas } from "./render-dom";

installFakeCanvas();

type Rec = Record<string, unknown>;

const good: Rec = { xAxis: { type: "category", data: ["a", "b"] }, yAxis: { type: "value" }, series: [{ type: "bar", data: [1, 2] }] };
// ECharts throws "Component xAxis.fooBar is used but not imported" for this one
const bad: Rec = { ...good, xAxis: { type: "fooBar" } };
// An object where the export library wants a string: it only fails later, while writing the file
const badName: Rec = { ...good, series: [{ type: "bar", name: { a: 1 }, data: [1, 2] }] };

const text = (id: string, t: string): Rec => ({ id, type: "text", x: 0, y: 0, w: 300, h: 40, text: t });
const chart = (id: string, option: Rec, extra: Rec = {}): Rec => ({ id, type: "chart", x: 30, y: 70, w: 410, h: 290, option, ...extra });
const deckOf = (...pages: Rec[][]): Rec => ({ format: "deckjson", version: 1, pages: pages.map((elements, i) => ({ id: `p${i + 1}`, elements })) });

async function run(deck: Rec): Promise<{ zip: JSZip; problems: Awaited<ReturnType<typeof exportPptx>>["problems"] }> {
	const r = await exportPptx(deck, { doc: document, lang: "en" });
	return { zip: await JSZip.loadAsync(r.bytes), problems: r.problems };
}

const read = async (zip: JSZip, name: string): Promise<string> => (await zip.file(name)?.async("string")) ?? "";

/** The picture named `name` on slide `n`: its frame, alt text and the bytes of its image. */
async function picture(zip: JSZip, n: number, name: string): Promise<{ frame: string; descr: string; bytes: Uint8Array } | null> {
	const xml = await read(zip, `ppt/slides/slide${n}.xml`);
	const pic = [...xml.matchAll(/<p:pic>[\s\S]*?<\/p:pic>/g)].map((m) => m[0]).find((p) => p.includes(`name="${name}"`));
	if (!pic) return null;
	const rid = /r:embed="([^"]+)"/.exec(pic)?.[1] ?? "";
	const rels = await read(zip, `ppt/slides/_rels/slide${n}.xml.rels`);
	const rel = [...rels.matchAll(/<Relationship [^>]*>/g)].map((m) => m[0]).find((r) => r.includes(`Id="${rid}"`));
	const target = /Target="\.\.\/([^"]+)"/.exec(rel ?? "")?.[1] ?? "";
	const bytes = (await zip.file(`ppt/${target}`)?.async("uint8array")) ?? new Uint8Array();
	return { frame: /<a:off [^>]*\/>\s*<a:ext [^>]*\/>/.exec(pic)?.[0] ?? "", descr: /descr="([^"]*)"/.exec(pic)?.[1] ?? "", bytes };
}

const placeholderBytes = (): Uint8Array => new Uint8Array(Buffer.from(CHART_PLACEHOLDER.slice(CHART_PLACEHOLDER.indexOf(",") + 1), "base64"));

describe("X06 a broken chart", () => {
	it("X06 an image chart that ECharts rejects becomes a placeholder; the other pages export as usual", async () => {
		const deck = deckOf([text("t1", "Hello")], [chart("c1", bad)], [text("t3", "World"), chart("c3", good, { x: 500 })]);
		const { zip, problems } = await run(deck);
		expect(await read(zip, "ppt/slides/slide1.xml")).toContain("Hello");
		expect(await read(zip, "ppt/slides/slide3.xml")).toContain("World");
		// The good chart on page 3 is drawn, not replaced
		const ok = await picture(zip, 3, "c3");
		expect(ok).not.toBeNull();
		expect(ok?.bytes).not.toEqual(placeholderBytes());
		// The broken one sits where the chart was, as big as the chart was, with the placeholder image
		const ph = await picture(zip, 2, "c1");
		expect(ph?.bytes).toEqual(placeholderBytes());
		const ref = await picture((await run(deckOf([text("t1", "Hello")], [chart("c1", good)]))).zip, 2, "c1");
		expect(ph?.frame).toBe(ref?.frame);
		expect(ph?.descr).toContain("placeholder");
		// One readable notice: which page, which element, what ECharts said
		expect(problems).toEqual([{ kind: "chart", page: 2, elementId: "c1", detail: expect.stringContaining("fooBar") as string }]);
	});

	it("X06 several broken charts are each replaced and each reported, on the page and on the master", async () => {
		const deck = { ...deckOf([chart("a", bad), chart("b", good, { x: 500 })], [chart("c", bad, { alt: "Sales" })]), master: { on: true, flatten: true, elements: [chart("m", bad, { x: 700, y: 10, w: 100, h: 80 })] } };
		const { zip, problems } = await run(deck);
		expect(problems.map((p) => [p.kind, p.page, p.elementId])).toEqual([["chart", 1, "m"], ["chart", 1, "a"], ["chart", 2, "m"], ["chart", 2, "c"]]);
		expect((await picture(zip, 1, "a"))?.bytes).toEqual(placeholderBytes());
		expect((await picture(zip, 1, "b"))?.bytes).not.toEqual(placeholderBytes());
		// The alt text the author wrote is kept, with the notice after it
		expect((await picture(zip, 2, "c"))?.descr).toMatch(/^Sales \(.*placeholder.*\)$/);
	});

	it("X06 a native chart that fails while the file is written is exported as an image, with a notice for it", async () => {
		const deck = deckOf([text("t1", "Hello")], [chart("c1", badName, { native: true })], [text("t3", "World")]);
		const { zip, problems } = await run(deck);
		expect(await read(zip, "ppt/slides/slide1.xml")).toContain("Hello");
		expect(await read(zip, "ppt/slides/slide3.xml")).toContain("World");
		// No native chart part is left; the chart is a picture on its own page
		expect(Object.keys(zip.files).filter((n) => n.startsWith("ppt/charts/"))).toEqual([]);
		expect(await picture(zip, 2, "c1")).not.toBeNull();
		expect(problems).toContainEqual({ kind: "native-chart", page: 2, elementId: "c1", detail: "writeFailed" });
	});

	it("X06 a failure that is not about a native chart is still an error", async () => {
		await expect(exportPptx(deckOf([text("t1", "x")]), { doc: null as unknown as Document })).rejects.toThrow();
	});
});

/** Entries of a zip's central directory: name, compression method (0 STORE, 8 DEFLATE), sizes. */
interface ZipEntry {
	readonly name: string;
	readonly method: number;
	readonly csize: number;
	readonly usize: number;
}
function centralDirectory(buf: Uint8Array): ZipEntry[] {
	const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
	let eocd = buf.length - 22;
	while (eocd >= 0 && v.getUint32(eocd, true) !== 0x06054b50) eocd--;
	if (eocd < 0) throw new Error("no end of central directory");
	const count = v.getUint16(eocd + 10, true);
	let p = v.getUint32(eocd + 16, true);
	const out: ZipEntry[] = [];
	for (let i = 0; i < count; i++) {
		const nlen = v.getUint16(p + 28, true);
		const elen = v.getUint16(p + 30, true);
		const clen = v.getUint16(p + 32, true);
		out.push({ name: new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nlen)), method: v.getUint16(p + 10, true), csize: v.getUint32(p + 20, true), usize: v.getUint32(p + 24, true) });
		p += 46 + nlen + elen + clen;
	}
	return out;
}

const PNG_1PX = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const lorem = Array.from({ length: 40 }, (_, i) => `Paragraph ${i}: the quick brown fox jumps over the lazy dog.`).join("\n");

describe("X07 compression", () => {
	const xmlLike = (n: string): boolean => /\.(xml|rels)$/.test(n);
	async function build(): Promise<{ bytes: Uint8Array; entries: ZipEntry[] }> {
		const deck = deckOf(
			[text("t1", lorem), chart("c1", good, { native: true })],
			[text("t2", lorem), { id: "i1", type: "image", x: 0, y: 100, w: 50, h: 50, dataUrl: PNG_1PX }],
		);
		const r = await exportPptx(deck, { doc: document, lang: "en" });
		return { bytes: r.bytes, entries: centralDirectory(r.bytes) };
	}

	it("X07 every XML part is DEFLATE-compressed and the file is well under half of the uncompressed XML", async () => {
		const { bytes, entries } = await build();
		const xml = entries.filter((e) => xmlLike(e.name) && e.usize > 0);
		expect(xml.length).toBeGreaterThan(10);
		// Method 8 = DEFLATE. [Content_Types].xml is an ordinary part here; the package has no fixed-order or stored-only entry
		expect(xml.filter((e) => e.method !== 8).map((e) => e.name)).toEqual([]);
		// Repeated markup deflates to a fraction; the packed file must be under half of the XML alone
		const xmlTotal = xml.reduce((a, e) => a + e.usize, 0);
		expect(bytes.length).toBeLessThan(xmlTotal / 2);
		// Larger parts shrink individually (guards against a single stored part hiding in the total)
		for (const e of xml.filter((x) => x.usize > 2000)) expect(e.csize, e.name).toBeLessThan(e.usize / 2);
	});

	it("X07 media that is already compressed (png) is stored, not deflated again", async () => {
		const { entries } = await build();
		const media = entries.filter((e) => /^ppt\/media\/.+\.png$/.test(e.name));
		expect(media.length).toBeGreaterThan(0);
		// STORE: deflating a PNG gains nothing; the sizes are equal
		expect(media.filter((e) => e.method !== 0 || e.csize !== e.usize).map((e) => e.name)).toEqual([]);
	});

	it("X07 the workbook embedded in a native chart is compressed too, and still opens", async () => {
		const { bytes, entries } = await build();
		const emb = entries.filter((e) => /^ppt\/embeddings\/.+\.xlsx$/.test(e.name));
		expect(emb.length).toBe(1);
		const inner = await (await JSZip.loadAsync(bytes)).file(emb[0]?.name as string)?.async("uint8array");
		const innerEntries = centralDirectory(inner as Uint8Array);
		const innerXml = innerEntries.filter((e) => xmlLike(e.name) && e.usize > 0);
		expect(innerXml.filter((e) => e.method !== 8).map((e) => e.name)).toEqual([]);
		// The workbook is a valid zip with its sheet in it
		const wb = await JSZip.loadAsync(inner as Uint8Array);
		expect(await wb.file("xl/worksheets/sheet1.xml")?.async("string")).toContain("<worksheet");
	});
});

type MathRender = (tex: string) => string;
const kx = (tex: string): string => renderToString(tex, { output: "mathml", displayMode: true, throwOnError: true });
const eq = (id: string, ...texs: string[]): Rec => ({ id, type: "text", x: 40, y: 60, w: 420, h: 80, paras: texs.map((t) => ({ runs: [{ text: t }], math: true })) });
const mathDeck = (...pages: Rec[][]): Rec => deckOf(...pages);

async function runMath(deck: Rec, mathml?: MathRender | null): Promise<{ zip: JSZip; problems: Awaited<ReturnType<typeof exportPptx>>["problems"] }> {
	const r = await exportPptx(deck, { doc: document, lang: "en", ...(mathml === undefined ? {} : { mathml }) });
	return { zip: await JSZip.loadAsync(r.bytes), problems: r.problems };
}

/** The whole shape named `name` on slide `n` (the inside of an AlternateContent Choice counts once). */
async function shape(zip: JSZip, n: number, name: string): Promise<string> {
	const xml = await read(zip, `ppt/slides/slide${n}.xml`);
	return [...xml.matchAll(/<p:sp>[\s\S]*?<\/p:sp>/g)].map((m) => m[0]).find((p) => p.includes(`name="${name}"`)) ?? "";
}
const frameOf = (sp: string): string => /<a:off [^>]*\/>\s*<a:ext [^>]*\/>/.exec(sp)?.[0] ?? "";
const texts = (sp: string): string[] => [...sp.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => m[1] ?? "");

describe("X08 equations that cannot be converted", () => {
	const pages = (): Rec[][] => [[text("t1", "First page text")], [eq("eq1", "\\frac{a}{b}")], [text("t3", "Third page text")]];

	it("X08 a renderer that throws: the export succeeds, the equation is its TeX source in the same frame, and it is reported", async () => {
		const boom: MathRender = () => {
			throw new Error("katex chunk failed to load");
		};
		const good = await runMath(mathDeck(...pages()), kx);
		const { zip, problems } = await runMath(mathDeck(...pages()), boom);
		expect(await read(zip, "ppt/slides/slide1.xml")).toContain("First page text");
		expect(await read(zip, "ppt/slides/slide3.xml")).toContain("Third page text");
		const sp = await shape(zip, 2, "eq1");
		expect(sp).not.toContain("a14:m");
		expect(sp).not.toContain("m:oMath");
		expect(texts(sp)).toEqual(["\\frac{a}{b}"]);
		const okSp = await shape(good.zip, 2, "eq1");
		expect(okSp).toContain("<a14:m");
		expect(frameOf(sp)).not.toBe("");
		expect(frameOf(sp)).toBe(frameOf(okSp));
		expect(good.problems).toEqual([]);
		expect(problems).toEqual([{ kind: "math", page: 2, elementId: "eq1", detail: "katex chunk failed to load" }]);
	});

	it("X08 one broken equation among good ones: the good ones stay equations, only the broken one is text", async () => {
		const picky: MathRender = (tex) => {
			if (tex.includes("BAD")) throw new Error("cannot parse BAD");
			return kx(tex);
		};
		const deck = mathDeck([eq("ok1", "x^2")], [text("t2", "Between"), eq("bad", "BAD+1"), eq("ok2", "\\sqrt{y}")]);
		const { zip, problems } = await runMath(deck, picky);
		expect(await shape(zip, 1, "ok1")).toContain("<m:sSup>");
		expect(await shape(zip, 2, "ok2")).toContain("<m:rad>");
		const bad = await shape(zip, 2, "bad");
		expect(bad).not.toContain("a14:m");
		expect(texts(bad)).toEqual(["BAD+1"]);
		expect(await read(zip, "ppt/slides/slide2.xml")).toContain("Between");
		expect(problems.map((p) => [p.kind, p.page, p.elementId])).toEqual([["math", 2, "bad"]]);
		expect(problems[0]?.detail).toContain("cannot parse BAD");
	});

	it("X08 a renderer that returns a rejected promise is a failure too, not an unhandled rejection", async () => {
		const later = ((): Promise<string> => Promise.reject(new Error("loader rejected"))) as unknown as MathRender;
		const { zip, problems } = await runMath(mathDeck(...pages()), later);
		expect(texts(await shape(zip, 2, "eq1"))).toEqual(["\\frac{a}{b}"]);
		expect(problems).toHaveLength(1);
		expect(problems[0]).toMatchObject({ kind: "math", page: 2, elementId: "eq1" });
		expect(problems[0]?.detail).not.toBe("");
		await new Promise((r) => setTimeout(r, 0));
	});

	it("X08 MathML that cannot be converted to an equation is a failure, with a readable message", async () => {
		for (const out of ["not xml at all <<", "<math xmlns=\"http://www.w3.org/1998/Math/MathML\"><mrow><mi>a</mi></mrow>", "<div>no math here</div>"]) {
			const { zip, problems } = await runMath(mathDeck(...pages()), () => out);
			expect(await shape(zip, 2, "eq1")).not.toContain("a14:m");
			expect(texts(await shape(zip, 2, "eq1"))).toEqual(["\\frac{a}{b}"]);
			expect(problems).toHaveLength(1);
			expect(problems[0]).toMatchObject({ kind: "math", page: 2, elementId: "eq1" });
			expect(problems[0]?.detail.length).toBeGreaterThan(0);
		}
	});

	it("X08 TeX that the bundled KaTeX rejects is text with a notice, and good TeX needs no notice", async () => {
		const { zip, problems } = await runMath(mathDeck([eq("e1", "\\frac{a")], [eq("e2", "\\frac{a}{b}")]));
		expect(texts(await shape(zip, 1, "e1"))).toEqual(["\\frac{a"]);
		expect(await shape(zip, 2, "e2")).toContain("<m:f>");
		expect(problems.map((p) => [p.kind, p.page, p.elementId])).toEqual([["math", 1, "e1"]]);
		expect(problems[0]?.detail).toMatch(/KaTeX|brace|Expected/i);
	});

	it("X08 a box with several equations keeps the good ones as equations and reports each broken one", async () => {
		const picky: MathRender = (tex) => {
			if (tex.includes("BAD")) throw new Error("no BAD");
			return kx(tex);
		};
		const { zip, problems } = await runMath(mathDeck([eq("m", "a+b", "BAD1", "c^2", "BAD2")]), picky);
		const xml = await read(zip, "ppt/slides/slide1.xml");
		expect(xml).toContain("<mc:AlternateContent");
		const sp = await shape(zip, 1, "m");
		expect(sp.match(/<a14:m /g)).toHaveLength(2);
		expect(texts(sp)).toContain("BAD1");
		expect(texts(sp)).toContain("BAD2");
		expect(problems.map((p) => [p.page, p.elementId])).toEqual([[1, "m"], [1, "m"]]);
	});

	it("X08 when every equation of the file fails the export still succeeds, with no equation parts and one notice each", async () => {
		const boom: MathRender = () => {
			throw new TypeError("renderer is not defined");
		};
		const { zip, problems } = await runMath(mathDeck([eq("a", "x"), text("t", "plain")], [eq("b", "y", "z")]), boom);
		for (const n of [1, 2]) expect(await read(zip, `ppt/slides/slide${n}.xml`)).not.toMatch(/a14:m|m:oMath|AlternateContent/);
		expect(problems.map((p) => [p.page, p.elementId])).toEqual([[1, "a"], [2, "b"], [2, "b"]]);
		expect(problems.every((p) => p.detail.includes("renderer is not defined"))).toBe(true);
	});

	it("X08 an equation on the master is reported against page 0", async () => {
		const boom: MathRender = () => {
			throw new Error("no renderer");
		};
		const deck = { ...mathDeck([text("t1", "Body")]), master: { on: true, elements: [eq("mq", "E=mc^2")] } };
		const { zip, problems } = await runMath(deck, boom);
		expect(await read(zip, "ppt/slides/slide1.xml")).toContain("Body");
		expect(Object.keys(zip.files).some((n) => /ppt\/slideLayouts\/.*\.xml$/.test(n))).toBe(true);
		expect(problems.map((p) => [p.kind, p.page, p.elementId])).toEqual([["math", 0, "mq"]]);
	});

	it("X08 turning equations off on purpose (mathml: null) writes text and is not a problem", async () => {
		const { zip, problems } = await runMath(mathDeck(...pages()), null);
		expect(texts(await shape(zip, 2, "eq1"))).toEqual(["\\frac{a}{b}"]);
		expect(problems).toEqual([]);
	});
});
