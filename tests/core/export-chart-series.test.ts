// @vitest-environment happy-dom
// X05: a native line chart keeps each series' own smoothing, data point markers and line width.
// The export library only has chart-wide options for these three, so the export writes the
// per-series values into the chart part afterwards.
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { patchChartSeries } from "../../src/core/export/chart-xml";
import { exportLabelsFor } from "../../src/core/export/labels";
import { nativeMap } from "../../src/core/export/native-chart";
import { exportPptx } from "../../src/core/export/pptx";

const zh = exportLabelsFor("zh-TW");
const cats = ["a", "b", "c", "d"];
const axes = { xAxis: { type: "category", data: cats }, yAxis: { type: "value" } };
const line = (extra: object): object => ({ type: "line", data: [1, 2, 3, 4], ...extra });

interface Ser {
	name: string;
	smooth: string | null;
	symbol: string | null;
	/** Width in EMU of the series line, 0 when it has none. */
	width: number;
	values: number[];
}

/** What the written chart part says about each series (the series line, not the marker outline). */
function readSeries(xml: string): Ser[] {
	return [...xml.matchAll(/<c:ser>([\s\S]*?)<\/c:ser>/g)].map((m) => {
		const s = m[1] ?? "";
		const bare = s.replace(/<c:marker>[\s\S]*?<\/c:marker>/, "").replace(/<c:dLbls>[\s\S]*?<\/c:dLbls>/, "");
		const sp = /<c:spPr>([\s\S]*?)<\/c:spPr>/.exec(bare)?.[1] ?? "";
		const val = /<c:val>([\s\S]*?)<\/c:val>/.exec(s)?.[1] ?? "";
		return {
			name: /<c:tx>[\s\S]*?<c:v>([^<]*)<\/c:v>/.exec(s)?.[1] ?? "",
			smooth: /<c:smooth val="(\d)"\/>/.exec(s)?.[1] ?? null,
			symbol: /<c:marker>\s*<c:symbol val="(\w+)"/.exec(s)?.[1] ?? null,
			width: Number(/<a:ln w="(\d+)"/.exec(sp)?.[1] ?? 0),
			values: [...val.matchAll(/<c:pt idx="\d+"><c:v>([^<]*)<\/c:v>/g)].map((x) => Number(x[1])),
		};
	});
}

async function chartXml(option: object, extra: object = {}): Promise<string> {
	const deck = { format: "deckjson", version: 1, pages: [{ id: "p1", elements: [{ id: "ch", type: "chart", x: 10, y: 10, w: 400, h: 300, native: true, option, ...extra }] }] };
	const zip = await JSZip.loadAsync((await exportPptx(deck, { doc: document })).bytes);
	// The library numbers charts across exports in one process, so the part is not always chart1
	return (await zip.file(/^ppt\/charts\/chart\d+\.xml$/)[0]?.async("string")) ?? "";
}

const PT = 12700;

describe("X05 native line chart, per series", () => {
	it("X05 keeps smoothing, data points and line width of each series (the test book's nv-line case)", async () => {
		const sers = readSeries(
			await chartXml({
				...axes,
				series: [line({ name: "yield", smooth: true, lineStyle: { width: 3 } }), line({ name: "target", lineStyle: { width: 2 }, symbol: "none" })],
			}),
		);
		expect(sers.map((s) => s.name)).toEqual(["yield", "target"]);
		expect(sers.map((s) => s.smooth)).toEqual(["1", "0"]);
		expect(sers.map((s) => s.symbol)).toEqual(["circle", "none"]);
		expect(sers.map((s) => s.width)).toEqual([3 * PT, 2 * PT]);
	});

	it("X05 does not take the first series' values for the others (first plain, later smooth)", async () => {
		const sers = readSeries(await chartXml({ ...axes, series: [line({ name: "a", symbol: "none" }), line({ name: "b", smooth: true, lineStyle: { width: 4.5 } }), line({ name: "c" })] }));
		expect(sers.map((s) => s.smooth)).toEqual(["0", "1", "0"]);
		expect(sers.map((s) => s.symbol)).toEqual(["none", "circle", "circle"]);
		expect(sers.map((s) => s.width)).toEqual([2 * PT, 4.5 * PT, 2 * PT]);
	});

	it("X05 treats showSymbol false as no data points, and a number above 0 as smooth", async () => {
		const sers = readSeries(await chartXml({ ...axes, series: [line({ showSymbol: false, smooth: 0.5 }), line({ smooth: 0 }), line({ showSymbol: true, symbol: "rect" })] }));
		expect(sers.map((s) => s.symbol)).toEqual(["none", "circle", "square"]);
		expect(sers.map((s) => s.smooth)).toEqual(["1", "0", "0"]);
	});

	it("X05 writes a line width of 0 as no line for that series only", async () => {
		const xml = await chartXml({ ...axes, series: [line({ lineStyle: { width: 0 } }), line({ lineStyle: { width: 3 } })] });
		const sers = readSeries(xml);
		expect(sers.map((s) => s.width)).toEqual([0, 3 * PT]);
		const blocks = [...xml.matchAll(/<c:ser>([\s\S]*?)<\/c:ser>/g)].map((m) => m[1] ?? "");
		expect(blocks.map((b) => b.includes("<c:spPr><a:solidFill>") && /<c:spPr><a:solidFill>[\s\S]*?<a:ln><a:noFill\/><\/a:ln>/.test(b))).toEqual([true, false]);
	});

	it("X05 keeps every series' own values and point count", async () => {
		const sers = readSeries(await chartXml({ ...axes, series: [line({ data: [5, 6, 7, 8] }), line({ data: [{ value: 9 }, 8, 7, 6] })] }));
		expect(sers.map((s) => s.values)).toEqual([[5, 6, 7, 8], [9, 8, 7, 6]]);
	});

	it("X05 gives a single series the same result as before (default width 2, circle markers, no smoothing)", async () => {
		const sers = readSeries(await chartXml({ ...axes, series: [line({ name: "only" })] }));
		expect(sers).toEqual([{ name: "only", smooth: "0", symbol: "circle", width: 2 * PT, values: [1, 2, 3, 4] }]);
	});

	it("X05 patches the right chart when the slide has several (match by element name)", async () => {
		const elements = [
			{ id: "bars", type: "chart", x: 0, y: 0, w: 300, h: 200, native: true, option: { ...axes, series: [{ type: "bar", data: [1, 2, 3, 4] }] } },
			{ id: "l1", type: "chart", x: 0, y: 220, w: 300, h: 200, native: true, option: { ...axes, series: [line({ smooth: true }), line({})] } },
			{ id: "l2", type: "chart", x: 320, y: 220, w: 300, h: 200, native: true, option: { ...axes, series: [line({ symbol: "none" }), line({ lineStyle: { width: 6 } })] } },
		];
		const zip = await JSZip.loadAsync((await exportPptx({ format: "deckjson", version: 1, pages: [{ id: "p1", elements }] }, { doc: document })).bytes);
		const slide = (await zip.file("ppt/slides/slide1.xml")?.async("string")) ?? "";
		const rels = (await zip.file("ppt/slides/_rels/slide1.xml.rels")?.async("string")) ?? "";
		const partOf = async (id: string): Promise<Ser[]> => {
			const frame = slide.slice(slide.indexOf(`name="${id}"`));
			const rid = /<c:chart r:id="(rId\d+)"/.exec(frame)?.[1] ?? "";
			const target = new RegExp(`Id="${rid}"[^>]*Target="([^"]+)"|Target="([^"]+)"[^>]*Id="${rid}"`).exec(rels);
			const name = (target?.[1] ?? target?.[2] ?? "").replace(/^\//, "");
			return readSeries((await zip.file(name)?.async("string")) ?? "");
		};
		expect((await partOf("l1")).map((s) => [s.smooth, s.symbol, s.width])).toEqual([["1", "circle", 2 * PT], ["0", "circle", 2 * PT]]);
		expect((await partOf("l2")).map((s) => [s.smooth, s.symbol, s.width])).toEqual([["0", "none", 2 * PT], ["0", "circle", 6 * PT]]);
	});

	it("X05 patches line charts on the master too, both as a layout and merged into each page", async () => {
		const el = { id: "mch", type: "chart", x: 0, y: 0, w: 300, h: 200, native: true, option: { ...axes, series: [line({ smooth: true }), line({ symbol: "none", lineStyle: { width: 5 } })] } };
		for (const flatten of [false, true]) {
			const deck = { format: "deckjson", version: 1, master: { on: true, flatten, elements: [el] }, pages: [{ id: "p1", elements: [] }] };
			const zip = await JSZip.loadAsync((await exportPptx(deck, { doc: document })).bytes);
			const xml = (await zip.file(/^ppt\/charts\/chart\d+\.xml$/)[0]?.async("string")) ?? "";
			expect(readSeries(xml).map((s) => [s.smooth, s.symbol, s.width])).toEqual([["1", "circle", 2 * PT], ["0", "none", 5 * PT]]);
		}
	});

	it("X05 reports the per-series styles with the mapping, only for line charts", () => {
		const m = nativeMap({ ...axes, series: [line({ smooth: true, lineStyle: { width: 3 } }), line({ symbol: "none" })] }, zh);
		expect(m.ok && m.lineSeries).toEqual([
			{ smooth: true, marker: true, width: 3 },
			{ smooth: false, marker: false, width: 2 },
		]);
		const bar = nativeMap({ ...axes, series: [{ type: "bar", data: [1] }] }, zh);
		expect(bar.ok && bar.lineSeries).toBeNull();
		const area = nativeMap({ ...axes, series: [line({ areaStyle: {} })] }, zh);
		expect(area.ok && area.lineSeries).toBeNull();
	});

	it("X05 leaves a chart part with no series alone", () => {
		expect(patchChartSeries("<c:chartSpace/>", [{ smooth: true, marker: false, width: 3 }])).toBe("<c:chartSpace/>");
	});
});
