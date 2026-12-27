// @vitest-environment happy-dom
// X09: the fonts of a text link in the exported file. PowerPoint ignores the fonts of a run whose
// children are out of schema order, so the order is what these tests check, not only the names.
// X10: every text of a native chart names the fonts of the deck.
import { describe, expect, it } from "vitest";
import { patchFonts } from "../../src/core/export/xml";
import { chart, deckOf, exportZip, page, read, type Rec } from "./export-zip-helpers";

const fonts = { ea: "PingFang TC", latin: "Fira Sans", tableLatin: "Table Face" };

/** Children of CT_TextCharacterProperties, in schema order. */
const ORDER = ["ln", "noFill", "solidFill", "gradFill", "effectLst", "highlight", "uFill", "latin", "ea", "cs", "sym", "hlinkClick", "hlinkMouseOver", "rtl", "extLst"];

interface Run {
	text: string;
	/** Names of the direct children of the run properties. */
	children: string[];
	faces: (string | null)[];
}

function readRuns(xml: string): Run[] {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	return Array.from(doc.getElementsByTagName("a:r")).map((r) => {
		const kids = Array.from(r.getElementsByTagName("a:rPr")[0]?.children ?? []);
		const face = (n: string): string | null => kids.find((k) => k.tagName === `a:${n}`)?.getAttribute("typeface") ?? null;
		return { text: r.getElementsByTagName("a:t")[0]?.textContent ?? "", children: kids.map((k) => k.tagName.replace("a:", "")), faces: [face("latin"), face("ea"), face("cs")] };
	});
}

const inOrder = (names: string[]): boolean => names.every((n, i) => ORDER.includes(n) && (i === 0 || ORDER.indexOf(names[i - 1] ?? "") <= ORDER.indexOf(n)));

const link = { url: "https://example.com/" };
const textBox = (runs: Rec[]): Rec => ({ id: "t", type: "text", x: 0, y: 0, w: 400, h: 60, paras: [{ runs }] });

async function runsOf(elements: Rec[], extra: Rec = {}): Promise<Run[]> {
	const { zip } = await exportZip(deckOf([page("p1", elements), page("p2", [])], { fonts, ...extra }));
	return readRuns(await read(zip, "ppt/slides/slide1.xml"));
}

describe("X09 fonts of text links", () => {
	it("X09 a link has the same fonts as the text around it, written before the link", async () => {
		const runs = await runsOf([textBox([{ text: "前文 a" }, { text: "連結 b", color: "1155CC", underline: true, link }, { text: "無色連結", link }, { text: "跳頁", color: "1155CC", link: { slide: 2 } }])]);
		expect(runs.map((r) => r.text)).toEqual(["前文 a", "連結 b", "無色連結", "跳頁"]);
		for (const r of runs) {
			expect(r.faces, r.text).toEqual(["Fira Sans", "PingFang TC", "Fira Sans"]);
			expect(inOrder(r.children), `${r.text}: ${r.children.join(" ")}`).toBe(true);
		}
		expect(runs.map((r) => r.children.includes("hlinkClick"))).toEqual([false, true, true, true]);
	});

	it("X09 a link with its own font keeps it, and theme fonts work the same way", async () => {
		const own = await runsOf([textBox([{ text: "連結", fontFace: "Own Face", link }])]);
		expect(own[0]?.faces).toEqual(["Own Face", "Own Face", "Own Face"]);
		expect(inOrder(own[0]?.children ?? [])).toBe(true);
		const themed = await runsOf([textBox([{ text: "連結", link }])], { fontMode: "inherit" });
		expect(themed[0]?.faces).toEqual(["+mn-lt", "+mn-ea", "+mn-cs"]);
		expect(inOrder(themed[0]?.children ?? [])).toBe(true);
	});

	it("X09 keeps the link itself whole, with what is inside it", () => {
		const hl = '<a:hlinkClick r:id="rId2" tooltip=""> <a:extLst><a:ext uri="{A}"/></a:extLst></a:hlinkClick>';
		expect(patchFonts(`<a:rPr b="1"><a:solidFill/>${hl}</a:rPr>`, "LT", "locked", fonts, "en")).toBe(
			`<a:rPr lang="en" b="1"><a:solidFill/><a:latin typeface="LT"/><a:ea typeface="PingFang TC"/><a:cs typeface="LT"/>${hl}</a:rPr>`,
		);
	});

	it("X09 puts the fonts before every property the schema lists after them", () => {
		for (const tag of ["sym", "hlinkClick", "hlinkMouseOver", "rtl", "extLst"]) {
			const out = patchFonts(`<a:rPr><a:ln/><a:${tag}/></a:rPr>`, "LT", "locked", fonts, "en");
			expect(out.indexOf("<a:cs "), tag).toBeLessThan(out.indexOf(`<a:${tag}`));
			expect(out.indexOf("<a:ln/>"), tag).toBeLessThan(out.indexOf("<a:latin "));
		}
	});
});

const cats = ["一月", "二月"];
const axes: Rec = { xAxis: { type: "category", data: cats, name: "月份" }, yAxis: { type: "value", name: "數量" } };
const labelled = (type: string, extra: Rec = {}): Rec => ({ type, name: "項目", data: [1, 2], label: { show: true }, ...extra });
const slices = [{ name: "甲", value: 1 }, { name: "乙", value: 2 }];
const head: Rec = { title: { text: "標題" }, legend: { bottom: 0 } };

const OPTIONS: Readonly<Record<string, Rec>> = {
	bar: { ...head, ...axes, series: [labelled("bar")] },
	flatBar: { ...head, xAxis: axes.yAxis, yAxis: axes.xAxis, series: [labelled("bar")] },
	line: { ...head, ...axes, series: [labelled("line"), labelled("line", { smooth: true })] },
	area: { ...head, ...axes, series: [labelled("line", { areaStyle: {} })] },
	pie: { ...head, series: [labelled("pie", { data: slices })] },
	doughnut: { ...head, series: [labelled("pie", { data: slices, radius: ["40%", "70%"] })] },
	scatter: { ...head, xAxis: { type: "value", name: "甲" }, yAxis: { type: "value", name: "乙" }, series: [labelled("scatter", { data: [[1, 2], [3, 4]] })] },
};

async function chartXml(option: Rec, extra: Rec = {}): Promise<string> {
	const { zip } = await exportZip(deckOf([page("p1", [chart("c", option, { native: true })])], { fonts, ...extra }));
	return (await zip.file(/^ppt\/charts\/chart\d+\.xml$/)[0]?.async("string")) ?? "";
}

/** The faces of every run property in the chart that names one, and whether each is in order. */
function chartFaces(xml: string): { faces: Set<string>; ordered: boolean; count: number } {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	const props = ["a:defRPr", "a:rPr"].flatMap((t) => Array.from(doc.getElementsByTagName(t)));
	const faces = props.map((p) => ["a:latin", "a:ea", "a:cs"].map((t) => Array.from(p.children).find((k) => k.tagName === t)?.getAttribute("typeface") ?? "none").join("|"));
	return { faces: new Set(faces), ordered: props.every((p) => inOrder(Array.from(p.children).map((k) => k.tagName.replace("a:", "")))), count: props.length };
}

describe("X10 fonts of native charts", () => {
	it.each(Object.keys(OPTIONS))("X10 every text of a native %s chart uses the fonts of the deck", async (kind) => {
		const xml = await chartXml(OPTIONS[kind] ?? {});
		const { faces, ordered, count } = chartFaces(xml);
		expect(count).toBeGreaterThan(2);
		expect([...faces]).toEqual(["Fira Sans|PingFang TC|Fira Sans"]);
		expect(ordered).toBe(true);
		expect(xml.match(/<a:ea /g)?.length).toBe(xml.match(/<a:latin /g)?.length);
	});

	it("X10 the title, the axes, the axis names, the legend and the numbers each name the font", async () => {
		const xml = await chartXml(OPTIONS.bar ?? {});
		const blocks: Record<string, string> = {
			legend: /<c:legend>[\s\S]*?<\/c:legend>/.exec(xml)?.[0] ?? "",
			title: /<c:title>[\s\S]*?<\/c:title>/.exec(xml)?.[0] ?? "",
			catAxis: /<c:catAx>[\s\S]*?<\/c:catAx>/.exec(xml)?.[0] ?? "",
			valAxis: /<c:valAx>[\s\S]*?<\/c:valAx>/.exec(xml)?.[0] ?? "",
			numbers: /<c:dLbls>[\s\S]*?<\/c:dLbls>/.exec(xml)?.[0] ?? "",
		};
		for (const [name, s] of Object.entries(blocks)) expect(s, name).toContain('<a:ea typeface="PingFang TC"/>');
		// An axis holds the text properties of its name and of its labels
		expect(blocks.catAxis?.match(/<c:title>|<c:txPr>/g)).toHaveLength(2);
		expect(blocks.valAxis?.match(/<c:title>|<c:txPr>/g)).toHaveLength(2);
	});

	it("X10 a legend keeps its own size and color next to the font", async () => {
		const legend = /<c:legend>[\s\S]*?<\/c:legend>/.exec(await chartXml({ ...OPTIONS.bar, legend: { bottom: 0, textStyle: { fontSize: 14, color: "#C0392B" } } }))?.[0] ?? "";
		expect(legend).toContain('sz="1400"');
		expect(legend).toContain('<a:srgbClr val="C0392B"/>');
		expect(legend).toContain('<a:ea typeface="PingFang TC"/>');
	});

	it("X10 a deck that follows the theme gets theme fonts in its charts too", async () => {
		expect([...chartFaces(await chartXml(OPTIONS.bar ?? {}, { fontMode: "inherit" })).faces]).toEqual(["+mn-lt|+mn-ea|+mn-cs"]);
	});

	it("X10 a chart on the master gets the fonts, and a font name is escaped", async () => {
		const el = chart("m", OPTIONS.bar ?? {}, { native: true });
		const odd = { ea: 'A&B "字"', latin: "L<1>", tableLatin: "T" };
		const { zip } = await exportZip(deckOf([page("p1", [])], { fonts: odd, master: { on: true, elements: [el] } }));
		const xml = (await zip.file(/^ppt\/charts\/chart\d+\.xml$/)[0]?.async("string")) ?? "";
		expect(xml).toContain('<a:latin typeface="L&lt;1&gt;"/><a:ea typeface="A&amp;B &quot;字&quot;"/><a:cs typeface="L&lt;1&gt;"/>');
		expect(xml.match(/<a:ea /g)?.length).toBe(xml.match(/<a:latin /g)?.length);
	});
});
