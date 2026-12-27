// @vitest-environment happy-dom
/* X11: a font set in the chart's own option goes into the native chart. Read back from the exported file. */
import { describe, expect, it } from "vitest";
import { chart, deckOf, exportZip, page, type Rec } from "./export-zip-helpers";

const fonts = { ea: "PingFang TC", latin: "Fira Sans", tableLatin: "Table Face" };
const DECK = "Fira Sans|PingFang TC|Fira Sans";
/** A run of a text box with a face of its own has that face in all three slots; so has a chart text. */
const own = (f: string): string => `${f}|${f}|${f}`;

async function chartDoc(option: Rec, extra: Rec = {}): Promise<Document> {
	const { zip, problems } = await exportZip(deckOf([page("p1", [chart("c", option, { native: true })])], { fonts, ...extra }));
	expect(problems).toEqual([]);
	const xml = (await zip.file(/^ppt\/charts\/chart\d+\.xml$/)[0]?.async("string")) ?? "";
	// Nothing of how the faces travel through the export library may be left in the file
	expect(xml).not.toMatch(/typeface="(?:own:|Arial"|undefined)/);
	return new DOMParser().parseFromString(xml, "application/xml");
}

const kids = (el: Element | undefined, tag: string): Element[] => Array.from(el?.children ?? []).filter((k) => k.tagName === tag);

/** The faces of all run properties under the elements, "latin|ea|cs", each once. */
function faces(els: Element[]): string[] {
	const props = els.flatMap((e) => ["a:defRPr", "a:rPr"].flatMap((t) => Array.from(e.getElementsByTagName(t))));
	return [...new Set(props.map((p) => ["a:latin", "a:ea", "a:cs"].map((t) => kids(p, t)[0]?.getAttribute("typeface") ?? "none").join("|")))];
}

/** Where each text of the chart is, and the faces it has there. */
function facesByPlace(doc: Document): Record<string, string[]> {
	const one = (tag: string, from: Document | Element = doc): Element[] => Array.from(from.getElementsByTagName(tag));
	const root = one("c:chart")[0];
	const plot = kids(root, "c:plotArea")[0];
	const axes = [...kids(plot, "c:catAx"), ...kids(plot, "c:valAx")];
	const all: Record<string, Element[]> = {
		title: kids(root, "c:title"),
		legend: kids(root, "c:legend"),
		catName: kids(axes[0], "c:title"),
		catLabels: kids(axes[0], "c:txPr"),
		valName: kids(axes[1], "c:title"),
		valLabels: kids(axes[1], "c:txPr"),
		numbers: one("c:dLbls"),
	};
	return Object.fromEntries(Object.entries(all).filter(([, els]) => els.length).map(([k, els]) => [k, faces(els)]));
}

const places = async (option: Rec, extra: Rec = {}): Promise<Record<string, string[]>> => facesByPlace(await chartDoc(option, extra));

const F = (fontFamily: unknown, more: Rec = {}): Rec => ({ fontFamily, ...more });
/** A bar chart in which each text has the font given for its place. */
function bar(f: Partial<Record<"title" | "legend" | "catName" | "catLabels" | "valName" | "valLabels" | "numbers", Rec>>, more: Rec = {}): Rec {
	return {
		title: { text: "業績", textStyle: f.title },
		legend: { top: 0, textStyle: f.legend },
		xAxis: { type: "category", name: "季", data: ["一", "二"], nameTextStyle: f.catName, axisLabel: f.catLabels },
		yAxis: { type: "value", name: "萬", nameTextStyle: f.valName, axisLabel: f.valLabels },
		series: [{ type: "bar", name: "甲", data: [1, 2], label: { show: true, ...f.numbers } }],
		...more,
	};
}
const PLACES = ["title", "legend", "catName", "catLabels", "valName", "valLabels", "numbers"] as const;
const allOf = (face: string): Record<string, string[]> => Object.fromEntries(PLACES.map((p) => [p, [face]]));

describe("X11 fonts of a chart's own option in a native chart", () => {
	it("X11 every text has the font set for it, and only that text", async () => {
		const want = Object.fromEntries(PLACES.map((p) => [p, [own(`Face ${p}`)]]));
		expect(await places(bar(Object.fromEntries(PLACES.map((p) => [p, F(`Face ${p}`)]))))).toEqual(want);
	});

	it.each(PLACES)("X11 a font for the %s alone leaves the other texts in the fonts of the deck", async (p) => {
		expect(await places(bar({ [p]: F("Georgia") }))).toEqual({ ...allOf(DECK), [p]: [own("Georgia")] });
	});

	it("X11 the font for the whole chart goes into every text without one of its own", async () => {
		const option = bar({ legend: F("Impact"), catLabels: F("") }, { textStyle: F("Georgia") });
		expect(await places(option)).toEqual({ ...allOf(own("Georgia")), legend: [own("Impact")] });
	});

	it("X11 without a font set nothing changes", async () => {
		expect(await places(bar({}))).toEqual(allOf(DECK));
		expect(await places(bar({}), { fontMode: "inherit" })).toEqual(allOf("+mn-lt|+mn-ea|+mn-cs"));
	});

	it("X11 a deck that follows the theme keeps the font set for a text, like a text box does", async () => {
		expect(await places(bar({ title: F("Georgia") }), { fontMode: "inherit" })).toEqual({ ...allOf("+mn-lt|+mn-ea|+mn-cs"), title: [own("Georgia")] });
	});

	it.each<[string, string]>([
		["Georgia, serif", "Georgia"],
		["'Noto Serif TC', 'Times New Roman', serif", "Noto Serif TC"],
		['"Foo, Bar" , Arial', "Foo, Bar"],
		["  微軟  正黑體 ", "微軟 正黑體"],
		["sans-serif, Verdana", "Verdana"],
		["system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI'", "Segoe UI"],
		[" , ,Verdana", "Verdana"],
		["Arial", "Arial"],
	])("X11 of the list %j the chart takes %j", async (list, want) => {
		const { title } = facesByPlace(await chartDocRaw(bar({ title: F(list) })));
		expect(title).toEqual([own(want)]);
	});

	it.each<[unknown]>([["sans-serif"], ["Serif, MONOSPACE"], ["inherit"], [""], ["  "], ["''"], [","], [12], [null], [["Arial"]], [{ a: 1 }]])("X11 %j names no font: the fonts of the deck", async (v) => {
		expect(await places(bar({ title: F(v) }))).toEqual(allOf(DECK));
		expect(await places(bar({}, { textStyle: F(v) }))).toEqual(allOf(DECK));
	});

	it("X11 a text set to a generic family does not take the font of the whole chart, on the canvas neither", async () => {
		expect((await places(bar({ title: F("sans-serif") }, { textStyle: F("Georgia") }))).title).toEqual([DECK]);
	});

	it("X11 on a bar chart lying down the category labels are those of the y axis", async () => {
		const option = { ...bar({}), xAxis: { type: "value", name: "萬", axisLabel: F("Impact") }, yAxis: { type: "category", name: "季", data: ["一", "二"], axisLabel: F("Georgia") } };
		expect(await places(option)).toEqual({ ...allOf(DECK), catLabels: [own("Georgia")], valLabels: [own("Impact")] });
	});

	it.each<[string, Rec]>([
		["line", { type: "line" }],
		["area", { type: "line", areaStyle: {} }],
		["bar", { type: "bar" }],
	])("X11 the numbers of each series of a %s chart have the font of that series", async (_kind, s) => {
		const label = (f?: string): Rec => ({ show: true, ...(f ? F(f) : {}) });
		const option = bar({}, { series: [{ ...s, name: "甲", data: [1, 2], label: label() }, { ...s, name: "乙", data: [3, 4], label: label("Georgia") }, { ...s, name: "丙", data: [5, 6], label: label("Impact") }] });
		const doc = await chartDoc(option);
		const bySeries = Array.from(doc.getElementsByTagName("c:ser")).map((e) => [e.getElementsByTagName("c:v")[0]?.textContent, faces(kids(e, "c:dLbls"))]);
		expect(bySeries).toEqual([["甲", [DECK]], ["乙", [own("Georgia")]], ["丙", [own("Impact")]]]);
	});

	it.each<[string, Rec]>([
		["pie", { type: "pie" }],
		["doughnut", { type: "pie", radius: ["40%", "70%"] }],
	])("X11 a %s chart: title, legend and numbers", async (_kind, s) => {
		const data = [{ name: "甲", value: 1 }, { name: "乙", value: 2 }];
		const option = { title: { text: "圖", textStyle: F("Georgia") }, legend: { textStyle: F("Impact") }, series: [{ ...s, name: "A", data, label: { show: true, ...F("Verdana") } }] };
		expect(await places(option)).toEqual({ title: [own("Georgia")], legend: [own("Impact")], numbers: [own("Verdana")] });
	});

	it("X11 a scatter chart: both axes and the numbers", async () => {
		const option = { xAxis: { type: "value", axisLabel: F("Georgia") }, yAxis: { type: "value", axisLabel: F("Impact") }, series: [{ type: "scatter", data: [[1, 2], [3, 4]], label: { show: true, ...F("Verdana") } }] };
		expect(await places(option)).toEqual({ catLabels: [own("Georgia")], valLabels: [own("Impact")], numbers: [own("Verdana")] });
	});

	it("X11 a font name is text: markup, quotes and replacement patterns in it stay in the name", async () => {
		for (const name of ['A&B"/><c:x/>', "L<1>", "$& $1 $'", "own:X"]) {
			const quoted = name.includes("'") ? `"${name}"` : `'${name}'`;
			const got = facesByPlace(await chartDocRaw(bar({ title: F(quoted), numbers: F(quoted) })));
			expect(got).toEqual({ ...allOf(DECK), title: [own(name)], numbers: [own(name)] });
		}
	});

	it("X11 a chart on the master has its fonts too", async () => {
		const el = chart("m", bar({ title: F("Georgia") }), { native: true });
		const { zip } = await exportZip(deckOf([page("p1", [])], { fonts, master: { on: true, elements: [el] } }));
		const xml = (await zip.file(/^ppt\/charts\/chart\d+\.xml$/)[0]?.async("string")) ?? "";
		expect(facesByPlace(new DOMParser().parseFromString(xml, "application/xml"))).toEqual({ ...allOf(DECK), title: [own("Georgia")] });
	});
});

/** As chartDoc(), without the look at the names: the chart itself names one that looks like a leftover. */
async function chartDocRaw(option: Rec): Promise<Document> {
	const { zip } = await exportZip(deckOf([page("p1", [chart("c", option, { native: true })])], { fonts }));
	return new DOMParser().parseFromString((await zip.file(/^ppt\/charts\/chart\d+\.xml$/)[0]?.async("string")) ?? "", "application/xml");
}
