// @vitest-environment happy-dom
/* X15: a native line chart keeps the shape and size of its data points, per series and per point, and a native
 * area chart the line width of each series. Read back from the exported file. A px on the canvas is 0.75 pt, or
 * 9525 EMU, on the slide. What the canvas draws was read off the SVG ECharts 5.5.1 makes of the same options. */
import { describe, expect, it } from "vitest";
import { exportLabelsFor } from "../../src/core/export/labels";
import { nativeMap } from "../../src/core/export/native-chart";
import { chart, deckOf, exportZip, page, type Rec } from "./export-zip-helpers";

const PX = 9525;
const axes = { xAxis: { type: "category", data: ["a", "b", "c", "d"] }, yAxis: { type: "value" } };
const line = (more: Rec = {}): Rec => ({ type: "line", data: [1, 2, 3, 4], ...more });
const area = (more: Rec = {}): Rec => line({ areaStyle: {}, ...more });
const GREEN = { color: "#3F9142" };

async function seriesXml(...series: Rec[]): Promise<string[]> {
	const { zip, problems } = await exportZip(deckOf([page("p1", [chart("ch", { ...axes, series }, { native: true })])]));
	expect(problems).toEqual([]);
	const xml = (await zip.file(/^ppt\/charts\/chart\d+\.xml$/)[0]?.async("string")) ?? "";
	expect(new DOMParser().parseFromString(xml, "application/xml").getElementsByTagName("parsererror")).toHaveLength(0);
	return [...xml.matchAll(/<c:ser>[\s\S]*?<\/c:ser>/g)].map((m) => m[0]);
}

const POINTS = /<c:dPt>[\s\S]*?<\/c:dPt>/g;
const MARKER = /<c:marker>[\s\S]*?<\/c:marker>/;
/** `color px dash` of the first line in a piece of the part, "none" without one. */
const strokeOf = (xml: string): string => {
	const m = /<a:ln w="(\d+)"[^>]*><a:solidFill><a:srgbClr val="(\w+)"[\s\S]*?<a:prstDash val="(\w+)"/.exec(xml);
	return m ? `${m[2] ?? ""} ${Number((Number(m[1]) / PX).toFixed(3))} ${m[3] ?? ""}` : "none";
};
/** Shape and size of the first marker, then its fill and outline: "square 9 3F9142 / none". */
const marker = (xml: string): string => {
	const m = MARKER.exec(xml)?.[0] ?? "";
	const shape = /<c:symbol val="(\w+)"/.exec(m)?.[1] ?? "missing";
	if (shape === "none") return shape;
	return `${shape} ${/<c:size val="(\d+)"/.exec(m)?.[1] ?? "?"} ${/<c:spPr>\s*<a:solidFill><a:srgbClr val="(\w+)"/.exec(m)?.[1] ?? "?"} / ${strokeOf(m)}`;
};
const own = (ser: string): string => ser.replace(POINTS, "");
const points = (ser: string): string[] => [...ser.matchAll(POINTS)].map((m) => `${/<c:idx val="(\d+)"/.exec(m[0])?.[1] ?? "?"}: ${marker(m[0])}`);
const markers = async (...series: Rec[]): Promise<string[]> => (await seriesXml(...series.map((s) => ({ itemStyle: GREEN, ...s })))).map((s) => marker(own(s)));
const lost = (...series: Rec[]): string[] => {
	const m = nativeMap({ ...axes, series }, exportLabelsFor("en"));
	return m.ok ? m.drop : ["not native"];
};

describe("X15 the shape of the data points", () => {
	it("X15 a line that says nothing has the points of the canvas: hollow circles, 4 px wide with an outline of 2 px", async () => {
		expect(await markers(line())).toEqual(["circle 3 FFFFFF / 3F9142 2 solid"]);
		expect(lost(line())).toEqual([]);
	});

	it.each([
		["circle", "circle"],
		["rect", "square"],
		["square", "square"],
		["triangle", "triangle"],
		["diamond", "diamond"],
		["line", "dash"],
	])("X15 %s is written as %s, filled, without an outline", async (symbol, shape) => {
		expect(await markers(line({ symbol, symbolSize: 12 }))).toEqual([`${shape} 9 3F9142 / none`]);
	});

	it.each([
		["roundRect", "square"],
		["pin", "circle"],
		["arrow", "triangle"],
		["path://M0 0L10 10Z", "circle"],
		["emptypath://M0 0L10 10Z", "circle"],
		["image://data:image/png;base64,AAAA", "circle"],
	])("X15 %s has no match: the closest shape is %s, and it is on the list of lost settings", async (symbol, shape) => {
		expect(await markers(line({ symbol, symbolSize: 12 }))).toEqual([`${shape} 9 3F9142 / none`]);
		expect(lost(line({ symbol }))).toEqual(["symbolShape"]);
	});

	it.each([
		["emptyCircle", "circle"],
		["emptyRect", "square"],
		["emptyTriangle", "triangle"],
		["emptyDiamond", "diamond"],
	])("X15 %s is a white %s with an outline of the series color, whatever the option says about borders", async (symbol, shape) => {
		expect(await markers(line({ symbol, symbolSize: 12, itemStyle: { ...GREEN, borderColor: "#112233", borderWidth: 5 } }))).toEqual([`${shape} 9 FFFFFF / 3F9142 2 solid`]);
	});

	it("X15 a filled point has the border of the option, 1 px when it only gives a color", async () => {
		expect(await markers(line({ symbol: "rect", symbolSize: 12, itemStyle: { ...GREEN, borderColor: "#112233" } }), line({ symbol: "circle", symbolSize: 12, itemStyle: { ...GREEN, borderColor: "#112233", borderWidth: 3 } }))).toEqual([
			"square 9 3F9142 / 112233 1 solid",
			"circle 9 3F9142 / 112233 3 solid",
		]);
	});

	it("X15 a name ECharts does not know is a square; one that is empty or no text a filled circle", async () => {
		expect(await markers(line({ symbol: "star" }), line({ symbol: "" }), line({ symbol: null }), line({ symbol: 5 }))).toEqual(["square 3 3F9142 / none", ...Array<string>(3).fill("circle 3 3F9142 / none")]);
	});

	it("X15 each series has its own shape and size, or no points", async () => {
		const sers = await seriesXml(line({ symbol: "diamond", symbolSize: 12 }), line(), line({ symbol: "none" }), line({ symbol: "rect", showSymbol: false }), line({ symbol: "emptyNone" }));
		expect(sers.map((s) => marker(s).split(" ").slice(0, 2).join(" "))).toEqual(["diamond 9", "circle 3", "none", "none", "none"]);
		expect(sers.every((s) => !s.includes("<c:dPt>"))).toBe(true);
	});
});

describe("X15 the size of the data points", () => {
	it.each([
		[4, 3],
		[8, 6],
		// The format has whole points only: the nearest one, a half goes up
		[10, 8],
		[13, 10],
		[20, 15],
		["12", 9],
		[-20, 15],
		// It allows 2 to 72
		[1, 2],
		[96, 72],
		[200, 72],
		// A width and a height of their own: the larger one
		[[8, 20], 15],
	])("X15 a symbolSize of %j px is %i pt", async (symbolSize, pt) => {
		expect(await markers(line({ symbol: "circle", symbolSize }))).toEqual([`circle ${pt} 3F9142 / none`]);
	});

	it("X15 a size the format does not have is on the list of lost settings", () => {
		expect([1, 200, [8, 20]].map((symbolSize) => lost(line({ symbolSize })))).toEqual(Array(3).fill(["symbolSize"]));
	});

	it("X15 a size of 0, or one that is no number, draws no points", async () => {
		expect(await markers(...[0, [0, 0], "x", "12px", null].map((symbolSize) => line({ symbol: "rect", symbolSize })))).toEqual(Array(5).fill("none"));
	});
});

describe("X15 single points", () => {
	it("X15 a point with a shape or size of its own gets it, the others stay with the series", async () => {
		const data = [1, { value: 2, symbol: "rect" }, { value: 3, symbolSize: 20 }, { value: 4, symbol: "emptyDiamond", symbolSize: 8 }];
		const [ser = "", other = ""] = await seriesXml(line({ data, symbol: "triangle", symbolSize: 12, itemStyle: GREEN }), line());
		expect(marker(own(ser))).toBe("triangle 9 3F9142 / none");
		expect(points(ser)).toEqual(["1: square 9 3F9142 / none", "2: triangle 15 3F9142 / none", "3: diamond 6 FFFFFF / 3F9142 2 solid"]);
		expect(points(other)).toEqual([]);
	});

	it("X15 a point can be hidden, and one can show in a series without points", async () => {
		const [a = "", b = ""] = await seriesXml(line({ data: [1, { value: 2, symbol: "none" }, 3, 4] }), line({ symbol: "none", itemStyle: GREEN, data: [1, 2, { value: 3, symbol: "diamond" }, 4] }));
		expect(points(a)).toEqual(["1: none"]);
		expect([marker(own(b)), points(b)]).toEqual(["none", ["2: diamond 3 3F9142 / none"]]);
	});

	it("X15 showSymbol false hides points with a shape of their own too, as on the canvas", async () => {
		const [ser = ""] = await seriesXml(line({ showSymbol: false, data: [1, { value: 2, symbol: "rect" }, 3, 4] }));
		expect([marker(own(ser)), points(ser)]).toEqual(["none", []]);
	});

	it("X15 a point that sets the same as its series, or nothing, writes nothing; nor does one without a category", async () => {
		const data = [{ value: 1, symbol: "rect" }, { value: 2 }, { value: 3, symbolSize: 8, symbol: null }, null, { value: 5, symbol: "diamond" }];
		const [ser = ""] = await seriesXml(line({ symbol: "rect", symbolSize: 8, data }));
		expect(points(ser)).toEqual([]);
	});

	it("X15 a point keeps the line of its series and stands in the order of the format", async () => {
		const [ser = ""] = await seriesXml(line({ smooth: true, lineStyle: { width: 5 }, label: { show: true }, data: [1, { value: 2, symbol: "rect", label: { show: false } }, 3, 4] }));
		const at = ["<c:tx>", "<c:marker>", "<c:dPt>", "<c:dLbls>", "<c:cat>", "<c:val>", "<c:smooth"].map((t) => ser.indexOf(t));
		expect(at.every((v) => v >= 0)).toBe(true);
		expect(at).toEqual([...at].sort((a, b) => a - b));
		const [dPt = ""] = ser.match(POINTS) ?? [];
		const shape = /<c:spPr>[\s\S]*?<\/c:spPr>/.exec(ser)?.[0] ?? "missing";
		expect(shape).toContain("<a:ln w=");
		expect(dPt.replace(MARKER, "<m/>")).toBe(`<c:dPt><c:idx val="1"/><m/><c:bubble3D val="0"/>${shape}</c:dPt>`);
		// The label of that point is still its own
		expect(ser).toContain('<c:dLbl><c:idx val="1"/><c:delete val="1"/></c:dLbl>');
	});
});

/** The line of the series itself. */
const lineOf = (ser: string): string => strokeOf(/<c:spPr>[\s\S]*?<\/c:spPr>/.exec(ser)?.[0] ?? "");

describe("X15 the line of an area chart", () => {
	const lines = async (...series: Rec[]): Promise<string[]> => (await seriesXml(...series.map((s) => ({ itemStyle: GREEN, ...s })))).map(lineOf);

	it("X15 each series has its own line width, 2 px when it sets none", async () => {
		expect(await lines(area({ lineStyle: { width: 3 } }), area(), area({ lineStyle: { width: 0.5 } }), area({ lineStyle: { width: 0 } }))).toEqual(["3F9142 3 solid", "3F9142 2 solid", "3F9142 0.5 solid", "none"]);
	});

	it("X15 a width written as text is read, one below 0 is no line, one that is no number counts as not set", async () => {
		expect(await lines(area({ lineStyle: { width: "3px" } }), area({ lineStyle: { width: -1 } }), area({ lineStyle: { width: "thick" } }), area({ lineStyle: null }))).toEqual(["3F9142 3 solid", "none", "3F9142 2 solid", "3F9142 2 solid"]);
	});

	it("X15 the line has its own color, dashes and opacity; the area keeps those it had", async () => {
		const sers = await seriesXml(area({ itemStyle: GREEN, areaStyle: { color: "#445566", opacity: 0.5 }, lineStyle: { color: "#CC2222", width: 4, type: "dashed", opacity: 0.25 } }), area({ itemStyle: GREEN, lineStyle: { opacity: 0 } }));
		expect(sers.map(lineOf)).toEqual(["CC2222 4 dash", "none"]);
		expect(sers[0]).toContain('<a:srgbClr val="CC2222"><a:alpha val="25000"/></a:srgbClr>');
		expect(sers[0]).toContain('<c:spPr><a:solidFill><a:srgbClr val="445566"><a:alpha val="50000"/></a:srgbClr></a:solidFill><a:ln');
		expect(sers[1]).toContain('<a:srgbClr val="3F9142"><a:alpha val="70000"/></a:srgbClr></a:solidFill>');
	});

	it("X15 the border of the points has nothing to do with it: an area has no points in the format", async () => {
		const sers = await seriesXml(area({ lineStyle: { width: 4 }, itemStyle: { ...GREEN, borderWidth: 1, borderColor: "#112233" } }));
		expect(sers.map(lineOf)).toEqual(["3F9142 4 solid"]);
		expect(sers[0]).not.toMatch(/112233|<c:marker>|<c:dPt>/);
		expect(lost(area({ symbol: "rect" }))).toEqual(["symbolShape"]);
	});
});
