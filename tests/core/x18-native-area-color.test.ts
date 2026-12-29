// @vitest-environment happy-dom
/* X18: a native area has the color it has on the canvas, not that of its line. Read back from the exported file. What the
 * canvas draws was read off the SVG ECharts 5.5.1 makes of the same options. */
import { describe, expect, it } from "vitest";
import { exportLabelsFor } from "../../src/core/export/labels";
import { nativeMap } from "../../src/core/export/native-chart";
import { chart, deckOf, exportZip, page, type Rec } from "./export-zip-helpers";

const cat = { type: "category", data: ["a", "b"] };
const [RED, GREEN, BLUE] = ["FF0000", "00AA00", "0000FF"];
const first = (xml: string, re: RegExp): string => re.exec(xml)?.[1] ?? "none";
async function xmlOf(option: Rec, size: Rec = {}): Promise<string> {
	const { zip, problems } = await exportZip(deckOf([page("p1", [chart("ch", option, { native: true, ...size })])]));
	expect(problems).toEqual([]);
	return (await zip.file(/^ppt\/charts\/chart\d+\.xml$/)[0]?.async("string")) ?? "";
}
const lost = (option: Rec): string[] => {
	const m = nativeMap(option, exportLabelsFor("en"));
	return m.ok ? m.drop : ["not native"];
};

describe("X18 the color of an area", () => {
	const area = (more: Rec = {}): Rec => ({ type: "line", data: [1, 2], areaStyle: {}, ...more });
	const op = (...series: Rec[]): Rec => ({ xAxis: cat, yAxis: {}, series });
	/** `fill / line` of each series. */
	async function looks(...series: Rec[]): Promise<string[]> {
		const xml = await xmlOf(op(...series));
		return [...xml.matchAll(/<c:ser>[\s\S]*?<\/c:ser>/g)].map(([ser]) => `${first(ser, /<c:spPr>\s*<a:solidFill><a:srgbClr val="(\w+)"/)} / ${first(ser, /<a:ln\b[^>]*><a:solidFill><a:srgbClr val="(\w+)"/)}`);
	}
	const line = (color: string): Rec => ({ lineStyle: { color: `#${color}` } });
	const item = (color: unknown): Rec => ({ itemStyle: { color: typeof color === "string" ? `#${color}` : color } });
	const GRADIENT = { type: "linear", x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: "#0000ff" }, { offset: 1, color: "#ffffff" }] };

	it("X18 the color of the line is not that of the area", async () => {
		expect(await looks(area(line(RED)))).toEqual([`5470C6 / ${RED}`]);
		expect(await looks(area({ ...line(RED), ...item(GREEN) }))).toEqual([`${GREEN} / ${RED}`]);
		expect(await looks(area({ ...line(RED), areaStyle: { color: `#${BLUE}` } }))).toEqual([`${BLUE} / ${RED}`]);
	});

	it("X18 without a color of its own the line has the one of the series, not the one of the area", async () => {
		expect(await looks(area(item(GREEN)))).toEqual([`${GREEN} / ${GREEN}`]);
		expect(await looks(area({ ...item(GREEN), areaStyle: { color: `#${BLUE}` } }))).toEqual([`${BLUE} / ${GREEN}`]);
		expect(await looks(area({ areaStyle: { color: `#${BLUE}` } }))).toEqual([`${BLUE} / 5470C6`]);
	});

	it("X18 only series without an item color take one from the palette", async () => {
		expect(await looks(area(item(GREEN)), area(line(RED)), area())).toEqual([`${GREEN} / ${GREEN}`, `5470C6 / ${RED}`, "91CC75 / 91CC75"]);
	});

	it("X18 an area that cannot be written as it is keeps the color of its line, the closest there is", async () => {
		expect(await looks(area({ ...line(RED), areaStyle: { color: GRADIENT } }))).toEqual([`${RED} / ${RED}`]);
		expect(await looks(area({ ...line(RED), ...item(GRADIENT) }))).toEqual([`${RED} / ${RED}`]);
	});

	it("X18 a series without an area keeps the color of its line, in a chart with areas and in a line chart", async () => {
		expect((await looks(area(), { type: "line", data: [1, 2], ...line(RED) }))[1]).toBe(`${RED} / ${RED}`);
		expect((await looks({ type: "line", data: [1, 2], ...line(RED) }))[0]).toContain(RED);
		const m = nativeMap(op({ type: "line", data: [1, 2], ...item(GREEN) }, { type: "line", data: [1, 2] }), exportLabelsFor("en"));
		expect(m.ok && m.opts.chartColors).toEqual([GREEN, "5470C6"]);
	});

	it("X18 a palette of the chart is not on the list: an area takes its color from it, as on the canvas", () => {
		const withPalette = (s: Rec): Rec => ({ ...op(s), color: ["#123456"] });
		expect(lost(withPalette(area(line(RED))))).toEqual([]);
		expect(lost(withPalette(area({ ...line(RED), areaStyle: { color: `#${BLUE}` } })))).toEqual([]);
		expect(lost(withPalette({ type: "line", data: [1, 2], ...line(RED) }))).toEqual([]);
	});
});
