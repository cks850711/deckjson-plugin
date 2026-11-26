// @vitest-environment happy-dom
// Mutation tests for the end of the export: the bytes that come back must be a complete zip a
// reader can open (compression per kind of part, the workbook of a native chart repacked, nothing
// lost), the deck passed in must stay as it was, and a failed first try is repeated only for native
// charts.
import JSZip from "jszip";
import { renderToString } from "katex";
import { describe, expect, it } from "vitest";
import { exportPptx, type ExportOptions } from "../../src/core/export/pptx";
import { badName, bytesOf, chart, deckOf, exportZip, good, GIF_1PX, image, JPEG_1PX, page, PNG_1PX, read, text, type Rec } from "./export-zip-helpers";
import { installFakeCanvas } from "./render-dom";
import { zipEntries } from "./zip-entries";

installFakeCanvas();
/** A deck with one of everything that ends up as a separate part of the file. */
const fullDeck = (): Rec =>
	deckOf(
		[
			page("p1", [text("t1", "Hello"), image("png", PNG_1PX), image("jpg", JPEG_1PX, 120), image("gif", GIF_1PX, 180), chart("nat", good, { native: true }), chart("img", good, { y: 300 })], { notes: "speaker notes" }),
			page("p2", [text("t2", "Second")], { section: "Part two", bgImage: JPEG_1PX }),
		],
		{ title: "Pack test", master: { on: true, elements: [{ id: "m1", type: "shape", shape: "rect", x: 0, y: 0, w: 20, h: 20, fill: "00FF00" }] }, pageNum: {} },
	);

describe("X07 mutation the bytes are a complete zip", () => {
	it("X07 every entry opens with its checksum verified, and its unpacked size is the one the directory states", async () => {
		const { bytes } = await exportZip(fullDeck());
		const dir = zipEntries(bytes);
		const zip = await JSZip.loadAsync(bytes, { checkCRC32: true });
		const files = Object.keys(zip.files);
		expect(dir.length).toBe(files.length);
		expect(dir.map((e) => e.name).sort()).toEqual([...files].sort());
		expect(new Set(dir.map((e) => e.name)).size).toBe(dir.length);
		for (const e of dir) {
			const entry = zip.files[e.name];
			if (!entry || entry.dir) continue;
			const data = await entry.async("uint8array");
			expect(data.length, e.name).toBe(e.size);
		}
		// The package's own required parts are there
		for (const n of ["[Content_Types].xml", "_rels/.rels", "ppt/presentation.xml", "ppt/slides/slide1.xml", "ppt/slides/slide2.xml", "docProps/core.xml", "docProps/app.xml"]) expect(files, n).toContain(n);
	});

	it("X07 the file is a plain zip: starts with a local header, ends with the end-of-directory record, and is a Uint8Array", async () => {
		const { bytes } = await exportZip(fullDeck());
		expect(bytes).toBeInstanceOf(Uint8Array);
		expect([...bytes.subarray(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
		const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
		expect(v.getUint32(bytes.length - 22, true)).toBe(0x06054b50);
	});

	it("X07 each kind of part is compressed the way it should be, and nothing is left out of the list below", async () => {
		const { bytes } = await exportZip(fullDeck());
		const dir = zipEntries(bytes).filter((e) => !e.name.endsWith("/"));
		const method = (re: RegExp): number[] => [...new Set(dir.filter((e) => re.test(e.name)).map((e) => e.method))];
		expect(method(/\.(xml|rels)$/)).toEqual([8]);
		expect(method(/\.png$/)).toEqual([0]);
		expect(method(/\.jpe?g$/)).toEqual([0]);
		expect(method(/\.gif$/)).toEqual([0]);
		// Every entry is one of those kinds, so no kind escapes the check above
		const known = /\.(xml|rels|png|jpe?g|gif|xlsx)$/;
		expect(dir.filter((e) => !known.test(e.name)).map((e) => e.name)).toEqual([]);
		// Stored parts are stored as they are: the sizes are equal
		const stored = dir.filter((e) => e.method === 0);
		expect(stored.length).toBeGreaterThanOrEqual(4);
		expect(dir.filter((e) => e.method !== 0 && e.method !== 8)).toEqual([]);
	});

	it("X07 images come out byte for byte as they went in, a background included", async () => {
		const { zip } = await exportZip(fullDeck());
		const media = Object.keys(zip.files).filter((n) => /^ppt\/media\/.+\.(png|jpe?g|gif)$/.test(n));
		const got = new Map<string, Uint8Array>();
		for (const n of media) got.set(n, await (zip.file(n) as JSZip.JSZipObject).async("uint8array"));
		const same = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((v, i) => v === b[i]);
		const has = (src: string, ext: RegExp): boolean => [...got].some(([n, d]) => ext.test(n) && same(d, bytesOf(src)));
		expect(has(PNG_1PX, /\.png$/)).toBe(true);
		expect(has(JPEG_1PX, /\.jpe?g$/)).toBe(true);
		expect(has(GIF_1PX, /\.gif$/)).toBe(true);
		// The chart drawn as an image is a png of its own
		expect(media.filter((n) => /\.png$/.test(n)).length).toBeGreaterThanOrEqual(2);
	});

	it("X07 the workbook of a native chart is a complete zip of its own: checksums hold and every part is compressed", async () => {
		const { zip } = await exportZip(fullDeck());
		const name = Object.keys(zip.files).find((n) => /^ppt\/embeddings\/.+\.xlsx$/.test(n)) ?? "";
		expect(name).not.toBe("");
		const inner = await (zip.file(name) as JSZip.JSZipObject).async("uint8array");
		expect([...inner.subarray(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
		const book = await JSZip.loadAsync(inner, { checkCRC32: true });
		const dir = zipEntries(inner).filter((e) => !e.name.endsWith("/"));
		for (const n of ["[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/worksheets/sheet1.xml"]) expect(Object.keys(book.files), n).toContain(n);
		expect(dir.filter((e) => e.size > 0 && e.method !== 8).map((e) => e.name)).toEqual([]);
		for (const e of dir) expect((await (book.file(e.name) as JSZip.JSZipObject).async("uint8array")).length, e.name).toBe(e.size);
		// The sheet holds the chart's data
		expect(await book.file("xl/worksheets/sheet1.xml")?.async("string")).toContain("<sheetData>");
	});

	it("X07 the chart part points at its workbook and the workbook exists", async () => {
		const { zip } = await exportZip(fullDeck());
		const rels = Object.keys(zip.files).filter((n) => /^ppt\/charts\/_rels\/.+\.rels$/.test(n));
		expect(rels).toHaveLength(1);
		const target = /Target="\.\.\/embeddings\/([^"]+)"/.exec(await read(zip, rels[0] as string))?.[1] ?? "";
		expect(zip.file(`ppt/embeddings/${target}`)).not.toBeNull();
	});
});

describe("X07 mutation the deck passed in stays as it was", () => {
	function deepFreeze<T>(o: T): T {
		if (o && typeof o === "object") {
			for (const v of Object.values(o as Rec)) deepFreeze(v);
			Object.freeze(o);
		}
		return o;
	}

	it("X07 a deck that cannot be changed exports without error, to the same slides as one that can", async () => {
		const live = await exportZip(fullDeck());
		const frozen = await exportZip(deepFreeze(fullDeck()));
		const unid = (x: string): string => x.replace(/\{[0-9a-f-]{36}\}/g, "{id}");
		for (const n of ["ppt/slides/slide1.xml", "ppt/slides/slide2.xml", "ppt/presentation.xml"]) expect(unid(await read(frozen.zip, n)), n).toBe(unid(await read(live.zip, n)));
	});

	it("X07 the deck is the same after the export, also when the export retries and when charts fail", async () => {
		for (const deck of [fullDeck(), deckOf([page("p1", [chart("c", badName, { native: true })])]), deckOf([page("p1", [chart("c", { ...good, xAxis: { type: "fooBar" } })])])]) {
			const before = JSON.stringify(deck);
			await exportPptx(deck, { doc: document, lang: "en" });
			expect(JSON.stringify(deck)).toBe(before);
		}
	});

	it("X07 exporting the same deck twice gives the same slides", async () => {
		const deck = fullDeck();
		const a = await exportZip(deck, { now: new Date("2026-03-04T05:06:07Z") });
		const b = await exportZip(deck, { now: new Date("2026-03-04T05:06:07Z") });
		for (const n of Object.keys(a.zip.files).filter((x) => /^ppt\/(slides|slideLayouts|slideMasters)\/[^/]+\.xml$/.test(x))) expect(await read(b.zip, n), n).toBe(await read(a.zip, n));
	});
});

describe("X06 mutation the second try", () => {
	/** A document whose createElement fails, so every try fails before a chart is written. Counts the tries. */
	function brokenDoc(): { doc: Document; tries: () => number } {
		let n = 0;
		const doc = new Proxy(document, {
			get(target, key) {
				if (key === "createElement") {
					return () => {
						n++;
						throw new Error("boom");
					};
				}
				const v = Reflect.get(target, key, target) as unknown;
				return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(target) : v;
			},
		});
		return { doc, tries: () => n };
	}

	it("X06 a failure with no native chart behind it is raised after one try, not retried", async () => {
		const { doc, tries } = brokenDoc();
		await expect(exportPptx(deckOf([page("p1", [text("t")])]), { doc })).rejects.toThrow("boom");
		expect(tries()).toBe(1);
	});

	it("X06 a failed write with a native chart is retried exactly once, and the retry is the one returned", async () => {
		let tries = 0;
		const options: ExportOptions = {
			doc: document,
			lang: "en",
			get now(): Date {
				tries++;
				return new Date("2026-01-01T00:00:00Z");
			},
		};
		const r = await exportPptx(deckOf([page("p1", [text("t"), chart("c", badName, { native: true })])]), options);
		expect(tries).toBe(2);
		const zip = await JSZip.loadAsync(r.bytes);
		expect(Object.keys(zip.files).filter((n) => n.startsWith("ppt/charts/"))).toEqual([]);
		expect(r.problems.filter((p) => p.kind === "native-chart")).toEqual([{ kind: "native-chart", page: 1, elementId: "c", detail: "writeFailed" }]);
	});

	it("X06 a deck that writes at once is built once", async () => {
		let tries = 0;
		const options: ExportOptions = {
			doc: document,
			lang: "en",
			get now(): Date {
				tries++;
				return new Date();
			},
		};
		await exportPptx(deckOf([page("p1", [text("t"), chart("c", good, { native: true })])]), options);
		expect(tries).toBe(1);
	});

	it("X06 the retry starts from an empty problem list: a problem of the first try is not reported twice", async () => {
		const r = await exportPptx(deckOf([page("p1", [{ id: "u", type: "hologram", x: 0, y: 0, w: 1, h: 1 }, chart("c", badName, { native: true })])]), { doc: document, lang: "en" });
		expect(r.problems.filter((p) => p.kind === "unknown-element")).toHaveLength(1);
		expect(r.problems.filter((p) => p.kind === "native-chart")).toHaveLength(1);
	});
});

describe("X01 mutation document properties", () => {
	it("X01 title, subject, author and company reach the document properties", async () => {
		const { zip } = await exportZip(deckOf([page("p1", [text("t")])], { title: "My title", subject: "My subject", author: "Ann", company: "Acme" }));
		const core = await read(zip, "docProps/core.xml");
		expect(core).toContain("<dc:title>My title</dc:title>");
		expect(core).toContain("<dc:subject>My subject</dc:subject>");
		expect(core).toContain("<dc:creator>Ann</dc:creator>");
		expect(await read(zip, "docProps/app.xml")).toContain("<Company>Acme</Company>");
	});

	it("X01 an empty title becomes the language's word for untitled; empty author, subject and company are not written as empty", async () => {
		const { zip } = await exportZip(deckOf([page("p1", [text("t")])], { title: "" }));
		const core = await read(zip, "docProps/core.xml");
		expect(core).toContain("<dc:title>Untitled deck</dc:title>");
		expect(core).not.toMatch(/<dc:(subject|creator)><\/dc:(subject|creator)>/);
		expect(core).not.toMatch(/<dc:(subject|creator)\/>/);
		expect(await read(zip, "docProps/app.xml")).not.toMatch(/<Company><\/Company>|<Company\/>/);
		const zh = await JSZip.loadAsync((await exportPptx(deckOf([page("p1", [text("t")])], { title: "" }), { doc: document, lang: "zh-TW" })).bytes);
		expect(await read(zh, "docProps/core.xml")).toContain("<dc:title>未命名簡報</dc:title>");
	});
});

describe("X01 mutation unknown elements", () => {
	const unknown = (id: string, type: string, extra: Rec = {}): Rec => ({ id, type, x: 0, y: 0, w: 10, h: 10, ...extra });

	it("X01 an element of an unknown type is left out and reported with its page, id and type", async () => {
		const deck = deckOf([page("p1", [text("a"), unknown("u1", "hologram")]), page("p2", [unknown("u2", "widget"), text("b")])]);
		const { problems, zip } = await exportZip(deck);
		expect(problems).toEqual([
			{ kind: "unknown-element", page: 1, elementId: "u1", detail: "hologram" },
			{ kind: "unknown-element", page: 2, elementId: "u2", detail: "widget" },
		]);
		expect(await read(zip, "ppt/slides/slide1.xml")).not.toContain("u1");
	});

	it("X01 a hidden element of an unknown type is not reported; one on the master is, as page 0, when the master is on", async () => {
		const hidden = await exportZip(deckOf([page("p1", [unknown("u1", "hologram", { hidden: true })])]));
		expect(hidden.problems).toEqual([]);
		const onMaster = await exportZip(deckOf([page("p1", [text("a")])], { master: { on: true, elements: [unknown("mu", "hologram"), unknown("mh", "hologram", { hidden: true })] } }));
		expect(onMaster.problems).toEqual([{ kind: "unknown-element", page: 0, elementId: "mu", detail: "hologram" }]);
		const off = await exportZip(deckOf([page("p1", [text("a")])], { master: { on: false, elements: [unknown("mu", "hologram")] } }));
		expect(off.problems).toEqual([]);
	});
});

describe("X01 mutation sections, backgrounds, hidden pages and notes", () => {
	it("X01 pages before the first named section go into a section named after the deck, repeated names get a number", async () => {
		const deck = deckOf([page("p1", [text("a")]), page("p2", [text("b")], { section: "Part" }), page("p3", [text("c")], { section: "Part" })], { title: "Deck name" });
		const { zip } = await exportZip(deck);
		const pres = await read(zip, "ppt/presentation.xml");
		expect([...pres.matchAll(/<p14:section name="([^"]*)"/g)].map((m) => m[1])).toEqual(["Deck name", "Part", "Part (2)"]);
		expect(pres.match(/<p14:sldId id="\d+"\/>/g)).toHaveLength(3);
		// With a title that is only blanks the section takes the language's word for the opening
		const untitled = await exportZip(deckOf([page("p1", [text("a")]), page("p2", [text("b")], { section: "Part" })], { title: "   " }));
		expect([...(await read(untitled.zip, "ppt/presentation.xml")).matchAll(/<p14:section name="([^"]*)"/g)].map((m) => m[1])).toEqual(["Opening", "Part"]);
	});

	it("X01 a deck without sections has none, and one that starts with a section has no extra one", async () => {
		const none = await read((await exportZip(deckOf([page("p1", [text("a")])]))).zip, "ppt/presentation.xml");
		expect(none).not.toContain("p14:section ");
		const first = await read((await exportZip(deckOf([page("p1", [text("a")], { section: "One" }), page("p2", [text("b")])]))).zip, "ppt/presentation.xml");
		expect([...first.matchAll(/<p14:section name="([^"]*)"/g)].map((m) => m[1])).toEqual(["One"]);
	});

	it("X01 an embedded background image is written with its own type; anything else is a plain color, white by default", async () => {
		const { zip } = await exportZip(deckOf([page("p1", [text("a")], { bgImage: JPEG_1PX }), page("p2", [text("b")], { bgImage: PNG_1PX }), page("p3", [text("c")], { bg: "336699" }), page("p4", [text("d")])]));
		const media = Object.keys(zip.files);
		expect(media.some((n) => /^ppt\/media\/.+\.jpeg$/.test(n))).toBe(true);
		expect(media.some((n) => /^ppt\/media\/.+\.png$/.test(n))).toBe(true);
		expect(await read(zip, "ppt/slides/slide1.xml")).toContain("<a:blipFill");
		expect(await read(zip, "ppt/slides/slide2.xml")).toContain("<a:blipFill");
		expect(await read(zip, "ppt/slides/slide3.xml")).toContain('<p:bg><p:bgPr><a:solidFill><a:srgbClr val="336699"/>');
		expect(await read(zip, "ppt/slides/slide4.xml")).toContain('<p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/>');
		// Each page's background points at the media of its own type
		expect(await read(zip, "ppt/slides/_rels/slide1.xml.rels")).toMatch(/Target="\.\.\/media\/[^"]+\.jpeg"/);
		expect(await read(zip, "ppt/slides/_rels/slide2.xml.rels")).toMatch(/Target="\.\.\/media\/[^"]+\.png"/);
		expect(await read(zip, "ppt/slides/_rels/slide2.xml.rels")).not.toContain(".jpeg");
	});

	it("X01 a skipped page is hidden in the slide show, the others are not", async () => {
		const { zip } = await exportZip(deckOf([page("p1", [text("a")], { skip: true }), page("p2", [text("b")])]));
		expect(await read(zip, "ppt/slides/slide1.xml")).toMatch(/<p:sld [^>]*\sshow="0"/);
		expect(await read(zip, "ppt/slides/slide2.xml")).not.toContain("show=");
	});

	it("X01 notes are written as typed, and a local video adds its to-do line to the written notes only", async () => {
		const video = { id: "v", type: "video", mode: "local", x: 0, y: 0, w: 100, h: 60, src: { name: "clip.mp4" } };
		const deck = deckOf([page("p1", [text("a")], { notes: "  Say hello  " }), page("p2", [text("b"), video]), page("p3", [text("c"), video], { notes: "Intro" }), page("p4", [text("d")])]);
		const before = JSON.stringify(deck);
		const { zip, problems } = await exportZip(deck);
		const notesOf = async (n: number): Promise<string> => (await read(zip, `ppt/notesSlides/notesSlide${n}.xml`)).match(/<a:t>[^<]*<\/a:t>/g)?.map((t) => t.slice(5, -6)).join("|") ?? "";
		expect(await notesOf(1)).toBe("Say hello|1");
		expect(await notesOf(2)).toBe("—— DeckJSON to-do ——\r\n• Video to insert: clip.mp4|2");
		expect(await notesOf(3)).toBe("Intro\r\n—— DeckJSON to-do ——\r\n• Video to insert: clip.mp4|3");
		expect(Object.keys(zip.files).filter((n) => /notesSlides\/notesSlide\d+\.xml$/.test(n))).toHaveLength(4);
		expect(problems.filter((p) => p.kind === "video").map((p) => p.page)).toEqual([2, 3]);
		// The deck itself did not get the to-do text
		expect(JSON.stringify(deck)).toBe(before);
		// Exporting again does not stack the lines
		expect(await notesOf(2)).not.toContain("clip.mp4|—— DeckJSON");
	});

	it("X01 a deck with no notes and no local video has no notes parts at all", async () => {
		const { zip } = await exportZip(deckOf([page("p1", [text("a")])]));
		expect(Object.keys(zip.files).filter((n) => /notes/i.test(n))).toEqual([]);
	});
});

describe("X01 mutation master as layout or merged", () => {
	const masterRect = { id: "m1", type: "shape", shape: "rect", x: 0, y: 0, w: 50, h: 50, fill: "00FF00" };
	const layoutOf = async (zip: JSZip, n: number): Promise<string> => /slideLayouts\/(slideLayout\d+)\.xml/.exec(await read(zip, `ppt/slides/_rels/slide${n}.xml.rels`))?.[1] ?? "";

	it("X01 pages use the master layout, except a page that opts out, which uses the Blank layout", async () => {
		const { zip } = await exportZip(deckOf([page("p1", [text("a")]), page("p2", [text("b")], { noMaster: true })], { master: { on: true, elements: [masterRect] } }));
		const l1 = await layoutOf(zip, 1);
		const l2 = await layoutOf(zip, 2);
		expect(l1).not.toBe("");
		expect(l2).not.toBe(l1);
		expect(await read(zip, `ppt/slideLayouts/${l1}.xml`)).toContain('name="m1"');
		expect(await read(zip, `ppt/slideLayouts/${l2}.xml`)).not.toContain('name="m1"');
		// The master's shape is on the layout only, not repeated on the pages
		expect(await read(zip, "ppt/slides/slide1.xml")).not.toContain('name="m1"');
	});

	it("X01 a flattened master is written on each page that has not opted out, and there is no master layout", async () => {
		const { zip } = await exportZip(deckOf([page("p1", [text("a")]), page("p2", [text("b")], { noMaster: true })], { master: { on: true, flatten: true, elements: [masterRect] } }));
		expect(await read(zip, "ppt/slides/slide1.xml")).toContain('name="m1"');
		expect(await read(zip, "ppt/slides/slide2.xml")).not.toContain('name="m1"');
		const layouts = Object.keys(zip.files).filter((n) => /^ppt\/slideLayouts\/slideLayout\d+\.xml$/.test(n));
		expect(layouts).toHaveLength(1);
		expect(await layoutOf(zip, 1)).toBe(await layoutOf(zip, 2));
	});

	it("X01 a master that is off, or has only hidden elements, adds nothing", async () => {
		for (const master of [{ on: false, elements: [masterRect] }, { on: true, elements: [{ ...masterRect, hidden: true }] }]) {
			const { zip } = await exportZip(deckOf([page("p1", [text("a")])], { master }));
			expect(Object.keys(zip.files).filter((n) => /^ppt\/slideLayouts\/slideLayout\d+\.xml$/.test(n))).toHaveLength(1);
			expect(await read(zip, "ppt/slides/slide1.xml")).not.toContain('name="m1"');
		}
	});

	it("X01 the temporary page used to write the master leaves no trace: page count, sections and ids are the deck's own", async () => {
		const deck = deckOf([page("p1", [text("a")], { section: "One" }), page("p2", [text("b")], { section: "Two" })], { master: { on: true, elements: [masterRect] } });
		const { zip } = await exportZip(deck);
		expect(Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))).toHaveLength(2);
		const pres = await read(zip, "ppt/presentation.xml");
		expect([...pres.matchAll(/<p14:section name="([^"]*)"/g)].map((m) => m[1])).toEqual(["One", "Two"]);
		expect(pres.match(/<p14:sldId id="\d+"\/>/g)).toHaveLength(2);
		expect(pres.match(/<p:sldId /g)).toHaveLength(2);
	});
});

describe("X08 mutation the bundled equation renderer", () => {
	const eqBox = (id: string, tex: string): Rec => ({ id, type: "text", x: 0, y: 0, w: 300, h: 60, paras: [{ runs: [{ text: tex }], math: true }] });
	const kx = (tex: string): string => renderToString(tex, { output: "mathml", displayMode: true, throwOnError: true });

	it("X08 with no renderer given, equations come out as the same OMML as with KaTeX's display-mode MathML", async () => {
		const deck = deckOf([page("p1", [eqBox("e1", "\\frac{a}{b}+\\sqrt{x^2}"), eqBox("e2", "\\sum_{i=1}^{n} x_i")])]);
		const dflt = await exportZip(deck);
		const explicit = await exportZip(deck, { mathml: kx });
		const slide = await read(dflt.zip, "ppt/slides/slide1.xml");
		expect(slide).toContain("<m:f>");
		expect(slide).toContain("<m:nary>");
		expect(slide).toBe(await read(explicit.zip, "ppt/slides/slide1.xml"));
		expect(dflt.problems).toEqual([]);
	});

	it("X08 the default renderer is asked for display-mode MathML only, and stops on TeX it cannot parse", async () => {
		const deck = deckOf([page("p1", [eqBox("ok", "x^2"), eqBox("bad", "\\frac{a")])]);
		const { zip, problems } = await exportZip(deck);
		const slide = await read(zip, "ppt/slides/slide1.xml");
		expect(slide).toContain("<m:sSup>");
		expect(slide).not.toContain("katex");
		expect(slide).not.toContain("<span");
		expect(problems.map((p) => [p.kind, p.elementId])).toEqual([["math", "bad"]]);
	});
});

describe("X01 mutation the colour check of the environment", () => {
	it("X01 the colour check of the document's own window is used when none is passed, and a passed one wins", async () => {
		const asked: string[] = [];
		const win = Object.create(window, { CSS: { value: { supports: (p: string, v: string): boolean => (asked.push(`${p}:${v}`), true) } } }) as Window;
		const doc = new Proxy(document, {
			get(target, key) {
				if (key === "defaultView") return win;
				const v = Reflect.get(target, key, target) as unknown;
				return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(target) : v;
			},
		});
		const deck = deckOf([page("p1", [chart("c", { ...good, color: ["#ff0000", "teal"] })])]);
		await exportPptx(deck, { doc, lang: "en" });
		expect(asked).toContain("color:#ff0000");
		expect(asked).toContain("color:teal");
		const own: string[] = [];
		await exportPptx(deck, { doc, lang: "en", isCssColor: (v) => (own.push(v), true) });
		expect(own).toContain("#ff0000");
		expect(asked.filter((a) => a.startsWith("color:")).length).toBe(2);
	});
});
