// @vitest-environment happy-dom
/* X26: a native scatter chart is the kind of chart PowerPoint makes itself, and one whose points are joined shows the
 * lines, the shapes, the sizes and the colours of the canvas. Read back from the exported file. */
import { readFileSync } from "node:fs";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { exportLabelsFor } from "../../src/core/export/labels";
import { nativeMap } from "../../src/core/export/native-chart";
import { chart, deckOf, exportZip, page, type Rec } from "./export-zip-helpers";

const parse = (xml: string): Document => new DOMParser().parseFromString(xml, "application/xml");
async function files(option: Rec): Promise<{ doc: Document; cells: Record<string, string> }> {
	const { zip, problems } = await exportZip(deckOf([page("p1", [chart("c", option, { native: true })])]));
	expect(problems).toEqual([]);
	const book = await JSZip.loadAsync((await zip.file(/^ppt\/embeddings\/.+\.xlsx$/)[0]?.async("uint8array")) ?? new Uint8Array());
	const sheet = (await book.file("xl/worksheets/sheet1.xml")?.async("string")) ?? "";
	return {
		doc: parse((await zip.file(/^ppt\/charts\/chart\d+\.xml$/)[0]?.async("string")) ?? ""),
		cells: Object.fromEntries([...sheet.matchAll(/<c r="([A-Z]+\d+)"><v>([^<]*)<\/v><\/c>/g)].map((m) => [m[1] ?? "", m[2] ?? ""])),
	};
}
const kid = (el: Element | undefined, ...path: string[]): Element | undefined =>
	path.reduce<Element | undefined>((at, tag) => Array.from(at?.children ?? []).find((k) => k.tagName === tag), el);
const kids = (el: Element | undefined, tag: string): Element[] => Array.from(el?.children ?? []).filter((k) => k.tagName === tag);
const val = (el: Element | undefined, ...path: string[]): string | null => kid(el, ...path)?.getAttribute("val") ?? null;
const all = (doc: Document, tag: string): Element[] => Array.from(doc.getElementsByTagName(tag));
const dropped = (option: Rec): string[] => {
	const m = nativeMap(option, exportLabelsFor("en"));
	return m.ok ? m.drop : [m.reason];
};

const num = { type: "value" };
const plot = (series: Rec[], x: Rec = {}, y: Rec = {}): Rec => ({ xAxis: { ...num, ...x }, yAxis: { ...num, ...y }, series });
const line = (data: unknown[], more: Rec = {}): Rec => ({ type: "line", data, ...more });
const PTS = [[1, 2], [3, 4], [5, 1]];

/** What a marker looks like: shape, size, fill, how solid, and the width and colour of its outline. */
function marker(m: Element | undefined): unknown[] {
	const [fill, edge] = [kid(m, "c:spPr", "a:solidFill", "a:srgbClr"), kid(m, "c:spPr", "a:ln")];
	return [val(m, "c:symbol"), val(m, "c:size"), fill?.getAttribute("val"), val(fill, "a:alpha"), kid(edge, "a:noFill") ? null : [edge?.getAttribute("w"), val(edge, "a:solidFill", "a:srgbClr")]];
}
const lineOf = (el: Element | undefined): unknown => {
	const ln = kid(el, "c:spPr", "a:ln");
	return kid(ln, "a:noFill") ? null : [ln?.getAttribute("w"), val(ln, "a:solidFill", "a:srgbClr"), val(ln, "a:prstDash")];
};

describe("X26 the same kind of chart as PowerPoint's own", () => {
	const answer = parse(readFileSync("tests/core/scatter-powerpoint.xml", "utf8"));
	const mine = plot([
		{ type: "scatter", name: "Y 值", data: [[0.7, 2.7], [1.8, 3.2], [2.6, 0.8]] },
		{ type: "scatter", name: "乙", data: [[0.7, 1.5], [1.8, -1], [2.6, 2.2]] },
	]);
	const cellsOf = (ser: Element, tag: string): unknown => {
		const ref = kid(ser, tag, tag === "c:tx" ? "c:strRef" : "c:numRef");
		const points = Array.from(ref?.getElementsByTagName("c:v") ?? []).map((v) => v.textContent ?? "");
		// The name of the sheet is that of the program's language
		return [kid(ref, "c:f")?.textContent?.replace(/^.*!/, ""), tag === "c:tx" ? points : points.map((p) => Number(Number(p).toFixed(9)))];
	};
	const seriesOf = (doc: Document): unknown[] => all(doc, "c:ser").map((s) => ({
		order: [val(s, "c:idx"), val(s, "c:order")],
		name: cellsOf(s, "c:tx"),
		x: cellsOf(s, "c:xVal"),
		y: cellsOf(s, "c:yVal"),
		line: lineOf(s),
		symbol: val(s, "c:marker", "c:symbol"),
		// PowerPoint draws a thin outline in the colour of the point; the canvas has none, so there is none here
		oneColour: !!kid(s, "c:marker", "c:spPr", "a:solidFill") && (!!kid(s, "c:marker", "c:spPr", "a:ln", "a:noFill") || val(s, "c:marker", "c:spPr", "a:solidFill", "a:schemeClr") === val(s, "c:marker", "c:spPr", "a:ln", "a:solidFill", "a:schemeClr")),
		smooth: val(s, "c:smooth"),
	}));
	const axesOf = (doc: Document): unknown[] => {
		const ids = all(doc, "c:scatterChart").flatMap((c) => kids(c, "c:axId").map((a) => a.getAttribute("val")));
		return kids(all(doc, "c:plotArea")[0], "c:valAx").map((a) => ({
			at: ids.indexOf(val(a, "c:axId")),
			across: ids.indexOf(val(a, "c:crossAx")),
			side: val(a, "c:axPos"),
			direction: val(a, "c:scaling", "c:orientation"),
			open: [val(a, "c:scaling", "c:min"), val(a, "c:scaling", "c:max")],
			crosses: val(a, "c:crosses"),
			between: val(a, "c:crossBetween"),
			grid: !!kid(a, "c:majorGridlines"),
			hidden: val(a, "c:delete"),
		}));
	};

	it("X26 the kind of chart, the ranges and the numbers of each series, the points and the axes are PowerPoint's", async () => {
		const { doc } = await files(mine);
		const kindOf = (d: Document): unknown[] => all(d, "c:scatterChart").map((c) => [val(c, "c:scatterStyle"), val(c, "c:varyColors")]);
		expect(kindOf(doc)).toEqual(kindOf(answer));
		expect(seriesOf(answer)).toHaveLength(2);
		expect(seriesOf(doc)).toEqual(seriesOf(answer));
		expect(axesOf(answer)).toHaveLength(2);
		expect(axesOf(doc)).toEqual(axesOf(answer));
		for (const other of ["c:catAx", "c:dateAx", "c:serAx"]) expect(all(doc, other)).toEqual([]);
	});

	it("X26 every number has its cell in the sheet behind the chart", async () => {
		const { cells } = await files(mine);
		expect(Object.fromEntries(Object.entries(cells).filter(([k]) => !k.endsWith("1")))).toEqual({ A2: "0.7", A3: "1.8", A4: "2.6", B2: "2.7", B3: "3.2", B4: "0.8", C2: "1.5", C3: "-1", C4: "2.2" });
	});
});

describe("X26 points joined by a line", () => {
	it("X26 straight, smoothed and not joined, side by side in one chart", async () => {
		const { doc } = await files(plot([line(PTS, { lineStyle: { width: 4, color: "#112233", type: "dashed" } }), line(PTS, { smooth: true }), { type: "scatter", data: PTS }]));
		expect(all(doc, "c:scatterChart")).toHaveLength(1);
		const ss = all(doc, "c:ser");
		expect(ss.map(lineOf)).toEqual([["38100", "112233", "dash"], ["19050", "91CC75", "solid"], null]);
		expect(ss.map((s) => val(s, "c:smooth"))).toEqual(["0", "1", "0"]);
	});

	it("X26 the legend has room for the longer keys of dashed lines", async () => {
		const wide = async (type: string): Promise<number> => {
			const { doc } = await files({ ...plot([line(PTS, { name: "A", lineStyle: { type } }), line(PTS, { name: "B" })]), legend: { bottom: 5 } });
			return Number(val(all(doc, "c:legend")[0], "c:layout", "c:manualLayout", "c:w"));
		};
		expect(await wide("dashed")).toBeGreaterThan((await wide("solid")) * 1.5);
	});

	it("X26 without a word each type has the points of the canvas", async () => {
		const { doc } = await files(plot([line(PTS), { type: "scatter", data: PTS }]));
		expect(all(doc, "c:ser").map((s) => marker(kid(s, "c:marker")))).toEqual([["circle", "3", "FFFFFF", null, ["19050", "5470C6"]], ["circle", "8", "91CC75", "80000", null]]);
	});

	it.each([
		["circle", "circle", false], ["rect", "square", false], ["triangle", "triangle", false], ["diamond", "diamond", false],
		["emptyCircle", "circle", true], ["emptyRect", "square", true], ["emptyTriangle", "triangle", true], ["emptyDiamond", "diamond", true],
	])("X26 %s is a %s", async (symbol, shape, hollow) => {
		const op = plot([line(PTS, { symbol, symbolSize: 16, itemStyle: { color: "#C0392B" } })]);
		const { doc } = await files(op);
		expect(marker(kid(all(doc, "c:ser")[0], "c:marker"))).toEqual([shape, "12", hollow ? "FFFFFF" : "C0392B", null, hollow ? ["19050", "C0392B"] : null]);
		expect(dropped(op)).toEqual([]);
	});

	it("X26 a shape the format does not have, and one that is wider than high, are on the list", () => {
		expect(dropped(plot([line(PTS, { symbol: "pin", symbolSize: 16 })]))).toEqual(["symbolShape"]);
		expect(dropped(plot([line(PTS, { symbolSize: [30, 10] })]))).toEqual(["symbolSize"]);
	});

	it("X26 a line without points, and points with a border", async () => {
		const { doc } = await files(plot([line(PTS, { symbol: "none" }), line(PTS, { showSymbol: false }), line(PTS, { symbol: "circle", symbolSize: 12, itemStyle: { borderColor: "#010203", borderWidth: 4, opacity: 0.5 } })]));
		const ss = all(doc, "c:ser");
		expect(ss.map((s) => val(s, "c:marker", "c:symbol"))).toEqual(["none", "none", "circle"]);
		expect(marker(kid(ss[2], "c:marker"))).toEqual(["circle", "9", "FAC858", "50000", ["38100", "010203"]]);
	});

	it("X26 a point with a look of its own has it, and the line goes on through it", async () => {
		const op = plot([line([[1, 2], { value: [3, 4], symbol: "diamond", symbolSize: 20, itemStyle: { color: "#FF0000" } }, [5, 1]], { symbol: "circle", symbolSize: 8 })]);
		const { doc } = await files(op);
		const [ser] = all(doc, "c:ser");
		expect(kids(ser, "c:dPt").map((p) => [val(p, "c:idx"), marker(kid(p, "c:marker")), lineOf(p)])).toEqual([["1", ["diamond", "15", "FF0000", null, null], ["19050", "5470C6", "solid"]]]);
		expect(dropped(op)).toEqual([]);
	});

	it("X26 a series holds only what the format allows, in its order", async () => {
		const ORDER = ["idx", "order", "tx", "spPr", "marker", "dPt", "dLbls", "trendline", "errBars", "xVal", "yVal", "smooth"];
		const label = { show: true, position: "right" };
		const { doc } = await files(plot([line([[1, 2], { value: [3, 4], symbolSize: 20, label: { show: false } }], { label }), { type: "scatter", data: PTS, label }]));
		for (const ser of all(doc, "c:ser")) {
			const at = Array.from(ser.children).map((k) => ORDER.indexOf(k.tagName.replace("c:", "")));
			expect(at).not.toContain(-1);
			expect(at).toEqual([...at].sort((a, b) => a - b));
		}
		expect(all(doc, "c:dLblPos").map((p) => p.getAttribute("val"))).toContain("r");
	});

	it("X26 series with X values of their own keep their rows, and an empty place breaks the line as on the canvas", async () => {
		const { doc, cells } = await files(plot([line([[1, 10], [2, null], [3, 30]]), line([[7, 70], [9, 90]], { smooth: true })]));
		expect(all(doc, "c:ser").map((s) => [kid(s, "c:xVal", "c:numRef", "c:f")?.textContent, kid(s, "c:yVal", "c:numRef", "c:f")?.textContent])).toEqual([["Sheet1!$A$2:$A$4", "Sheet1!$B$2:$B$4"], ["Sheet1!$A$5:$A$6", "Sheet1!$C$5:$C$6"]]);
		expect([cells.A5, cells.C5, cells.B3]).toEqual(["7", "70", undefined]);
		expect(all(doc, "c:dispBlanksAs").map((d) => d.getAttribute("val"))).toEqual(["gap"]);
	});
});

describe("X26 the axes", () => {
	const axes = async (op: Rec): Promise<Element[]> => all((await files(op)).doc, "c:valAx");

	it("X26 with values below 0 the labels stay at the edge, as on the canvas", async () => {
		const [x, y] = await axes(plot([{ type: "scatter", data: [[-2, -5], [3, 4]] }]));
		expect([x, y].map((a) => [val(a, "c:tickLblPos"), val(a, "c:crosses")])).toEqual([["low", "autoZero"], ["low", "autoZero"]]);
	});

	it("X26 the ranges and the steps are those of the option", async () => {
		const [x, y] = await axes(plot([line(PTS)], { min: 0, max: 6, interval: 2 }, { min: -1, max: 5, interval: 1 }));
		expect([x, y].map((a) => [val(a, "c:scaling", "c:min"), val(a, "c:scaling", "c:max"), val(a, "c:majorUnit")])).toEqual([["0", "6", "2"], ["-1", "5", "1"]]);
	});
});
