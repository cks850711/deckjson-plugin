// @vitest-environment happy-dom
/* X22: the texts of a native chart are as big as on the canvas. The option counts in px, the file in points, and
 * 1 px is 0.75 pt. What the canvas draws is read from ECharts itself, drawn as SVG. */
import { init } from "echarts/dist/echarts.esm.min.mjs";
import { describe, expect, it } from "vitest";
import { chart, deckOf, exportZip, page, text, type Rec } from "./export-zip-helpers";

/** The size in px of each text ECharts draws. */
function drawn(option: Rec): Map<string, number> {
	const c = init(null, null, { renderer: "svg", ssr: true, width: 600, height: 400 });
	try {
		c.setOption({ animation: false, ...option });
		return new Map([...c.renderToSVGString().matchAll(/<text[^>]*?font-size:([\d.]+)px[^>]*>([^<]*)<\/text>/g)].map((m) => [m[2] ?? "", Number(m[1])]));
	} finally {
		c.dispose();
	}
}

const CHART = /^ppt\/charts\/chart\d+\.xml$/;
async function chartXml(option: Rec): Promise<string> {
	const { zip, problems } = await exportZip(deckOf([page("p1", [chart("c", option, { native: true })])]));
	expect(problems).toEqual([]);
	return (await zip.file(CHART)[0]?.async("string")) ?? "";
}

const kid = (el: Element | undefined, ...path: string[]): Element | undefined =>
	path.reduce<Element | undefined>((at, tag) => Array.from(at?.children ?? []).find((k) => k.tagName === tag), el);
/** The sizes in points below an element, of whatever kind of text. */
const sizes = (el: Element | undefined): number[] => [...new Set(Array.from(el?.getElementsByTagName("*") ?? []).filter((k) => k.hasAttribute("sz")).map((k) => Number(k.getAttribute("sz")) / 100))];

interface Texts {
	title: number[];
	legend: number[];
	names: number[][];
	labels: number[][];
	/** Of each series: the labels, with those of single points first. */
	numbers: number[][];
}
async function written(option: Rec): Promise<Texts> {
	const root = new DOMParser().parseFromString(await chartXml(option), "application/xml").getElementsByTagName("c:chart")[0];
	const axes = Array.from(kid(root, "c:plotArea")?.children ?? []).filter((k) => /^c:(?:cat|val)Ax$/.test(k.tagName));
	return {
		title: sizes(kid(root, "c:title")),
		legend: sizes(kid(root, "c:legend")),
		names: axes.map((ax) => sizes(kid(ax, "c:title"))),
		labels: axes.map((ax) => sizes(kid(ax, "c:txPr"))),
		numbers: Array.from(root?.getElementsByTagName("c:ser") ?? []).map((s) => sizes(kid(s, "c:dLbls"))),
	};
}

const KINDS: readonly [string, string, Rec, boolean][] = [["column", "bar", {}, false], ["lying bar", "bar", {}, true], ["line", "line", {}, false], ["area", "line", { areaStyle: {} }, false], ["scatter", "scatter", {}, false]];
/** One text of each sort, told apart by what it says. */
function option(kind: readonly [string, string, Rec, boolean], size: (n: number) => Rec): Rec {
	const [name, type, more, lying] = kind;
	const first = name === "scatter" ? { type: "value" } : { type: "category", data: ["ca", "cb"] };
	const [c, v]: [Rec, Rec] = [{ ...first, name: "N1", nameTextStyle: size(1), axisLabel: size(3) }, { name: "N2", nameTextStyle: size(2), axisLabel: size(4), min: 0, max: 80, interval: 40 }];
	const data = name === "scatter" ? [[11, 21], { value: [12, 22], label: size(6) }] : [21, { value: 22, label: size(6) }];
	return { title: { text: "TT", textStyle: size(0) }, legend: { top: 30, textStyle: size(7) }, xAxis: lying ? v : c, yAxis: lying ? c : v, series: [{ type, name: "S1", data, label: { show: true, ...size(5) }, ...more }] };
}

describe("X22 the texts of a native chart", () => {
	it.each(KINDS)("X22 %s: every text without a size has the one ECharts draws it with", async (...kind) => {
		const op = option(kind, () => ({}));
		const px = drawn(op);
		const pt = (what: string): number[] => [(px.get(what) ?? NaN) * 0.75];
		const got = await written(op);
		expect(pt("TT")).toEqual([13.5]);
		expect(pt("40")).toEqual([9]);
		expect(got).toEqual({ title: pt("TT"), legend: pt("S1"), names: [pt("N1"), pt("N2")], labels: [kind[0] === "scatter" ? pt("40") : pt("ca"), pt("40")], numbers: [pt("21")] });
	});

	it.each(KINDS)("X22 %s: a size of its own is converted for each of them", async (...kind) => {
		const got = await written(option(kind, (n) => ({ fontSize: 20 + n * 2 })));
		expect(got).toEqual({ title: [15], legend: [25.5], names: [[16.5], [18]], labels: [[19.5], [21]], numbers: [[24, 22.5]] });
	});

	it("X22 the numbers of a pie and of a single slice, and its legend", async () => {
		const pie = (label: Rec, own: Rec): Rec => ({ legend: {}, series: [{ type: "pie", label: { show: true, formatter: "{c}", ...label }, data: [{ name: "a", value: 7 }, { name: "b", value: 8, label: own }] }] });
		expect(drawn(pie({}, {})).get("7")).toBe(12);
		// The third one is of the group the library writes after the slices; none of them uses it
		const [none, own] = [await written(pie({}, {})), await written(pie({ fontSize: 16 }, { fontSize: 28 }))];
		expect(none.legend).toEqual([9]);
		expect([none.numbers, own.numbers]).toEqual([[[9, 18]], [[12, 21, 18]]]);
	});

	it("X22 a size with its unit, a broken one and one that gives a fraction of a point", async () => {
		const label = async (fontSize: unknown): Promise<number[] | undefined> => (await written({ xAxis: { type: "category", data: ["a"], axisLabel: { fontSize } }, yAxis: {}, series: [{ type: "bar", data: [1] }] })).labels[0];
		expect([await label("16px"), await label("wide"), await label(0), await label(11), await label(13.33)]).toEqual([[12], [9], [9], [8.25], [10]]);
	});

	it("X22 texts outside charts keep their points", async () => {
		const { zip } = await exportZip(deckOf([page("p1", [{ ...text("t"), paras: [{ runs: [{ text: "x", sizePt: 12 }] }] }, chart("c", { ...option(KINDS[0] as (typeof KINDS)[number], () => ({})) }, { native: true })])]));
		expect((await zip.file("ppt/slides/slide1.xml")?.async("string")) ?? "").toContain('sz="1200"');
	});
});
