// @vitest-environment happy-dom
/* X16: an exported empty paragraph ends with its own text size. It is the size of what is typed there in
 * PowerPoint, and used to be the one of the first paragraph of the box. */
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { exportPptx } from "../../src/core/export/pptx";

type Rec = Record<string, unknown>;
interface Para {
	/** Size of the end of the paragraph in points, null when none is written. */
	end: number | null;
	text: string;
	/** Fixed line height in points. */
	line: number;
}

async function files(page: Rec, more: Rec = {}): Promise<JSZip> {
	const out = await exportPptx({ format: "deckjson", version: 1, pages: [{ id: "p1", ...page }], ...more }, { doc: document });
	expect(out.problems).toEqual([]);
	return JSZip.loadAsync(out.bytes);
}
const read = async (zip: JSZip, path: RegExp): Promise<string> => (await zip.file(path)[0]?.async("string")) ?? "";
const slide = async (...elements: Rec[]): Promise<string> => read(await files({ elements }), /^ppt\/slides\/slide1\.xml$/);
const shapeOf = (xml: string, id: string): string => (xml.match(/<p:(sp|graphicFrame)>[\s\S]*?<\/p:\1>/g) ?? []).find((s) => s.includes(` name="${id}"`)) ?? "";
const paras = (xml: string): Para[] =>
	(xml.match(/<a:p>[\s\S]*?<\/a:p>/g) ?? []).map((p) => {
		const end = /<a:endParaRPr\b[^>]*>/.exec(p)?.[0] ?? "";
		const sz = /\bsz="(\d+)"/.exec(end)?.[1];
		return { end: sz === undefined ? null : Number(sz) / 100, text: [...p.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => m[1]).join(""), line: Number(/<a:spcPts val="(\d+)"/.exec(p)?.[1]) / 100 };
	});
/** Sizes at the end of the paragraphs; the text of a paragraph that has some, since typing goes on in the size of that. */
const endsIn = (xml: string): Array<number | string | null> => paras(xml).map((p) => p.text || p.end);
const ends = (xml: string, id: string): Array<number | string | null> => endsIn(shapeOf(xml, id));

const run = (text: string, sizePt?: number, more: Rec = {}): Rec => ({ text, ...(sizePt === undefined ? {} : { sizePt }), ...more });
const para = (...runs: Rec[]): Rec => ({ runs });
const box = (id: string, ...list: Rec[]): Rec => ({ id, type: "text", x: 10, y: 10, w: 400, h: 300, paras: list });
const TITLE = [para(run("Title", 40)), para(run("", 12)), para(run("Body", 12)), para(run("", 9))];

describe("X16 the size at the end of a paragraph", () => {
	it("X16 an empty paragraph has its own size, not the one of the first paragraph", async () => {
		expect(ends(await slide(box("t", ...TITLE)), "t")).toEqual(["Title", 12, "Body", 9]);
	});

	it("X16 an empty first paragraph does not give its size to the others", async () => {
		expect(ends(await slide(box("t", para(run("", 8)), para(run("Big", 30)), para(run("", 24)))), "t")).toEqual([8, "Big", 24]);
	});

	it("X16 a paragraph without a size, or without runs, has the 18 pt of a text box", async () => {
		expect(ends(await slide(box("t", para(run("Title", 40)), para(run("")), { runs: [] }, {})), "t")).toEqual(["Title", 18, 18, 18]);
	});

	it("X16 paragraphs with text are written as before: typing goes on in the size of their last run", async () => {
		const xml = shapeOf(await slide(box("t", para(run("a", 10), run("b", 20)), para(run("c", 20), run("d", 14)), para(run("e", 9), run("", 30)))), "t");
		expect(paras(xml).map((p) => p.end)).toEqual([10, 10, 10]);
		expect([...xml.matchAll(/<a:rPr\b[^>]*? sz="(\d+)"/g)].map((m) => Number(m[1]) / 100)).toEqual([10, 20, 20, 14, 9]);
	});

	it("X16 an empty last line inside a paragraph has the size of the break before it", async () => {
		const xml = await slide(box("t", para(run("Title", 40)), para(run("a", 30), run("\n\n", 12))));
		expect(paras(shapeOf(xml, "t")).map((p) => [p.text, p.end])).toEqual([["Title", 40], ["a", 12]]);
	});

	it("X16 a line break inside a paragraph, bullets and alignment do not shift the sizes", async () => {
		const xml = await slide(
			box("t", para(run("one\ntwo", 30)), para(run("", 11)), { ...para(run("dot", 16)), bullet: { type: "bullet" } }, { ...para(run("", 13)), bullet: { type: "number" } }, { ...para(run("mid", 22)), align: "center" }, { ...para(run("", 7)), align: "right" }, para(run("end\n", 26))),
		);
		expect(ends(xml, "t")).toEqual(["onetwo", 11, "dot", 13, "mid", 7, "end"]);
	});

	it("X16 the line heights stay as they were", async () => {
		const got = paras(shapeOf(await slide(box("t", ...TITLE)), "t"));
		expect(got.map((p) => p.line)).toEqual([48, 14.4, 14.4, 10.8]);
	});

	it("X16 text in a shape is treated the same, and a shape without text stays as it is", async () => {
		const xml = await slide({ ...box("s", ...TITLE), type: "shape", shape: "rect", fill: "FFFFFF" }, { id: "none", type: "shape", shape: "rect", x: 0, y: 0, w: 50, h: 50, fill: "FFFFFF" });
		expect(ends(xml, "s")).toEqual(["Title", 12, "Body", 9]);
		expect(ends(xml, "none")).toEqual([12]);
	});

	it("X16 each box has its own sizes, also with a name that is part of another, and on the master", async () => {
		const xml = await slide(box("t", para(run("a", 40)), para(run("", 12))), box("t-2", para(run("b", 20)), para(run("", 10))));
		expect([ends(xml, "t"), ends(xml, "t-2")]).toEqual([["a", 12], ["b", 10]]);
		const master = { on: true, elements: [box("m", para(run("Logo", 28)), para(run("", 10)))] };
		const onMaster = await read(await files({ elements: [] }, { master }), /^ppt\/slideLayouts\/slideLayout2\.xml$/);
		const onSlide = await read(await files({ elements: [] }, { master: { ...master, flatten: true } }), /^ppt\/slides\/slide1\.xml$/);
		expect([ends(onMaster, "m"), ends(onSlide, "m")]).toEqual([["Logo", 10], ["Logo", 10]]);
	});

	it("X16 only the size changes: what is written of a box of one size is untouched", async () => {
		const xml = shapeOf(await slide(box("t", para(run("a", 16)), para(run("", 16)))), "t");
		expect(xml.match(/<a:endParaRPr\b[^>]*>/g)).toEqual(['<a:endParaRPr lang="zh-TW" sz="1600" dirty="0">', '<a:endParaRPr lang="zh-TW" sz="1600" dirty="0">']);
	});
});

describe("X16 table cells and notes", () => {
	const cell = (more: Rec = {}): Rec => ({ text: "", ...more });
	const table = (cells: Rec[][]): Rec => ({ id: "tb", type: "table", x: 10, y: 10, w: 400, h: 200, colW: cells[0]?.map(() => 200), rowH: cells.map(() => 40), cells });
	const cellEnds = (xml: string): Array<ReturnType<typeof endsIn>> => (shapeOf(xml, "tb").match(/<a:tc\b[\s\S]*?<\/a:tc>/g) ?? []).filter((c) => !/^<a:tc\b[^>]*Merge=/.test(c)).map(endsIn);

	it("X16 an empty line in a cell of several sizes has its own; the other cells are untouched", async () => {
		const mixed = cell({ runs: [run("big\n", 30), run("\n", 8), run("small\n\n", 10), run("\n", 9), run("end", 9)] });
		const xml = await slide(table([[cell({ text: "a\n\nb", sizePt: 14 }), mixed], [cell(), cell({ text: "x" })]]));
		expect(cellEnds(xml)).toEqual([["a", 14, "b"], ["big", 8, "small", 10, 9, "end"], [12], ["x"]]);
	});

	it("X16 merged cells do not shift the sizes", async () => {
		const mixed = (a: number, b: number): Rec => ({ runs: [run("x\n", a), run("\n", b), run("y", a)] });
		const xml = await slide(table([[cell({ ...mixed(30, 10), colspan: 2 }), cell({ covered: true })], [cell(mixed(20, 8)), cell(mixed(16, 6))]]));
		expect(cellEnds(xml)).toEqual([["x", 10, "y"], ["x", 8, "y"], ["x", 6, "y"]]);
	});

	it("X16 a row that is covered as a whole does not shift them either", async () => {
		const mixed = (a: number, b: number): Rec => ({ runs: [run("x\n", a), run("\n", b), run("y", a)] });
		const xml = await slide(table([[cell({ ...mixed(30, 10), rowspan: 2 })], [cell({ covered: true })], [cell(mixed(16, 6))]]));
		expect(cellEnds(xml)).toEqual([["x", 10, "y"], ["x", 6, "y"]]);
	});

	it("X16 speaker notes have no size of their own to lose", async () => {
		const xml = await read(await files({ elements: [box("t", ...TITLE)], notes: "one\n\ntwo" }), /^ppt\/notesSlides\/notesSlide1\.xml$/);
		expect(xml).toContain("one");
		expect((xml.match(/<a:endParaRPr\b[^>]*>/g) ?? []).filter((e) => e.includes("sz="))).toEqual([]);
	});
});
