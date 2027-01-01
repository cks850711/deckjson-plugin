// @vitest-environment happy-dom
/* X26: the points of a native scatter chart without lines have the shape, the size and the colour of the canvas. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { exportLabelsFor } from "../../src/core/export/labels";
import { nativeMap } from "../../src/core/export/native-chart";
import { chart, deckOf, exportZip, page, type Rec } from "./export-zip-helpers";

const parse = (xml: string): Element[] => Array.from(new DOMParser().parseFromString(xml, "application/xml").getElementsByTagName("c:ser"));
async function seriesOf(option: Rec): Promise<Element[]> {
	const { zip, problems } = await exportZip(deckOf([page("p1", [chart("c", option, { native: true })])]));
	expect(problems).toEqual([]);
	return parse((await zip.file(/^ppt\/charts\/chart\d+\.xml$/)[0]?.async("string")) ?? "");
}
const kid = (el: Element | undefined, ...path: string[]): Element | undefined =>
	path.reduce<Element | undefined>((at, tag) => Array.from(at?.children ?? []).find((k) => k.tagName === tag), el);
const val = (el: Element | undefined, ...path: string[]): string | null => kid(el, ...path)?.getAttribute("val") ?? null;
const dropped = (option: Rec): string[] => {
	const m = nativeMap(option, exportLabelsFor("en"));
	return m.ok ? m.drop : [m.reason];
};

const plot = (data: unknown[], more: Rec = {}): Rec => ({ xAxis: { type: "value" }, yAxis: { type: "value" }, series: [{ type: "scatter", data, ...more }] });
const PTS = [[1, 2], [3, 4]];
/** Shape, size, fill, how solid, and the width and colour of the outline. */
function marker(m: Element | undefined): unknown[] {
	const [fill, edge] = [kid(m, "c:spPr", "a:solidFill", "a:srgbClr"), kid(m, "c:spPr", "a:ln")];
	return [val(m, "c:symbol"), val(m, "c:size"), fill?.getAttribute("val"), val(fill, "a:alpha"), kid(edge, "a:noFill") ? null : [edge?.getAttribute("w"), val(edge, "a:solidFill", "a:srgbClr")]];
}

describe("X26 points without a line", () => {
	it("X26 without a word they are the circles of the canvas: 10 px, a little transparent", async () => {
		const [ser] = await seriesOf(plot(PTS));
		expect(marker(kid(ser, "c:marker"))).toEqual(["circle", "8", "5470C6", "80000", null]);
		expect(kid(ser, "c:spPr", "a:ln", "a:noFill")).toBeDefined();
		expect(val(ser, "c:smooth")).toBe("0");
	});

	it("X26 at the size of PowerPoint's points the shape and the size are PowerPoint's", async () => {
		const looks = (ss: Element[]): unknown[] => ss.map((s) => [val(s, "c:marker", "c:symbol"), val(s, "c:marker", "c:size")]);
		const answer = looks(parse(readFileSync("tests/core/scatter-powerpoint.xml", "utf8")));
		expect(looks(await seriesOf(plot(PTS, { symbolSize: 7 })))).toEqual([answer[0]]);
		expect(answer[0]).toEqual(["circle", "5"]);
	});

	it.each([
		["circle", "circle", false], ["rect", "square", false], ["triangle", "triangle", false], ["diamond", "diamond", false],
		["emptyCircle", "circle", true], ["emptyRect", "square", true], ["emptyTriangle", "triangle", true], ["emptyDiamond", "diamond", true],
	])("X26 %s is a %s", async (symbol, shape, hollow) => {
		const op = plot(PTS, { symbol, symbolSize: 20, itemStyle: { color: "#C0392B", opacity: 1 } });
		const [ser] = await seriesOf(op);
		expect(marker(kid(ser, "c:marker"))).toEqual([shape, "15", hollow ? "FFFFFF" : "C0392B", null, hollow ? ["19050", "C0392B"] : null]);
		expect(dropped(op)).toEqual([]);
	});

	it("X26 a point with a look of its own has it, without a line through it", async () => {
		const op = plot([[1, 2], { value: [3, 4], symbol: "triangle", symbolSize: 24, itemStyle: { color: "#FF0000", borderColor: "#000000", borderWidth: 2 } }]);
		const points = Array.from((await seriesOf(op))[0]?.children ?? []).filter((k) => k.tagName === "c:dPt");
		expect(points.map((p) => [val(p, "c:idx"), marker(kid(p, "c:marker")), !!kid(p, "c:spPr", "a:ln", "a:noFill")])).toEqual([["1", ["triangle", "18", "FF0000", "80000", ["19050", "000000"]], true]]);
		expect(dropped(op)).toEqual([]);
	});

	it("X26 a shape or a size the format does not have is on the list", () => {
		expect(dropped(plot(PTS, { symbol: "pin", symbolSize: 20 }))).toEqual(["symbolShape"]);
		expect(dropped(plot(PTS, { symbol: "path://M0 0L10 0L5 10Z" }))).toEqual(["symbolShape"]);
		expect(dropped(plot(PTS, { symbolSize: 120 }))).toEqual(["symbolSize"]);
	});
});
