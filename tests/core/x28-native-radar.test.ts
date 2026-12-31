// @vitest-environment happy-dom
/* X28: a radar chart as a native chart: the kind of chart PowerPoint makes itself, with every item in the direction it has
 * on the canvas, the same scale, colors and fills, and a sheet that can be edited. Read back from the exported file. */
import { readFileSync } from "node:fs";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { exportLabelsFor } from "../../src/core/export/labels";
import { nativeMap } from "../../src/core/export/native-chart";
import { nativeChartOk } from "../../src/core/model/chart";
import { setChartKind } from "../../src/core/model/chart-edit";
import { chart, deckOf, exportZip, page, type Rec } from "./export-zip-helpers";

const [W, H] = [410, 290];
const parse = (xml: string): Document => new DOMParser().parseFromString(xml, "application/xml");
async function files(option: Rec): Promise<{ doc: Document; xml: string; cells: Record<string, string> }> {
	const { zip, problems } = await exportZip(deckOf([page("p1", [chart("c", option, { native: true })])]));
	expect(problems).toEqual([]);
	const book = await JSZip.loadAsync((await zip.file(/^ppt\/embeddings\/.+\.xlsx$/)[0]?.async("uint8array")) ?? new Uint8Array());
	const sheet = (await book.file("xl/worksheets/sheet1.xml")?.async("string")) ?? "";
	const words = [...((await book.file("xl/sharedStrings.xml")?.async("string")) ?? "").matchAll(/<t\b[^>]*?(?:\/>|>([^<]*)<\/t>)/g)].map((m) => m[1] ?? "");
	const xml = (await zip.file(/^ppt\/charts\/chart\d+\.xml$/)[0]?.async("string")) ?? "";
	return {
		doc: parse(xml),
		xml,
		cells: Object.fromEntries([...sheet.matchAll(/<c r="([A-Z]+\d+)"( t="s")?><v>([^<]*)<\/v><\/c>/g)].map((m) => [m[1] ?? "", m[2] ? (words[Number(m[3])] ?? "") : (m[3] ?? "")])),
	};
}
const kid = (el: Element | undefined, ...path: string[]): Element | undefined =>
	path.reduce<Element | undefined>((at, tag) => Array.from(at?.children ?? []).find((k) => k.tagName === tag), el);
const kids = (el: Element | undefined, tag: string): Element[] => Array.from(el?.children ?? []).filter((k) => k.tagName === tag);
const val = (el: Element | undefined, ...path: string[]): string | null => kid(el, ...path)?.getAttribute("val") ?? null;
const all = (doc: Document, tag: string): Element[] => Array.from(doc.getElementsByTagName(tag));
const map = (option: Rec): ReturnType<typeof nativeMap> => nativeMap(option, exportLabelsFor("en"), { w: W, h: H });
const dropped = (option: Rec): string[] => {
	const m = map(option);
	return m.ok ? m.drop : [m.reason];
};

/** A cell range and its copy in the chart. */
function range(ser: Element | undefined, tag: string, ref: string): { ref: string; points: Record<string, string> } {
	const at = kid(ser, tag, ref);
	return {
		ref: (kid(at, "c:f")?.textContent ?? "").replace(/^.*!/, ""),
		points: Object.fromEntries(Array.from(at?.getElementsByTagName("c:pt") ?? []).map((p) => [p.getAttribute("idx") ?? "", p.textContent.trim()])),
	};
}

const letters = (n: number): string[] => Array.from({ length: n }, (_v, i) => String.fromCharCode(65 + i));
/** A chart as the window makes it: rings without shading, one end for all items. */
function radar(lists: unknown[], max = 10, more: Rec = {}, indicator?: Rec[]): Rec {
	const n = Math.max(...lists.map((l) => (Array.isArray(l) ? l : ((l as Rec).value as unknown[])).length));
	return {
		radar: { indicator: indicator ?? letters(n).map((name) => ({ name, max })), splitArea: { show: false }, ...more },
		series: [{ type: "radar", symbolSize: 0, data: lists.map((l, i) => (Array.isArray(l) ? { name: `S${String(i + 1)}`, value: l as unknown[] } : l)) }],
	};
}
const one = (style: Rec, more: Rec = {}): Rec => radar([{ name: "S1", value: [1, 2, 3], ...style }], 10, more);
const spPr = (doc: Document, i = 0): Element | undefined => kid(all(doc, "c:ser")[i], "c:spPr");
const color = (el: Element | undefined): [string | null, string | null] => [val(el, "a:solidFill", "a:srgbClr"), val(el, "a:solidFill", "a:srgbClr", "a:alpha")];

describe("X28 the same kind of chart as PowerPoint's own", () => {
	const answer = parse(readFileSync("tests/core/radar-powerpoint.xml", "utf8"));
	const days = ["1/5/2002", "1/6/2002", "1/7/2002", "1/8/2002", "1/9/2002"];
	// On the canvas the items go against the clock: the second one of PowerPoint is the last one here
	const back = <T>(list: T[]): T[] => [list[0] as T, ...list.slice(1).reverse()];
	const mine = radar([{ name: "數列 1", value: back([32, 32, 28, 12, 15]) }, { name: "數列 2", value: back([12, 12, 12, 21, 28]) }], 35, { splitNumber: 7 }, back(days).map((name) => ({ name, max: 35 })));

	it("X28 the kind of chart, the series with their names, ranges and numbers, a line without points", async () => {
		const { doc } = await files(mine);
		const chartOf = (d: Document): unknown => [val(all(d, "c:radarChart")[0], "c:radarStyle"), val(all(d, "c:radarChart")[0], "c:varyColors"), val(all(d, "c:chart")[0], "c:dispBlanksAs")];
		expect(chartOf(doc)).toEqual(chartOf(answer));
		const seriesOf = (d: Document): unknown[] => all(d, "c:ser").map((s) => ({
			order: [val(s, "c:idx"), val(s, "c:order")],
			name: range(s, "c:tx", "c:strRef"),
			cat: range(s, "c:cat", "c:strRef"),
			val: range(s, "c:val", "c:numRef"),
			marker: val(s, "c:marker", "c:symbol"),
			filled: !!kid(s, "c:spPr", "a:solidFill"),
			line: !!kid(s, "c:spPr", "a:ln", "a:solidFill"),
		}));
		expect(seriesOf(answer)).toHaveLength(2);
		expect(seriesOf(doc)).toEqual(seriesOf(answer));
	});

	it("X28 the axes: names around it, numbers from the middle up, a grid of the second only", async () => {
		const { doc } = await files(mine);
		const axesOf = (d: Document): unknown[] => {
			const ids = kids(all(d, "c:radarChart")[0], "c:axId").map((a) => a.getAttribute("val"));
			return [...all(d, "c:catAx"), ...all(d, "c:valAx")].map((a) => [a.tagName, ids.indexOf(val(a, "c:axId")), ids.indexOf(val(a, "c:crossAx")), val(a, "c:axPos"), val(a, "c:scaling", "c:orientation"), val(a, "c:crosses"), val(a, "c:crossBetween"), val(a, "c:delete"), val(a, "c:majorTickMark"), !!kid(a, "c:majorGridlines")]);
		};
		expect(axesOf(answer)).toHaveLength(2);
		expect(axesOf(doc)).toEqual(axesOf(answer));
		expect(val(all(doc, "c:catAx")[0], "c:tickLblPos")).toBe("nextTo");
		// The canvas shows no numbers unless it is told to
		expect(val(all(doc, "c:valAx")[0], "c:tickLblPos")).toBe("none");
	});

	it("X28 chart and series hold only what the format allows, in its order", async () => {
		const inOrder = (el: Element | undefined, order: string[]): void => {
			const at = Array.from(el?.children ?? []).map((k) => order.indexOf(k.tagName.replace("c:", "")));
			expect(at).not.toContain(-1);
			expect(at).toEqual([...at].sort((a, b) => a - b));
		};
		for (const more of [{}, { areaStyle: {} }]) {
			const op = radar([{ name: "S1", value: [1, null, 3], label: { show: true }, symbolSize: 8, ...more }, [4, 5, 6]]);
			const { doc } = await files(op);
			inOrder(all(doc, "c:radarChart")[0], ["radarStyle", "varyColors", "ser", "dLbls", "axId"]);
			for (const s of all(doc, "c:ser")) inOrder(s, ["idx", "order", "tx", "spPr", "marker", "dPt", "dLbls", "cat", "val"]);
			for (const s of all(doc, "c:ser")) for (const l of kids(s, "c:dLbls")) expect(l.getElementsByTagName("c:dLblPos").length + l.getElementsByTagName("c:showLeaderLines").length).toBe(0);
			for (const s of all(doc, "c:spPr")) inOrder(s, ["a:noFill", "a:solidFill", "a:ln", "a:effectLst"]);
		}
	});
});

/** Where a point is, seen from the middle: x to the right, y up, in shares of the ring. */
type Spot = readonly [number, number];
const spot = (degrees: number, far: number): Spot => [far * Math.cos((degrees * Math.PI) / 180), far * Math.sin((degrees * Math.PI) / 180)];
/** The canvas goes against the clock from the start angle on. */
const onCanvas = (names: string[], values: number[], max: number, start: number): Map<string, Spot> => new Map(names.map((n, i) => [n, spot(start + (360 / names.length) * i, (values[i] ?? 0) / max)]));
/** PowerPoint goes with the clock from the top on. */
function inPowerPoint(doc: Document, i = 0): Map<string, Spot> {
	const ser = all(doc, "c:ser")[i];
	const [names, values] = [range(ser, "c:cat", "c:strRef").points, range(ser, "c:val", "c:numRef").points];
	const [min, max] = [Number(val(all(doc, "c:valAx")[0], "c:scaling", "c:min")), Number(val(all(doc, "c:valAx")[0], "c:scaling", "c:max"))];
	const n = Object.keys(names).length;
	return new Map(Object.keys(names).map((k) => [names[k] ?? "", spot(90 - (360 / n) * Number(k), (Number(values[k]) - min) / (max - min))]));
}

describe("X28 every item in the direction it has on the canvas", () => {
	it.each([[3, 90], [4, 90], [5, 90], [6, 90], [6, 150], [6, -90], [4, 0], [4, 450], [8, 45], [12, 120], [5, 162]])("X28 %i items from an angle of %i", async (n, start) => {
		const values = Array.from({ length: n }, (_v, i) => i + 1);
		const { doc } = await files(radar([values, [...values].reverse()], 12, { startAngle: start }));
		[values, [...values].reverse()].forEach((list, i) => {
			const [there, here] = [inPowerPoint(doc, i), onCanvas(letters(n), list, 12, start)];
			expect([...there.keys()].sort()).toEqual(letters(n));
			for (const [name, [x, y]] of here) {
				expect(there.get(name)?.[0]).toBeCloseTo(x, 9);
				expect(there.get(name)?.[1]).toBeCloseTo(y, 9);
			}
		});
	});

	it("X28 without an item straight up it stays a picture", () => {
		for (const [n, start] of [[6, 0], [5, 0], [4, 45]] as const) {
			const op = radar([Array.from({ length: n }, () => 1)], 10, { startAngle: start });
			expect([nativeChartOk(op), dropped(op)]).toEqual([false, ["radarAngle"]]);
		}
	});

	it("X28 the sheet has the items in that order, a column for each shape, and an empty cell for no value", async () => {
		const { cells, doc } = await files(radar([[1, 2, null, 4], [5, 6, 7, 8]]));
		expect(["A2", "A3", "A4", "A5"].map((c) => cells[c])).toEqual(["A", "D", "C", "B"]);
		expect(["B1", "B2", "B3", "B4", "B5"].map((c) => cells[c] || undefined)).toEqual(["S1", "1", "4", undefined, "2"]);
		expect(["C1", "C2", "C3", "C4", "C5"].map((c) => cells[c])).toEqual(["S2", "5", "8", "7", "6"]);
		// The canvas draws a missing value in the middle
		expect(val(all(doc, "c:chart")[0], "c:dispBlanksAs")).toBe("zero");
		expect(Object.keys(range(all(doc, "c:ser")[0], "c:val", "c:numRef").points)).toEqual(["0", "1", "3"]);
	});

	it("X28 names as the canvas writes them, also those of older options", async () => {
		const op = radar([[1, 2, 3]], 10, { axisName: { formatter: "<{value}>" } }, ["x & y", "b", "c"].map((text) => ({ text, max: 10 })));
		const { doc } = await files(op);
		expect(Object.values(range(all(doc, "c:ser")[0], "c:cat", "c:strRef").points)).toEqual(["<x & y>", "<c>", "<b>"]);
	});
});

describe("X28 the scale", () => {
	const scaleOf = (doc: Document): unknown[] => {
		const [ax] = all(doc, "c:valAx");
		return [val(ax, "c:scaling", "c:min"), val(ax, "c:scaling", "c:max"), val(ax, "c:majorUnit")].map(Number);
	};
	it.each<[string, number, Rec, number[]]>([
		["five rings", 10, {}, [0, 10, 2]],
		["as many rings as the option says", 9, { splitNumber: 3 }, [0, 9, 3]],
		["an end that is not round", 7, {}, [0, 7, 1.4]],
	])("X28 %s", async (_what, max, more, want) => {
		const op = radar([[1, 2, 3]], max, more);
		expect(scaleOf((await files(op)).doc)).toEqual(want);
		expect(dropped(op)).toEqual([]);
	});

	it("X28 a scale below 0", async () => {
		const op = radar([[-5, 2, 3]], 10, {}, letters(3).map((name) => ({ name, min: -10, max: 15 })));
		expect(scaleOf((await files(op)).doc)).toEqual([-10, 15, 5]);
		expect(dropped(op)).toEqual([]);
		// Rings divide the scale evenly, also when 0 is not on one
		const uneven = radar([[-5, 2, 3]], 10, {}, letters(3).map((name) => ({ name, min: -7, max: 10 })));
		expect([scaleOf((await files(uneven)).doc), dropped(uneven)]).toEqual([[-7, 10, 3.4], []]);
	});

	it.each<[string, Rec[]]>([
		["different ends", [{ name: "A", max: 10 }, { name: "B", max: 10 }, { name: "C", max: 20 }]],
		["different starts", [{ name: "A", max: 10 }, { name: "B", max: 10, min: 1 }, { name: "C", max: 10 }]],
		["an end that is not set", [{ name: "A" }, { name: "B" }, { name: "C" }]],
	])("X28 with %s it is exported as a picture", async (_what, indicator) => {
		const op = radar([[1, 2, 3]], 10, {}, indicator);
		expect([nativeChartOk(op), dropped(op)]).toEqual([false, ["radarScale"]]);
		const { zip } = await exportZip(deckOf([page("p1", [chart("c", op, { native: true })])]));
		expect([zip.file(/^ppt\/charts\/chart/).length, zip.file(/^ppt\/media\//).length]).toEqual([0, 1]);
	});

	it("X28 other radars that are pictures", () => {
		const two = radar([[1, 2, 3]]);
		two.series = [...(two.series as Rec[]), { type: "radar", data: [[1, 2, 3]] }];
		expect([nativeChartOk(two), dropped(two)]).toEqual([false, ["radarOther"]]);
		const empty = radar([[null, "-", ""]]);
		expect([nativeChartOk(empty), dropped(empty)]).toEqual([false, ["emptyData"]]);
		expect(nativeChartOk({ series: [{ type: "radar", data: [[1, 2]] }] })).toBe(false);
	});
});

describe("X28 colors, lines, points and fills", () => {
	it("X28 the colors of the canvas, for shapes with and without one of their own", async () => {
		const op = radar([[1, 2, 3], { name: "S2", value: [2, 2, 2], itemStyle: { color: "#112233" } }, { name: "S3", value: [3, 3, 3], lineStyle: { color: "#445566", width: 4, type: "dashed" } }]);
		const { doc } = await files(op);
		expect([0, 1, 2].map((i) => color(kid(spPr(doc, i), "a:ln"))[0])).toEqual(["5470C6", "112233", "445566"]);
		expect([0, 1, 2].map((i) => Number(kid(spPr(doc, i), "a:ln")?.getAttribute("w")))).toEqual([2, 2, 4].map((px) => px * 9525));
		expect(val(spPr(doc, 2), "a:ln", "a:prstDash")).toBe("dash");
		expect(dropped(op)).toEqual([]);
	});

	it("X28 points where the canvas has them", async () => {
		const op = radar([{ name: "S1", value: [1, 2, 3], symbol: "diamond", symbolSize: 12 }, [3, 2, 1]]);
		const { doc } = await files(op);
		expect(val(all(doc, "c:radarChart")[0], "c:radarStyle")).toBe("marker");
		expect(all(doc, "c:ser").map((s) => [val(s, "c:marker", "c:symbol"), val(s, "c:marker", "c:size")])).toEqual([["diamond", "9"], ["none", null]]);
		expect(dropped(op)).toEqual([]);
	});

	it("X28 a filled shape lets as much through as on the canvas; one without a fill beside it has none", async () => {
		const op = radar([{ name: "S1", value: [1, 2, 3], areaStyle: { opacity: 0.25 } }, [3, 2, 1], { name: "S3", value: [3, 3, 3], areaStyle: { color: "#ABCDEF" } }, { name: "S4", value: [1, 1, 1], areaStyle: { opacity: 1 } }]);
		const { doc } = await files(op);
		expect(val(all(doc, "c:radarChart")[0], "c:radarStyle")).toBe("filled");
		expect([0, 1, 2, 3].map((i) => color(spPr(doc, i)))).toEqual([["5470C6", "25000"], [null, null], ["ABCDEF", "70000"], ["EE6666", null]]);
		expect(kid(spPr(doc, 1), "a:noFill")).toBeDefined();
		expect([0, 1, 2, 3].map((i) => color(kid(spPr(doc, i), "a:ln"))[0])).toEqual(["5470C6", "91CC75", "FAC858", "EE6666"]);
		expect(dropped(op)).toEqual([]);
	});

	it("X28 a fill for all shapes at once, and a line that is not drawn", async () => {
		const op = radar([[1, 2, 3], [3, 2, 1]]);
		Object.assign((op.series as Rec[])[0] as Rec, { areaStyle: { opacity: 0.5 }, lineStyle: { width: 0 } });
		const { doc } = await files(op);
		expect([0, 1].map((i) => [color(spPr(doc, i))[1], !!kid(spPr(doc, i), "a:ln", "a:noFill")])).toEqual([["50000", true], ["50000", true]]);
	});

	it("X28 labels are the numbers, only of the shapes that show them, and none for a missing value", async () => {
		const op = radar([{ name: "S1", value: [1, 2, null], label: { show: true, fontSize: 20, color: "#FF0000" } }, [3, 2, 1]]);
		const { doc } = await files(op);
		const groups = all(doc, "c:ser").map((s) => kid(s, "c:dLbls"));
		expect(groups.map((g) => val(g, "c:showVal"))).toEqual(["1", "0"]);
		expect(groups[0]?.getElementsByTagName("a:defRPr")[0]?.getAttribute("sz")).toBe("1500");
		expect(kids(groups[0], "c:dLbl").map((l) => [val(l, "c:idx"), val(l, "c:delete")])).toEqual([["1", "1"]]);
	});

	it("X28 a shape without a symbol has no labels, as on the canvas", async () => {
		const { doc } = await files(one({ symbol: "none", label: { show: true } }));
		expect(all(doc, "c:showVal").map((v) => v.getAttribute("val"))).not.toContain("1");
	});

	it("X28 rings, spokes and names look as on the canvas", async () => {
		const op = one({}, { splitLine: { lineStyle: { color: "#00FF00", width: 2, type: "dotted" } }, axisLine: { lineStyle: { color: "#0000FF" } }, axisName: { color: "#FF0000", fontSize: 16 }, axisLabel: { show: true } });
		const { doc } = await files(op);
		const [[cat], [v]] = [all(doc, "c:catAx"), all(doc, "c:valAx")];
		const ring = kid(v, "c:majorGridlines", "c:spPr", "a:ln");
		expect([color(ring)[0], val(ring, "a:prstDash"), Number(ring?.getAttribute("w"))]).toEqual(["00FF00", "dot", 19050]);
		expect(color(kid(v, "c:spPr", "a:ln"))[0]).toBe("0000FF");
		const name = cat?.getElementsByTagName("a:defRPr")[0];
		expect([color(name)[0], name?.getAttribute("sz")]).toEqual(["FF0000", "1200"]);
		expect(val(v, "c:tickLblPos")).toBe("nextTo");
		expect(color(v?.getElementsByTagName("a:defRPr")[0])[0]).toBe("0000FF");
		// The canvas has the numbers on every spoke
		expect(dropped(op)).toEqual(["radarNumbers"]);
	});

	it("X28 names, spokes and rings that are hidden", async () => {
		const { doc } = await files(one({}, { axisName: { show: false }, axisLine: { show: false }, splitLine: { show: false } }));
		const [[cat], [v]] = [all(doc, "c:catAx"), all(doc, "c:valAx")];
		expect([val(cat, "c:tickLblPos"), !!kid(v, "c:majorGridlines"), !!kid(v, "c:spPr", "a:ln", "a:noFill")]).toEqual(["none", false, true]);
	});
});

describe("X28 what PowerPoint does not keep is on the list", () => {
	it.each<[string, Rec, string[]]>([
		["shaded rings", one({}, { splitArea: { show: true } }), ["radarArea"]],
		["a round shape", one({}, { shape: "circle" }), ["radarCircle"]],
		["a hole in the middle", one({}, { radius: ["20%", "60%"] }), ["radarHole"]],
		["points of a filled chart", one({ areaStyle: {}, symbolSize: 8 }), ["radarPoints"]],
		["a color of a name", radar([[1, 2, 3]], 10, {}, letters(3).map((name) => ({ name, max: 10, color: "#FF0000" }))), ["radarNames"]],
		["a number beyond the end", radar([[1, 2, 30]]), ["radarRange"]],
		["a gradient", one({ areaStyle: { color: { type: "linear", colorStops: [] } } }), ["gradient"]],
		["a shadow", one({ lineStyle: { shadowBlur: 5 } }), ["shadow"]],
		["a text of its own on the labels", one({ label: { show: true, formatter: "{c} %" } }), ["labelFormatter"]],
		["labels below the points", one({ label: { show: true, position: "bottom" } }), ["labelPosition"]],
	])("X28 %s", (_what, op, want) => {
		expect(nativeChartOk(op)).toBe(true);
		expect(dropped(op)).toEqual(want);
	});

	it("X28 the usual settings of the canvas are on it too: shaded rings", () => {
		const op: Rec = { radar: { indicator: letters(3).map((name) => ({ name, max: 10 })) }, series: [{ type: "radar", data: [{ value: [1, 2, 3] }] }] };
		expect(dropped(op)).toEqual(["radarArea"]);
	});

	it("X28 nothing is lost of a chart the window makes", () => {
		const op: Rec = { xAxis: { type: "category", data: ["a", "b", "c", "d", "e"] }, yAxis: { type: "value" }, series: [{ type: "bar", name: "S", data: [32, 32, 28, 12, 15] }] };
		setChartKind(op, "radar", (n) => `Item ${String(n)}`);
		expect([nativeChartOk(op), dropped(op)]).toEqual([true, []]);
	});
});

describe("X28 the place", () => {
	const boxes = async (op: Rec): Promise<{ plot: number[]; legend: number[] }> => {
		const { doc } = await files(op);
		const at = (el: Element | undefined): number[] => ["c:x", "c:y", "c:w", "c:h"].map((k, i) => Number(val(kid(el, "c:layout", "c:manualLayout"), k)) * (i % 2 ? H : W));
		expect(val(all(doc, "c:plotArea")[0], "c:layout", "c:manualLayout", "c:layoutTarget")).toBe("inner");
		return { plot: at(all(doc, "c:plotArea")[0]), legend: at(all(doc, "c:legend")[0]) };
	};
	const near = (got: number[], want: number[]): void => got.forEach((v, i) => expect(Math.abs(v - (want[i] ?? NaN))).toBeLessThan(0.5));

	it("X28 the ring is as large as on the canvas and in the same place", async () => {
		// 60 % of half the shorter side
		near((await boxes(radar([[1, 2, 3, 4]], 10, { radius: "60%" }))).plot, [W / 2 - 87, H / 2 - 87, 174, 174]);
		near((await boxes(radar([[1, 2, 3, 4]], 10, { radius: 50, center: ["25%", 200] }))).plot, [W * 0.25 - 50, 150, 100, 100]);
	});

	it.each([["top", { top: 0 }], ["bottom", { bottom: 0 }], ["left", { left: 0, orient: "vertical" }], ["right", { right: 0, orient: "vertical" }]])("X28 it makes room for a legend at the %s", async (_side, legend) => {
		const { plot, legend: key } = await boxes({ ...radar([[1, 2, 3, 4], [4, 3, 2, 1]], 10, { radius: "90%" }), legend });
		const [x = 0, y = 0, w = 0, h = 0] = plot;
		const [lx = 0, ly = 0, lw = 0, lh = 0] = key;
		expect(Math.abs(w - h)).toBeLessThan(0.5);
		expect(w).toBeGreaterThan(H * 0.5);
		expect(x + w <= lx || lx + lw <= x || y + h <= ly || ly + lh <= y).toBe(true);
	});
});
