// @vitest-environment happy-dom
/* X29: see-through colors, the opacity of bars, slices, lines and points, and the dashes of lines reach the native chart. */
import { describe, expect, it } from "vitest";
import { exportLabelsFor } from "../../src/core/export/labels";
import { nativeMap } from "../../src/core/export/native-chart";
import { chart, deckOf, exportZip, page, type Rec } from "./export-zip-helpers";

const cat = { type: "category", data: ["a", "b"] };
const plot = (type: string, more: Rec, top: Rec = {}): Rec => ({ xAxis: cat, yAxis: {}, series: [{ type, data: [1, 2], ...more }], ...top });
const dots = (type: string, more: Rec): Rec => ({ xAxis: { type: "value" }, yAxis: { type: "value" }, series: [{ type, data: [[1, 2], [3, 4]], ...more }] });
async function part(op: Rec): Promise<string> {
	const { zip, problems } = await exportZip(deckOf([page("p1", [chart("c", op, { native: true })])]));
	expect(problems).toEqual([]);
	return (await zip.file(/^ppt\/charts\/chart\d+\.xml$/)[0]?.async("string")) ?? "";
}
const dropped = (op: Rec): string[] => {
	const m = nativeMap(op, exportLabelsFor("en"));
	return m.ok ? m.drop : [m.reason];
};
/** Each color in a piece of XML, as its digits and its alpha in percent. */
const colors = (xml = ""): string[] => [...xml.matchAll(/<a:srgbClr val="(\w+)"(?:\/>|>(?:<a:alpha val="(\d+)"\/>)?<\/a:srgbClr>)/g)].map((m) => `${m[1] ?? ""} ${Math.round(Number(m[2] ?? 100000) / 1000)}`);
const shape = (xml: string): string => /<c:ser>[\s\S]*?(<c:spPr>[\s\S]*?<\/c:spPr>)/.exec(xml)?.[1] ?? "";
const marker = (xml: string): string => /<c:marker>[\s\S]*?<\/c:marker>/.exec(xml)?.[0] ?? "";
const HALF = "rgba(1,2,3,0.5)";

describe("X29 see-through colors", () => {
	it("X29 are written with how solid they are wherever a chart has a color", async () => {
		const op = plot("bar", { itemStyle: { color: HALF, borderColor: "#FF000080" }, label: { show: true, color: "hsla(120,100%,25%,0.25)" } }, {
			title: { text: "T", textStyle: { color: "rgba(10,20,30,0.1)" } },
			legend: { textStyle: { color: "rgba(10,20,30,0.2)" } },
			backgroundColor: "rgba(10,20,30,0.3)",
			xAxis: { ...cat, name: "n", nameTextStyle: { color: "rgba(10,20,30,0.4)" }, axisLabel: { color: "rgba(10,20,30,0.6)" }, axisLine: { lineStyle: { color: "rgba(10,20,30,0.7)" } } },
			yAxis: { splitLine: { lineStyle: { color: ["rgba(10,20,30,0.8)"] } }, minorSplitLine: { show: true, lineStyle: { color: "rgba(10,20,30,0.9)" } } },
		});
		const xml = await part(op);
		const all = new Set(colors(xml));
		expect(colors(shape(xml))).toEqual(["010203 50", "FF0000 50"]);
		expect([...all].filter((c) => c.startsWith("008000"))).toEqual(["008000 25"]);
		expect([10, 20, 30, 40, 60, 70, 80, 90].filter((n) => !all.has(`0A141E ${n}`))).toEqual([]);
		expect(dropped(op)).toEqual([]);
	});

	it("X29 nothing that stood for a color is left in the chart, and a solid color stays solid beside a see-through one of the same digits", async () => {
		// The first digits that would stand for a color are a color of this chart
		const xml = await part({ xAxis: cat, yAxis: {}, series: [HALF, "#010203", "#01F00D", "rgba(9,9,9,0)"].map((color) => ({ type: "bar", data: [1, 2], itemStyle: { color } })) });
		const fills = [...xml.matchAll(/<c:ser>[\s\S]*?<c:spPr>([\s\S]*?)<\/a:solidFill>/g)].flatMap((m) => colors(m[1]));
		expect(fills).toEqual(["010203 50", "010203 100", "01F00D 100", "090909 0"]);
		expect(xml).not.toMatch(/01F00[EF]/);
	});

	it("X29 the palette may have them, and names", async () => {
		const op = { ...plot("bar", {}, { color: ["steelblue", HALF] }), series: [1, 2, 3].map((n) => ({ type: "bar", name: `s${n}`, data: [n] })) };
		const xml = await part(op);
		expect([...xml.matchAll(/<c:ser>[\s\S]*?<c:spPr>([\s\S]*?)<\/a:solidFill>/g)].flatMap((m) => colors(m[1]))).toEqual(["4682B4 100", "010203 50", "4682B4 100"]);
	});

	it("X29 an area is as solid as its color and its opacity together", async () => {
		const op = plot("line", { areaStyle: { color: HALF, opacity: 0.5 } });
		expect(colors(shape(await part(op)))[0]).toBe("010203 25");
		expect(dropped(op)).toEqual([]);
	});

	it("X29 the option is left as it was", () => {
		const op = plot("bar", { itemStyle: { color: HALF, opacity: 0.5 } });
		const before = JSON.stringify(op);
		nativeMap(op, exportLabelsFor("en"));
		expect(JSON.stringify(op)).toBe(before);
	});
});

describe("X29 opacity", () => {
	it("X29 of bars: the fill and the border", async () => {
		const op = plot("bar", { itemStyle: { color: "#112233", borderColor: "#445566", opacity: 0.4 } });
		expect(colors(shape(await part(op)))).toEqual(["112233 40", "445566 40"]);
		expect(dropped(op)).toEqual([]);
	});

	it("X29 of bars without a color of their own: the one of the palette, and the next series has the next one", async () => {
		const xml = await part({ xAxis: cat, yAxis: {}, series: [{ type: "bar", data: [1], itemStyle: { opacity: 0.4 } }, { type: "bar", data: [1] }] });
		expect([...xml.matchAll(/<c:ser>[\s\S]*?<c:spPr>([\s\S]*?)<\/a:solidFill>/g)].flatMap((m) => colors(m[1]))).toEqual(["5470C6 40", "91CC75 100"]);
	});

	it("X29 of slices, each its own", async () => {
		const op: Rec = { series: [{ type: "pie", itemStyle: { opacity: 0.4, borderColor: "#000000" }, data: [{ value: 1 }, { value: 2, itemStyle: { opacity: 0.8 } }] }] };
		const xml = await part(op);
		expect([...xml.matchAll(/<c:dPt>[\s\S]*?<\/c:dPt>/g)].map((m) => colors(m[0]))).toEqual([["5470C6 40", "000000 40"], ["91CC75 80", "000000 80"]]);
		expect(dropped(op)).toEqual([]);
	});

	it("X29 of a line and of its points, apart from each other", async () => {
		const look = { symbol: "circle", symbolSize: 10, lineStyle: { opacity: 0.3 } };
		const line = await part(plot("line", look));
		expect([...new Set(colors(shape(line)))]).toEqual(["5470C6 30"]);
		expect(colors(marker(line))).toEqual(["5470C6 100"]);
		const points = await part(plot("line", { itemStyle: { opacity: 0.3 } }));
		expect([...new Set(colors(shape(points)))]).toEqual(["5470C6 100"]);
		// Hollow points: white inside
		expect(colors(marker(points))).toEqual(["FFFFFF 30", "5470C6 30"]);
		expect(dropped(plot("line", look))).toEqual([]);
	});

	it("X29 of the line of a scatter chart", async () => {
		const op = dots("line", { lineStyle: { opacity: 0.3 } });
		const xml = await part(op);
		expect(colors(/<a:ln[\s\S]*?<\/a:ln>/.exec(shape(xml))?.[0])).toEqual(["5470C6 30"]);
		expect(colors(marker(xml))).toEqual(["FFFFFF 100", "5470C6 100"]);
		expect(dropped(op)).toEqual([]);
	});

	it("X29 of the points of an area chart is still lost: it has none", () => {
		expect(dropped(plot("line", { areaStyle: {}, itemStyle: { opacity: 0.3 } }))).toEqual(["opacity"]);
	});
});

describe("X29 dashes", () => {
	const dashOf = (xml: string): (string | undefined)[] => [...xml.matchAll(/<c:ser>[\s\S]*?<\/c:ser>/g)].map((m) => /<a:prstDash val="(\w+)"/.exec(shape(m[0]))?.[1]);
	it("X29 each line has its own, and its points have none", async () => {
		const op = { xAxis: cat, yAxis: {}, series: ["dashed", "dotted", "solid", undefined].map((type) => ({ type: "line", data: [1, 2], lineStyle: { type } })) };
		const xml = await part(op);
		expect(dashOf(xml)).toEqual(["dash", "dot", "solid", "solid"]);
		expect(marker(xml)).toContain('<a:prstDash val="solid"/>');
		expect(dropped(op)).toEqual([]);
	});

	it.each([["line", plot("line", { lineStyle: { type: [5, 10] } })], ["scatter", dots("line", { lineStyle: { type: [5, 10] } })]])("X29 dashes of a length of their own are on the list: %s", (_kind, op) => {
		expect(dropped(op)).toEqual(["lineType"]);
	});
});
