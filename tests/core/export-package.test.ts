// @vitest-environment happy-dom
// Mutation tests for package.ts: the repairs applied to the package after the export library has
// written it (slide size, notes parts, content types, layouts and masters). Some run on a whole
// export, some call postProcess() on a hand-made package so that markup the library does not write
// in the cases tried here can still be checked.
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { postProcess, type PackageContext } from "../../src/core/export/package";
import { exportPptx } from "../../src/core/export/pptx";
import { labelsFor } from "../../src/core/render/labels";
import { normalizeDeck } from "../../src/core/model/normalize";
import type { Deck } from "../../src/core/model/types";

type Rec = Record<string, unknown>;
const text = (id: string, t = "x"): Rec => ({ id, type: "text", x: 0, y: 0, w: 100, h: 40, paras: [{ runs: [{ text: t }] }] });
const PNG_1PX = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const good: Rec = { xAxis: { type: "category", data: ["a", "b"] }, yAxis: { type: "value" }, series: [{ type: "bar", data: [1, 2] }] };

async function build(deck: Rec): Promise<JSZip> {
	return JSZip.loadAsync((await exportPptx({ format: "deckjson", version: 1, ...deck }, { doc: document, lang: "en" })).bytes);
}
const read = async (zip: JSZip, name: string): Promise<string> => (await zip.file(name)?.async("string")) ?? "";
const pagesOf = (n: number, withNotes: number[] = [], extra: (i: number) => Rec[] = () => []): Rec[] =>
	Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, ...(withNotes.includes(i + 1) ? { notes: `notes ${i + 1}` } : {}), elements: [text(`t${i + 1}`), ...extra(i)] }));
const names = (zip: JSZip): string[] => Object.keys(zip.files);
const count = (s: string, re: RegExp): number => (s.match(re) ?? []).length;
/** Text between the tags of a part; the parts below hold none, so anything here was left behind by an edit. */
const strayText = (xml: string): string => xml.replace(/<[^>]*>/g, "").trim();

describe("X01 mutation slide size", () => {
	it("X01 a standard stage writes the exact EMU size and its OOXML type, once", async () => {
		const pres = await read(await build({ pages: pagesOf(1) }), "ppt/presentation.xml");
		expect(count(pres, /<p:sldSz/g)).toBe(1);
		expect(pres).toContain('<p:sldSz cx="12192000" cy="6858000" type="screen16x9"/>');
		const other = await read(await build({ stage: { w: 960, h: 720 }, pages: pagesOf(1) }), "ppt/presentation.xml");
		expect(other).toContain('<p:sldSz cx="9144000" cy="6858000" type="screen4x3"/>');
	});

	it("X01 a stage that is no standard size writes the size without a type, which would contradict it", async () => {
		const pres = await read(await build({ stage: { w: 1000, h: 500 }, pages: pagesOf(1) }), "ppt/presentation.xml");
		expect(count(pres, /<p:sldSz/g)).toBe(1);
		expect(pres).toContain('<p:sldSz cx="9525000" cy="4762500"/>');
		expect(pres).not.toMatch(/<p:sldSz[^>]*type=/);
	});
});

describe("X01 mutation notes parts", () => {
	it("X01 with notes: one notes master list between the slide masters and the slides, its own theme, and the notes relationships stay", async () => {
		const zip = await build({ pages: pagesOf(12, [3, 11]) });
		const pres = await read(zip, "ppt/presentation.xml");
		expect(count(pres, /<p:notesMasterIdLst>/g)).toBe(1);
		const at = (s: string): number => pres.indexOf(s);
		expect(at("</p:sldMasterIdLst>")).toBeGreaterThan(-1);
		expect(at("<p:notesMasterIdLst>")).toBe(at("</p:sldMasterIdLst>") + "</p:sldMasterIdLst>".length);
		expect(at("<p:sldIdLst>")).toBeGreaterThan(at("</p:notesMasterIdLst>"));
		// The notes master has a theme of its own, a copy of the first one
		expect(await read(zip, "ppt/theme/theme2.xml")).toBe(await read(zip, "ppt/theme/theme1.xml"));
		expect(await read(zip, "ppt/theme/theme2.xml")).toContain("<a:theme");
		const nrels = await read(zip, "ppt/notesMasters/_rels/notesMaster1.xml.rels");
		expect(nrels).toContain('Target="../theme/theme2.xml"');
		expect(nrels).not.toContain("theme1.xml");
		const ct = await read(zip, "[Content_Types].xml");
		expect(count(ct, /PartName="\/ppt\/theme\/theme2\.xml"/g)).toBe(1);
		// The override is added at the end of the list, not at the start of the file
		expect(ct.startsWith("<?xml")).toBe(true);
		expect(ct.endsWith('<Override PartName="/ppt/theme/theme2.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/></Types>')).toBe(true);
		expect(pres.startsWith("<?xml")).toBe(true);
		expect(pres).toContain("</p:sldIdLst><p:sldSz");
		expect(strayText(pres)).toBe("");
		expect(await read(zip, "ppt/_rels/presentation.xml.rels")).toContain("notesMaster1.xml");
		expect(await read(zip, "ppt/slides/_rels/slide3.xml.rels")).toContain("notesSlide");
		expect(await read(zip, "ppt/notesSlides/notesSlide3.xml")).toContain("notes 3");
	});

	it("X01 without notes: every notes part, folder, relationship and content type is gone, on slide 1 and on slides 10 and above", async () => {
		const zip = await build({ pages: pagesOf(12) });
		expect(names(zip).filter((n) => /notes/i.test(n))).toEqual([]);
		expect(names(zip)).not.toContain("ppt/theme/theme2.xml");
		const pres = await read(zip, "ppt/presentation.xml");
		expect(pres).not.toContain("notesMaster");
		expect(pres).toContain("<p:sldIdLst>");
		expect(strayText(pres)).toBe("");
		expect(await read(zip, "ppt/_rels/presentation.xml.rels")).not.toMatch(/notes/i);
		expect(strayText(await read(zip, "ppt/_rels/presentation.xml.rels"))).toBe("");
		expect(await read(zip, "ppt/_rels/presentation.xml.rels")).toContain("slideMaster1.xml");
		for (const n of [1, 2, 9, 10, 11, 12]) {
			const rels = await read(zip, `ppt/slides/_rels/slide${n}.xml.rels`);
			expect(rels, `slide ${n}`).not.toMatch(/notes/i);
			expect(rels, `slide ${n}`).toContain("slideLayout1.xml");
			expect(strayText(rels), `slide ${n}`).toBe("");
		}
		const ct = await read(zip, "[Content_Types].xml");
		expect(ct).not.toMatch(/notes|theme2/i);
		expect(ct).toContain('PartName="/ppt/slides/slide12.xml"');
		expect(strayText(ct)).toBe("");
	});
});

describe("X01 mutation content types", () => {
	const partsOf = async (zip: JSZip): Promise<{ overrides: string[]; defaults: string[]; ct: string }> => {
		const ct = await read(zip, "[Content_Types].xml");
		return { ct, overrides: [...ct.matchAll(/<Override PartName="\/([^"]+)"/g)].map((m) => m[1] ?? ""), defaults: [...ct.matchAll(/<Default Extension="([^"]+)"/g)].map((m) => m[1] ?? "") };
	};

	it("X01 every override names a part that exists, and every part has a content type", async () => {
		const zip = await build({ pages: pagesOf(4, [2], (i) => (i === 0 ? [{ id: "img", type: "image", x: 0, y: 50, w: 50, h: 50, dataUrl: PNG_1PX }, { id: "ch", type: "chart", x: 0, y: 100, w: 300, h: 200, option: good, native: true }] : [])) });
		const { overrides, defaults, ct } = await partsOf(zip);
		expect(strayText(ct)).toBe("");
		expect(overrides.filter((p) => !zip.file(p))).toEqual([]);
		const files = names(zip).filter((n) => !zip.files[n]?.dir);
		const typed = (n: string): boolean => overrides.includes(n) || defaults.includes((n.split(".").pop() ?? "").toLowerCase());
		expect(files.filter((n) => !typed(n))).toEqual([]);
		expect(overrides).toContain("ppt/slides/slide4.xml");
	});

	it("X01 an extension that no part uses is not declared, and one that is used is", async () => {
		const plain = await partsOf(await build({ pages: pagesOf(2) }));
		expect(plain.defaults.sort()).toEqual(["rels", "xml"]);
		const withImage = await partsOf(await build({ pages: pagesOf(1, [], () => [{ id: "img", type: "image", x: 0, y: 50, w: 50, h: 50, dataUrl: PNG_1PX }]) }));
		expect(withImage.defaults).toContain("png");
		const withChart = await partsOf(await build({ pages: pagesOf(1, [], () => [{ id: "ch", type: "chart", x: 0, y: 100, w: 300, h: 200, option: good, native: true }]) }));
		expect(withChart.defaults).toContain("xlsx");
	});

	it("X01 scaffold folders with nothing in them are removed, folders with parts are kept", async () => {
		const plain = await build({ pages: pagesOf(1) });
		for (const d of ["ppt/charts/", "ppt/embeddings/", "ppt/media/"]) expect(names(plain), d).not.toContain(d);
		const img = await build({ pages: pagesOf(1, [], () => [{ id: "img", type: "image", x: 0, y: 50, w: 50, h: 50, dataUrl: PNG_1PX }]) });
		expect(names(img).some((n) => n.startsWith("ppt/media/") && !n.endsWith("/"))).toBe(true);
		expect(names(img)).not.toContain("ppt/charts/");
		const chart = await build({ pages: pagesOf(1, [], () => [{ id: "ch", type: "chart", x: 0, y: 100, w: 300, h: 200, option: good, native: true }]) });
		expect(names(chart).some((n) => n.startsWith("ppt/charts/") && n.endsWith(".xml"))).toBe(true);
		expect(names(chart).some((n) => n.startsWith("ppt/embeddings/") && n.endsWith(".xlsx"))).toBe(true);
		expect(names(chart)).not.toContain("ppt/media/");
	});
});

const pageFooter = { pageNum: {}, date: { fmt: "fixed", text: "D" } };
const masterRect = { id: "m1", type: "shape", shape: "rect", x: 0, y: 0, w: 50, h: 50, fill: "00FF00" };
const layoutFiles = (zip: JSZip): string[] => names(zip).filter((n) => /^ppt\/slideLayouts\/slideLayout\d+\.xml$/.test(n)).sort();

describe("X01 mutation layouts and masters", () => {
	it("X01 without a master layout every layout is the Blank layout", async () => {
		const zip = await build({ pages: pagesOf(2) });
		const lay = layoutFiles(zip);
		expect(lay).toEqual(["ppt/slideLayouts/slideLayout1.xml"]);
		const xml = await read(zip, lay[0] ?? "");
		expect(xml).toContain('<p:sldLayout type="blank" xmlns:a=');
		expect(count(xml, /type="blank"/g)).toBe(1);
		expect(xml).toContain('<p:cSld name="Blank">');
	});

	it("X01 the layout that carries the master elements stays custom: no type, its own name, and its shapes are patched", async () => {
		const grad = { ...masterRect, grad: { type: "linear", angle: 90, stops: [{ pos: 0, color: "FF0000" }, { pos: 100, color: "0000FF" }] } };
		const zip = await build({ master: { on: true, elements: [grad] }, pages: pagesOf(2) });
		const lay = layoutFiles(zip);
		expect(lay).toHaveLength(2);
		const xmls = await Promise.all(lay.map((n) => read(zip, n)));
		const own = xmls.filter((x) => x.includes('name="m1"'));
		const plain = xmls.filter((x) => !x.includes('name="m1"'));
		expect(own).toHaveLength(1);
		expect(plain).toHaveLength(1);
		expect(own[0]).not.toMatch(/<p:sldLayout\s[^>]*type=/);
		expect(own[0]).not.toContain('<p:cSld name="Blank">');
		expect(own[0]).toMatch(/<p:cSld name="[^"]+">/);
		expect(own[0]).toContain("<a:gradFill");
		expect(own[0]).toContain('ang="5400000"');
		expect(plain[0]).toContain('<p:sldLayout type="blank"');
		expect(plain[0]).toContain('<p:cSld name="Blank">');
	});

	it("X01 with a flattened master there is no master layout, so all layouts are Blank", async () => {
		const zip = await build({ master: { on: true, flatten: true, elements: [masterRect] }, pages: pagesOf(1) });
		const xmls = await Promise.all(layoutFiles(zip).map((n) => read(zip, n)));
		expect(xmls.every((x) => x.includes('type="blank"') && x.includes('name="Blank"'))).toBe(true);
	});

	it("X01 no page number and no date: no footer placeholders in the master or the layouts, and the library's header-footer switch stays as it wrote it", async () => {
		const zip = await build({ master: { on: true, elements: [masterRect] }, pages: pagesOf(2) });
		const parts = ["ppt/slideMasters/slideMaster1.xml", ...layoutFiles(zip)];
		for (const n of parts) expect(await read(zip, n), n).not.toMatch(/type="(sldNum|dt)"/);
		expect(await read(zip, "ppt/slideMasters/slideMaster1.xml")).toContain('<p:hf sldNum="0" hdr="0" ftr="0" dt="0"/>');
		for (const n of layoutFiles(zip)) expect(await read(zip, n), n).not.toContain("<p:hf");
	});

	it("X01 with a page number and a date: full placeholders in the master, empty shells in every layout, header and footer off", async () => {
		const zip = await build({ ...pageFooter, master: { on: true, elements: [masterRect] }, pages: pagesOf(2) });
		const master = await read(zip, "ppt/slideMasters/slideMaster1.xml");
		for (const kind of ["sldNum", "dt"]) {
			expect(count(master, new RegExp(`<p:ph type="${kind}"`, "g")), kind).toBe(1);
			const sp = [...master.matchAll(/<p:sp>[\s\S]*?<\/p:sp>/g)].map((m) => m[0]).find((s) => s.includes(`type="${kind}"`)) ?? "";
			expect(sp, kind).toContain("<a:xfrm>");
			expect(sp, kind).toContain('<a:off x=');
		}
		expect(count(master, /<p:hf /g)).toBe(1);
		expect(master).toContain('<p:hf hdr="0" ftr="0"/>');
		const lay = layoutFiles(zip);
		expect(lay).toHaveLength(2);
		for (const n of lay) {
			const xml = await read(zip, n);
			for (const kind of ["sldNum", "dt"]) {
				expect(count(xml, new RegExp(`<p:ph type="${kind}"`, "g")), `${n} ${kind}`).toBe(1);
				const sp = [...xml.matchAll(/<p:sp>[\s\S]*?<\/p:sp>/g)].map((m) => m[0]).find((s) => s.includes(`type="${kind}"`)) ?? "";
				expect(sp, `${n} ${kind}`).toContain("<p:spPr/>");
				expect(sp, `${n} ${kind}`).not.toContain("<a:xfrm>");
			}
			expect(xml, n).not.toContain("<p:hf");
		}
	});

	it("X01 only a page number, or only a date, adds only that placeholder", async () => {
		const onlyNum = await build({ pageNum: {}, pages: pagesOf(1) });
		const m1 = await read(onlyNum, "ppt/slideMasters/slideMaster1.xml");
		expect(m1).toContain('type="sldNum"');
		expect(m1).not.toContain('type="dt"');
		const onlyDate = await build({ date: { fmt: "fixed", text: "D" }, pages: pagesOf(1) });
		const m2 = await read(onlyDate, "ppt/slideMasters/slideMaster1.xml");
		expect(m2).toContain('type="dt"');
		expect(m2).not.toContain('type="sldNum"');
		expect(m2).toContain('<p:hf hdr="0" ftr="0"/>');
	});
});

/** A package with only what postProcess() reads, so markup can be chosen freely. */
function handMade(deck: Deck, parts: Record<string, string>): { zip: JSZip; pc: PackageContext } {
	const zip = new JSZip();
	zip.file("ppt/presentation.xml", '<p:presentation><p:sldMasterIdLst><p:sldMasterId id="1"/></p:sldMasterIdLst><p:sldSz cx="1" cy="1"/><p:sldIdLst/></p:presentation>');
	zip.file("[Content_Types].xml", '<Types><Default Extension="xml" ContentType="application/xml"/></Types>');
	for (const [n, s] of Object.entries(parts)) zip.file(n, s);
	const pc: PackageContext = {
		deck, lang: "en", now: new Date("2026-01-02T03:04:05Z"), masterName: null, masterEls: [], mastersOn: () => [], wroteNotes: false, lineSeries: new Map(), isInternalMediaPath: () => false,
		math: { mathml: null, parser: new DOMParser(), lang: "en" },
	};
	return { zip, pc };
}
const deckWith = (extra: Rec): Deck => normalizeDeck({ format: "deckjson", version: 1, ...extra, pages: [{ id: "p1", elements: [] }] }, { defaults: { ...labelsFor("en").defaults, lang: "en" } }).deck;
const ph = (type: string, id: number): string => `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="old ${type}"/><p:nvPr><p:ph type="${type}"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>old text</a:t></a:r></a:p></p:txBody></p:sp>`;
const other = (id: number): string => `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="keep ${id}"/><p:nvPr/></p:nvSpPr><p:txBody><a:p><a:r><a:t>keep</a:t></a:r></a:p></p:txBody></p:sp>`;

describe("X01 mutation existing footer placeholders", () => {
	it("X01 placeholders of the two footer types that are already in a master or layout are replaced, other shapes next to them are not touched", async () => {
		const tree = (tag: string): string => `<p:${tag}><p:cSld><p:spTree>${other(2)}${ph("sldNum", 3)}${other(4)}${ph("dt", 5)}${other(6)}${ph("ftr", 7)}</p:spTree></p:cSld><p:hf hdr="1" ftr="1"/></p:${tag}>`;
		const { zip, pc } = handMade(deckWith(pageFooter), {
			"ppt/slideMasters/slideMaster1.xml": tree("sldMaster"),
			"ppt/slideLayouts/slideLayout1.xml": tree("sldLayout"),
		});
		await postProcess(zip, pc);
		for (const n of ["ppt/slideMasters/slideMaster1.xml", "ppt/slideLayouts/slideLayout1.xml"]) {
			const xml = await read(zip, n);
			expect(xml, n).not.toContain("old sldNum");
			expect(xml, n).not.toContain("old dt");
			expect(count(xml, /<p:ph type="sldNum"/g), n).toBe(1);
			expect(count(xml, /<p:ph type="dt"/g), n).toBe(1);
			expect(count(xml, /keep \d/g), n).toBe(3);
			expect(xml, n).toContain("old ftr");
			expect(count(xml, /<p:sp>/g), n).toBe(3 + 1 + 2);
			// What was cut out leaves nothing behind
			expect(xml.replace(/<p:sp>[\s\S]*?<\/p:sp>/g, ""), n).toMatch(/^<p:sld(Master|Layout)( type="blank")?><p:cSld><p:spTree><\/p:spTree><\/p:cSld>(<p:hf [^>]*\/>)?<\/p:sld(Master|Layout)>$/);
		}
		const master = await read(zip, "ppt/slideMasters/slideMaster1.xml");
		expect(master).toContain('<p:hf hdr="0" ftr="0"/>');
		expect(master).not.toContain('<p:hf hdr="1"');
		// The layout's switch is left to the master
		expect(await read(zip, "ppt/slideLayouts/slideLayout1.xml")).toContain('<p:hf hdr="1" ftr="1"/>');
	});

	it("X01 a footer placeholder is removed on its own: the shape before it, which has no footer type, stays whole", async () => {
		// An earlier shape that does not end before the placeholder's shape starts must not be swallowed with it
		const master = `<p:sldMaster><p:cSld><p:spTree>${other(2)}${other(3)}${ph("dt", 4)}</p:spTree></p:cSld></p:sldMaster>`;
		const { zip, pc } = handMade(deckWith(pageFooter), { "ppt/slideMasters/slideMaster1.xml": master });
		await postProcess(zip, pc);
		const xml = await read(zip, "ppt/slideMasters/slideMaster1.xml");
		expect(xml).toContain('name="keep 2"');
		expect(xml).toContain('name="keep 3"');
		expect(xml).not.toContain("old dt");
	});

	it("X01 nothing is changed in a master when the deck has neither page number nor date", async () => {
		const master = `<p:sldMaster><p:cSld><p:spTree>${ph("sldNum", 2)}${ph("dt", 3)}</p:spTree></p:cSld><p:hf/></p:sldMaster>`;
		const { zip, pc } = handMade(deckWith({}), { "ppt/slideMasters/slideMaster1.xml": master });
		await postProcess(zip, pc);
		expect(await read(zip, "ppt/slideMasters/slideMaster1.xml")).toBe(master);
	});

	it("X01 a layout that already has a type keeps it; one without gets the Blank type and name", async () => {
		const typed = '<p:sldLayout preserve="1" type="obj"><p:cSld name="Title"><p:spTree/></p:cSld></p:sldLayout>';
		const untyped = '<p:sldLayout preserve="1"><p:cSld xmlns:x="urn:x" name="Custom"><p:spTree/></p:cSld></p:sldLayout>';
		const { zip, pc } = handMade(deckWith({}), { "ppt/slideLayouts/slideLayout1.xml": typed, "ppt/slideLayouts/slideLayout2.xml": untyped });
		await postProcess(zip, pc);
		expect(await read(zip, "ppt/slideLayouts/slideLayout1.xml")).toBe(typed.replace('name="Title"', 'name="Blank"'));
		expect(await read(zip, "ppt/slideLayouts/slideLayout2.xml")).toBe('<p:sldLayout type="blank" preserve="1"><p:cSld xmlns:x="urn:x" name="Blank"><p:spTree/></p:cSld></p:sldLayout>');
	});
});

describe("X01 mutation finding the master layout", () => {
	const lay = (name: string): string => `<p:sldLayout preserve="1"><p:cSld name="${name}"><p:spTree/></p:cSld></p:sldLayout>`;

	it("X01 only a real layout part named like the master counts: other parts that mention the name, listed earlier, do not", async () => {
		const real = lay("Master");
		const { zip, pc } = handMade(deckWith({}), {
			"docProps/other.xml": '<x name="Master"/>',
			"ppt/theme/theme1.xml": '<a:theme name="Master"/>',
			"ppt/slideLayouts/_rels/slideLayout1.xml.rels": '<Relationships name="Master"/>',
			"docs/ppt/slideLayouts/slideLayout1.xml": lay("Master"),
			"ppt/slideLayouts/slideLayout1.xml.bak": lay("Master"),
			"ppt/slideLayouts/slideLayout11.xml": real,
			"ppt/slideLayouts/slideLayout2.xml": lay("Other"),
		});
		await postProcess(zip, { ...pc, masterName: "Master" });
		// The master layout (two digits in its number) is the one left custom; the other is Blank
		expect(await read(zip, "ppt/slideLayouts/slideLayout11.xml")).toBe(real);
		expect(await read(zip, "ppt/slideLayouts/slideLayout2.xml")).toContain('type="blank"');
		// Parts that are not layouts are not touched
		expect(await read(zip, "docs/ppt/slideLayouts/slideLayout1.xml")).toBe(lay("Master"));
		expect(await read(zip, "ppt/slideLayouts/slideLayout1.xml.bak")).toBe(lay("Master"));
	});

	it("X01 a master that is not a layout (no name) never matches a layout that happens to be named null", async () => {
		const { zip, pc } = handMade(deckWith({}), { "ppt/slideLayouts/slideLayout1.xml": lay("null") });
		await postProcess(zip, { ...pc, masterName: null });
		expect(await read(zip, "ppt/slideLayouts/slideLayout1.xml")).toContain('type="blank"');
	});

	it("X01 no layout carries the name: every layout becomes Blank", async () => {
		const { zip, pc } = handMade(deckWith({}), { "ppt/slideLayouts/slideLayout1.xml": lay("Gone"), "ppt/theme/theme1.xml": '<a:theme name="Master"/>' });
		await postProcess(zip, { ...pc, masterName: "Master" });
		expect(await read(zip, "ppt/slideLayouts/slideLayout1.xml")).toContain('type="blank"');
		expect(await read(zip, "ppt/theme/theme1.xml")).toBe('<a:theme name="Master"/>');
	});
});

describe("X01 mutation which parts are slides", () => {
	const slide = '<p:sld><p:cSld><p:spTree><p:sp><p:nvSpPr><p:cNvPr id="2" name="a"/></p:nvSpPr><p:txBody><a:p><a:r><a:rPr/><a:t>x</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>';
	const rels = '<Relationships><Relationship Id="rId1" Type="t/slideLayout" Target="l.xml"/><Relationship Id="rId2" Type="t/notesSlide" Target="n.xml"/></Relationships>';

	it("X01 only parts named like slides are repaired; look-alike names (nested folder, extra suffix) are left as they are", async () => {
		const { zip, pc } = handMade(deckWith({}), {
			"ppt/slides/slide1.xml": slide,
			"ppt/slides/slide12.xml": slide,
			"docs/ppt/slides/slide1.xml": slide,
			"ppt/slides/slide1.xml.bak": slide,
			"ppt/slides/_rels/slide1.xml.rels": rels,
			"ppt/slides/_rels/slide12.xml.rels": rels,
			"docs/ppt/slides/_rels/slide1.xml.rels": rels,
			"ppt/slides/_rels/slide1.xml.rels.bak": rels,
		});
		await postProcess(zip, pc);
		for (const n of ["ppt/slides/slide1.xml", "ppt/slides/slide12.xml"]) expect(await read(zip, n), n).toContain('<a:rPr lang="en"><a:latin');
		for (const n of ["docs/ppt/slides/slide1.xml", "ppt/slides/slide1.xml.bak"]) expect(await read(zip, n), n).toBe(slide);
		for (const n of ["ppt/slides/_rels/slide1.xml.rels", "ppt/slides/_rels/slide12.xml.rels"]) expect(await read(zip, n), n).toBe('<Relationships><Relationship Id="rId1" Type="t/slideLayout" Target="l.xml"/></Relationships>');
		for (const n of ["docs/ppt/slides/_rels/slide1.xml.rels", "ppt/slides/_rels/slide1.xml.rels.bak"]) expect(await read(zip, n), n).toBe(rels);
	});
});

describe("X01 mutation scaffold folders and declared extensions on a hand-made package", () => {
	it("X01 a folder is empty when no part lies inside it: a part whose name only starts the same does not count", async () => {
		const { zip, pc } = handMade(deckWith({}), { "ppt/media2/x.bin": "x" });
		zip.folder("ppt/media");
		zip.folder("ppt/charts");
		await postProcess(zip, pc);
		expect(Object.keys(zip.files)).not.toContain("ppt/media/");
		expect(Object.keys(zip.files)).not.toContain("ppt/charts/");
		expect(Object.keys(zip.files)).toContain("ppt/media2/x.bin");
	});

	it("X01 an extension is used only by parts, never by a folder whose name has a dot", async () => {
		const { zip, pc } = handMade(deckWith({}), { "ppt/a.xml": "<a/>" });
		zip.folder("ppt/dir.png");
		zip.file("[Content_Types].xml", '<Types><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="PNG" ContentType="image/png"/><Default Extension="rels" ContentType="x"/></Types>');
		await postProcess(zip, pc);
		const ct = await read(zip, "[Content_Types].xml");
		expect(ct).toBe('<Types><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="x"/></Types>');
	});

	it("X01 an extension is matched without regard to case", async () => {
		const { zip, pc } = handMade(deckWith({}), { "ppt/media/Photo.PNG": "x" });
		zip.file("[Content_Types].xml", '<Types><Default Extension="png" ContentType="image/png"/></Types>');
		await postProcess(zip, pc);
		expect(await read(zip, "[Content_Types].xml")).toBe('<Types><Default Extension="png" ContentType="image/png"/></Types>');
	});
});

describe("X01 mutation postProcess of absent parts", () => {
	it("X01 a package without notes parts, relationships or a content type list still comes out unchanged where nothing applies", async () => {
		const { zip, pc } = handMade(deckWith({}), {});
		zip.remove("[Content_Types].xml");
		await postProcess(zip, pc);
		expect(await read(zip, "[Content_Types].xml")).toBe("");
		expect(await read(zip, "ppt/presentation.xml")).toContain('<p:sldSz cx="12192000" cy="6858000" type="screen16x9"/>');
	});
});
