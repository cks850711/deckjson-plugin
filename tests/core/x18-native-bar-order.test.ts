// @vitest-environment happy-dom
/* X18: native bars that lie side by side stand in the order of the canvas, with all that belongs to them. Read back
 * from the exported file and the sheet in it. What the canvas draws was read off the SVG ECharts 5.5.1 makes of the
 * same options. */
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { exportLabelsFor } from "../../src/core/export/labels";
import { nativeMap } from "../../src/core/export/native-chart";
import { chart, deckOf, exportZip, page, type Rec } from "./export-zip-helpers";

const cat = { type: "category", data: ["a", "b"] };
const [RED, GREEN] = ["FF0000", "00AA00"];
const first = (xml: string, re: RegExp): string => re.exec(xml)?.[1] ?? "none";

async function exported(option: Rec): Promise<{ xml: string; sheet: string; strings: string[] }> {
	const { zip, problems } = await exportZip(deckOf([page("p1", [chart("ch", option, { native: true })])]));
	expect(problems).toEqual([]);
	const xml = (await zip.file(/^ppt\/charts\/chart\d+\.xml$/)[0]?.async("string")) ?? "";
	expect(new DOMParser().parseFromString(xml, "application/xml").getElementsByTagName("parsererror")).toHaveLength(0);
	const book = await JSZip.loadAsync((await zip.file(/\.xlsx$/)[0]?.async("uint8array")) ?? new Uint8Array());
	const strings = [...((await book.file("xl/sharedStrings.xml")?.async("string")) ?? "").matchAll(/<si><t[^>]*>([^<]*)<\/t>|<si><t[^>]*\/>/g)].map((m) => m[1] ?? "");
	return { xml, sheet: (await book.file("xl/worksheets/sheet1.xml")?.async("string")) ?? "", strings };
}
const lost = (option: Rec): string[] => {
	const m = nativeMap(option, exportLabelsFor("en"));
	return m.ok ? m.drop : ["not native"];
};

describe("X18 the order of bars that lie side by side", () => {
	const [A, B, C]: Rec[] = [
		{ name: "A", type: "bar", data: [1, 2], itemStyle: { color: `#${RED}`, borderColor: "#111111" }, label: { show: true, fontSize: 20, color: "#AA0000", fontFamily: "Georgia" } },
		{ name: "B", type: "bar", data: [3, 4], itemStyle: { color: `#${GREEN}` } },
		{ type: "bar", data: [5, { value: 6, label: { show: true, fontSize: 40 } }] },
	];
	const lying = (series: unknown[], y: Rec = {}, x: Rec = {}): Rec => ({ legend: {}, yAxis: { ...cat, ...y }, xAxis: x, series });
	const parts = (xml: string): string[] => [...xml.matchAll(/<c:ser>[\s\S]*?<\/c:ser>/g)].map((m) => m[0]);
	const texts = (xml: string, tag: string): string[] => [...(new RegExp(`<c:${tag}>[\\s\\S]*?</c:${tag}>`).exec(xml)?.[0] ?? "").matchAll(/<c:v>([^<]*)<\/c:v>/g)].map((m) => m[1] ?? "");
	const names = (xml: string): string[] => parts(xml).flatMap((s) => texts(s, "tx"));

	it("X18 they are written from the last to the first: the format starts at the bottom, the canvas at the top", async () => {
		const { xml } = await exported(lying([A, B, C]));
		expect(xml).toContain('<c:barDir val="bar"/>');
		expect(names(xml)).toEqual(["Series 3", "B", "A"]);
		expect(parts(xml).map((s) => texts(s, "val"))).toEqual([["5", "6"], ["3", "4"], ["1", "2"]]);
		expect(parts(xml).map((s) => first(s, /<c:order val="(\d+)"/))).toEqual(["0", "1", "2"]);
	});

	it("X18 colors, borders, labels and fonts go with their series", async () => {
		const ser = parts((await exported(lying([A, B, C]))).xml);
		expect(ser.map((s) => first(s, /<c:spPr>\s*<a:solidFill><a:srgbClr val="(\w+)"/))).toEqual(["FAC858", GREEN, RED]);
		expect(ser.map((s) => s.includes('<a:srgbClr val="111111"/>'))).toEqual([false, false, true]);
		const all = ser.map((s) => s.replace(/<c:dLbl>[\s\S]*?<\/c:dLbl>/g, ""));
		expect(all.map((s) => first(s, /<c:showVal val="(\d)"/))).toEqual(["0", "0", "1"]);
		expect(all.map((s) => first(s, /<a:defRPr\b[^>]*\bsz="(\d+)"/))).toEqual(["900", "900", "1500"]);
		expect(all.map((s) => s.includes('typeface="Georgia"'))).toEqual([false, false, true]);
		expect(ser.map((s) => first(s, /<c:dLbl>\s*<c:idx val="(\d)"\/>[\s\S]*?sz="3000"/))).toEqual(["1", "none", "none"]);
	});

	it("X18 the sheet behind the chart has the columns the series point to", async () => {
		const { xml, sheet, strings } = await exported(lying([A, B, C]));
		const cell = (ref: string): string => {
			const m = new RegExp(`<c r="${ref}"([^>]*)><v>([^<]*)</v>`).exec(sheet);
			return m?.[1]?.includes('t="s"') ? (strings[Number(m[2])] ?? "?") : (m?.[2] ?? "missing");
		};
		for (const [i, s] of parts(xml).entries()) {
			const column = "BCD".charAt(i);
			expect([...s.matchAll(/<c:f>([^<]*)<\/c:f>/g)].map((m) => m[1])).toEqual([`Sheet1!$${column}$1`, "Sheet1!$A$2:$A$3", `Sheet1!$${column}$2:$${column}$3`]);
			expect([cell(`${column}1`), cell(`${column}2`), cell(`${column}3`)]).toEqual([...texts(s, "tx"), ...texts(s, "val")]);
			expect([cell("A2"), cell("A3")]).toEqual(texts(s, "cat"));
		}
	});

	it("X18 a category axis that runs down does not change that: the canvas turns the categories, not the bars of one", async () => {
		// The native chart does not turn the axis. One that did (maxMin) would turn the bars of a category with it
		const { xml } = await exported(lying([A, B, C], { inverse: true }));
		expect(first(xml, /<c:catAx>[\s\S]*?<c:orientation val="(\w+)"/)).toBe("minMax");
		expect(names(xml)).toEqual(["Series 3", "B", "A"]);
	});

	it("X18 nor does a value axis that runs to the left", async () => {
		const { xml } = await exported(lying([A, B, C], {}, { inverse: true }));
		expect(first(xml, /<c:valAx>[\s\S]*?<c:orientation val="(\w+)"/)).toBe("maxMin");
		expect(names(xml)).toEqual(["Series 3", "B", "A"]);
	});

	it("X18 stacks, columns and a single series keep their order", async () => {
		const stacked = (...stacks: (string | undefined)[]): Rec[] => [A, B, C].map((s, i) => ({ ...s, stack: stacks[i] }));
		expect(names((await exported(lying(stacked("s", "s", "s")))).xml)).toEqual(["A", "B", "Series 3"]);
		// With any stack the native chart puts all series on top of one another
		expect(names((await exported(lying(stacked("s", "s", undefined)))).xml)).toEqual(["A", "B", "Series 3"]);
		expect(names((await exported(lying(stacked("s", "t", "u")))).xml)).toEqual(["A", "B", "Series 3"]);
		expect(names((await exported({ xAxis: cat, yAxis: {}, series: [A, B, C] })).xml)).toEqual(["A", "B", "Series 3"]);
		expect(names((await exported(lying([A]))).xml)).toEqual(["A"]);
	});

	it("X18 the option is left as it is, and so is the list of lost settings", () => {
		const option = lying([A, B, { ...C, label: { show: true, position: "inside" } }]);
		const before = JSON.stringify(option);
		expect(lost(option)).toEqual(lost({ ...option, xAxis: cat, yAxis: {} }));
		expect(JSON.stringify(option)).toBe(before);
	});
});
