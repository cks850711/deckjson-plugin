// @vitest-environment happy-dom
/* X27: a bubble chart as a native chart: the kind of chart PowerPoint makes itself, with the circles of the canvas at their
 * places, in their sizes and colors, and a sheet in which the sizes can be changed. Read back from the exported file. */
import { readFileSync } from "node:fs";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { exportLabelsFor } from "../../src/core/export/labels";
import { nativeMap } from "../../src/core/export/native-chart";
import { nativeChartOk } from "../../src/core/model/chart";
import { fitBubbleRoom } from "../../src/core/export/chart-bubble-room";
import { askRoom, setLargest } from "../../src/core/model/chart-bubble";
import { chart, deckOf, exportZip, page, type Rec } from "./export-zip-helpers";

const [W, H] = [410, 290];
const parse = (xml: string): Document => new DOMParser().parseFromString(xml, "application/xml");
async function files(option: Rec, extra: Rec = {}): Promise<{ doc: Document; cells: Record<string, string>; table: string }> {
	const { zip, problems } = await exportZip(deckOf([page("p1", [chart("c", option, { native: true, ...extra })])]));
	expect(problems).toEqual([]);
	const book = await JSZip.loadAsync((await zip.file(/^ppt\/embeddings\/.+\.xlsx$/)[0]?.async("uint8array")) ?? new Uint8Array());
	const sheet = (await book.file("xl/worksheets/sheet1.xml")?.async("string")) ?? "";
	return {
		doc: parse((await zip.file(/^ppt\/charts\/chart\d+\.xml$/)[0]?.async("string")) ?? ""),
		cells: Object.fromEntries([...sheet.matchAll(/<c r="([A-Z]+\d+)"><v>([^<]*)<\/v><\/c>/g)].map((m) => [m[1] ?? "", m[2] ?? ""])),
		table: (await book.file("xl/tables/table1.xml")?.async("string")) ?? "",
	};
}
const kid = (el: Element | undefined, ...path: string[]): Element | undefined =>
	path.reduce<Element | undefined>((at, tag) => Array.from(at?.children ?? []).find((k) => k.tagName === tag), el);
const kids = (el: Element | undefined, tag: string): Element[] => Array.from(el?.children ?? []).filter((k) => k.tagName === tag);
const val = (el: Element | undefined, ...path: string[]): string | null => kid(el, ...path)?.getAttribute("val") ?? null;
const all = (doc: Document, tag: string): Element[] => Array.from(doc.getElementsByTagName(tag));
const dropped = (option: Rec): string[] => {
	const m = nativeMap(option, exportLabelsFor("en"), { w: W, h: H });
	return m.ok ? m.drop : [m.reason];
};

const num = { type: "value" };
/** A chart with a largest circle of `px`, without the room the window gives its axes. */
function bubbles(lists: unknown[][], px = 40, more: Rec = {}): Rec {
	const series = lists.map((data, i): Rec => ({ type: "scatter", name: `S${String(i + 1)}`, data: (JSON.parse(JSON.stringify(data)) as unknown[]) }));
	setLargest(series, px);
	return { xAxis: { ...num }, yAxis: { ...num }, series, ...more };
}
/** A chart as the window makes it. */
function roomy(...args: Parameters<typeof bubbles>): Rec {
	const op = bubbles(...args);
	askRoom(op);
	fitBubbleRoom(op, { w: W, h: H });
	return op;
}
const first = (op: Rec): Rec => (op.series as Rec[])[0] as Rec;
const THREE = [[1, 10, 100], [2, 20, 25], [3, 30, 4]];

/** What a cell range and its copy in the chart hold. */
function range(ser: Element | undefined, tag: string): { ref: string; points: Record<string, number> } {
	const ref = kid(ser, tag, "c:numRef");
	const points = Array.from(kid(ref, "c:numCache")?.getElementsByTagName("c:pt") ?? []);
	return { ref: (kid(ref, "c:f")?.textContent ?? "").replace(/^.*!/, ""), points: Object.fromEntries(points.map((p) => [p.getAttribute("idx") ?? "", Number(p.textContent)])) };
}
interface Drawn {
	x: number;
	y: number;
	/** In px; null for none. */
	d: number | null;
}
/** What PowerPoint draws: the largest bubble as measured there (x27-bubble-size.test.ts; axis labels of 9 pt), the areas
 *  of the others in proportion, and a size that is not above 0 is not drawn. The places come from the ends of the axes. */
function inPowerPoint(doc: Document, w = W, h = H): Drawn[][] {
	const box = kid(all(doc, "c:plotArea")[0], "c:layout", "c:manualLayout");
	expect(val(box, "c:layoutTarget")).toBe("inner");
	const [l, t, pw, ph] = ["c:x", "c:y", "c:w", "c:h"].map((k) => Number(val(box, k)));
	const plot = { x: (l ?? 0) * w, y: (t ?? 0) * h, w: (pw ?? 0) * w, h: (ph ?? 0) * h };
	const scale = Number(val(all(doc, "c:bubbleChart")[0], "c:bubbleScale")) / 100;
	const largest = ((Math.min(w, h) * 0.75 - 10.4) * 3 * scale) / (10 + 3 * scale) / 0.75;
	const [xa, ya] = all(doc, "c:valAx").map((a) => [Number(val(a, "c:scaling", "c:min")), Number(val(a, "c:scaling", "c:max"))] as const);
	const ss = all(doc, "c:ser").map((s) => ({ x: range(s, "c:xVal").points, y: range(s, "c:yVal").points, size: range(s, "c:bubbleSize").points }));
	const top = Math.max(...ss.flatMap((s) => Object.values(s.size)));
	const at = (v: number | undefined, [lo, hi]: readonly [number, number] = [0, 1]): number => ((v ?? NaN) - lo) / (hi - lo);
	return ss.map((s) => Object.keys(s.y).map((i) => ({
		x: plot.x + at(s.x[i], xa) * plot.w,
		y: plot.y + (1 - at(s.y[i], ya)) * plot.h,
		d: (s.size[i] ?? 1) > 0 ? largest * Math.sqrt((s.size[i] ?? 1) / top) : null,
	})));
}
const onCanvas = (op: Rec): (number | null)[][] => (op.series as Rec[]).map((s) => (s.data as Rec[]).map((d) => (d.symbol === "none" ? null : (d.symbolSize as number))));
function sameSizes(doc: Document, op: Rec, w = W, h = H): void {
	const [there, here] = [inPowerPoint(doc, w, h).map((s) => s.map((p) => p.d)), onCanvas(op)];
	expect(there.map((s) => s.map((d) => d === null))).toEqual(here.map((s) => s.map((d) => d === null)));
	here.forEach((s, i) => s.forEach((d, j) => expect(Math.abs((there[i]?.[j] ?? 0) - (d ?? 0))).toBeLessThan(1)));
}

describe("X27 the same kind of chart as PowerPoint's own", () => {
	const answer = parse(readFileSync("tests/core/bubble-powerpoint.xml", "utf8"));
	const mine = bubbles([[[0.7, 2.7, 1], [1.8, 3.2, 1], [2.6, 0.8, 1]]]);
	first(mine).name = "Y 值";

	it("X27 the kind of chart and everything it says about bubbles", async () => {
		const { doc } = await files(mine);
		const chartOf = (d: Document): unknown => {
			const [c] = all(d, "c:bubbleChart");
			return [val(c, "c:varyColors"), val(c, "c:showNegBubbles"), val(c, "c:sizeRepresents") ?? "area", kids(c, "c:ser").length, all(d, "c:bubble3D").map((b) => b.getAttribute("val"))];
		};
		expect(chartOf(doc)).toEqual(chartOf(answer));
		expect(Number(val(all(doc, "c:bubbleChart")[0], "c:bubbleScale"))).toBeGreaterThan(0);
	});

	it("X27 the series: names, ranges, numbers, a plain fill without an outline", async () => {
		const { doc } = await files(mine);
		const seriesOf = (d: Document): unknown[] => all(d, "c:ser").map((s) => ({
			order: [val(s, "c:idx"), val(s, "c:order")],
			name: [kid(s, "c:tx", "c:strRef", "c:f")?.textContent?.replace(/^.*!/, ""), kid(s, "c:tx", "c:strRef", "c:strCache")?.getElementsByTagName("c:v")[0]?.textContent],
			x: range(s, "c:xVal"),
			y: range(s, "c:yVal"),
			filled: !!kid(s, "c:spPr", "a:solidFill"),
			outline: !kid(s, "c:spPr", "a:ln", "a:noFill"),
			negative: val(s, "c:invertIfNegative"),
			sizes: Array.from(kid(s, "c:bubbleSize")?.getElementsByTagName("c:v") ?? []).map((v) => v.textContent),
		}));
		expect(seriesOf(doc)).toEqual(seriesOf(answer));
	});

	it("X27 the axes: two of numbers that cross each other in the middle of nothing, with lines", async () => {
		const { doc } = await files(mine);
		const axesOf = (d: Document): unknown[] => {
			const ids = kids(all(d, "c:bubbleChart")[0], "c:axId").map((a) => a.getAttribute("val"));
			return kids(all(d, "c:plotArea")[0], "c:valAx").map((a) => [ids.indexOf(val(a, "c:axId")), ids.indexOf(val(a, "c:crossAx")), val(a, "c:axPos"), val(a, "c:scaling", "c:orientation"), val(a, "c:crosses"), val(a, "c:crossBetween"), val(a, "c:delete"), !!kid(a, "c:majorGridlines")]);
		};
		expect(axesOf(answer)).toHaveLength(2);
		expect(axesOf(doc)).toEqual(axesOf(answer));
		expect(all(doc, "c:catAx")).toEqual([]);
	});

	it("X27 chart, series and points hold only what the format allows, in its order", async () => {
		const label = { show: true };
		const op = bubbles([[[1, 2, 3], { value: [2, 3, 4], itemStyle: { color: "#FF0000" }, label: { show: false } }], [[5, 6, 7]]], 40, { legend: { bottom: 5 } });
		for (const s of op.series as Rec[]) s.label = label;
		const { doc } = await files(op);
		const inOrder = (el: Element | undefined, order: string[]): void => {
			const at = Array.from(el?.children ?? []).map((k) => order.indexOf(k.tagName.replace("c:", "")));
			expect(at).not.toContain(-1);
			expect(at).toEqual([...at].sort((a, b) => a - b));
		};
		inOrder(all(doc, "c:bubbleChart")[0], ["varyColors", "ser", "dLbls", "bubble3D", "bubbleScale", "showNegBubbles", "sizeRepresents", "axId"]);
		for (const s of all(doc, "c:ser")) inOrder(s, ["idx", "order", "tx", "spPr", "invertIfNegative", "dPt", "dLbls", "trendline", "errBars", "xVal", "yVal", "bubbleSize", "bubble3D"]);
		expect(all(doc, "c:dPt")).toHaveLength(1);
		for (const p of all(doc, "c:dPt")) inOrder(p, ["idx", "invertIfNegative", "marker", "bubble3D", "explosion", "spPr"]);
	});
});

describe("X27 the circles are those of the canvas", () => {
	it.each<[string, Rec]>([
		["one series", bubbles([THREE])],
		["three series share one scale", bubbles([THREE, [[1, 5, 400]], [[2, 9, 60], [3, 1, 9]]], 66)],
		["half as large", bubbles([THREE], 20)],
		["with a legend, a title and names", bubbles([THREE], 40, { title: { text: "T", left: "center" }, legend: { bottom: 5 }, xAxis: { ...num, name: "Time" }, yAxis: { ...num, name: "Reading" } })],
		["a plot area with borders of its own", bubbles([THREE], 50, { grid: { left: 90, right: 20, top: "20%", bottom: 40 } })],
		["empty, zero and negative sizes", bubbles([[[1, 1, 9], [2, 2, null], [3, 3, 0], [4, 4, -25], [5, 5, 4]]], 44)],
	])("X27 PowerPoint draws the diameters of the canvas: %s", async (_what, op) => {
		sameSizes((await files(op)).doc, op);
		expect(nativeChartOk(op)).toBe(true);
	});

	it("X27 the plot area and the ends of the axes are those of the canvas, so every circle is at its place", async () => {
		const grid = { left: 50, right: 30, top: 40, bottom: 50 };
		const op = bubbles([[[3, 12, 5], [17, 48, 9]]], 40, { grid });
		const { doc } = await files(op);
		const [xa, ya] = all(doc, "c:valAx").map((a) => [val(a, "c:scaling", "c:min"), val(a, "c:scaling", "c:max"), val(a, "c:majorUnit")]);
		expect([xa, ya]).toEqual([["0", "18", "3"], ["0", "50", "10"]]);
		const [w, h] = [W - 80, H - 90];
		const want = [[3, 12], [17, 48]].map(([x = 0, y = 0]) => [50 + (x / 18) * w, 40 + (1 - y / 50) * h]);
		inPowerPoint(doc)[0]?.forEach((p, i) => {
			expect(Math.abs(p.x - (want[i]?.[0] ?? 0))).toBeLessThan(0.1);
			expect(Math.abs(p.y - (want[i]?.[1] ?? 0))).toBeLessThan(0.1);
		});
	});

	it("X27 without a grid it is the one ECharts makes: a tenth at the sides, 60 px above and 70 below", async () => {
		const { doc } = await files(bubbles([THREE]));
		const box = kid(all(doc, "c:plotArea")[0], "c:layout", "c:manualLayout");
		const at = ["c:x", "c:y", "c:w", "c:h"].map((k) => Number(val(box, k)));
		[0.1, 60 / H, 0.8, 1 - 130 / H].forEach((n, i) => expect(at[i]).toBeCloseTo(n, 3));
	});

	it("X27 a legend and axis names below do not move the bubbles; a legend that needs more room does, and they still fit", async () => {
		const named = { ...num, name: "Time", nameLocation: "middle", nameGap: 30 };
		// Between the numbers of the axis (12 px, below the line and its ticks) and the keys of the legend
		const nameOf = (doc: Document): number => Number(val(kid(all(doc, "c:valAx")[0], "c:title", "c:layout", "c:manualLayout"), "c:y")) * H;
		const { doc: tight } = await files(bubbles([THREE], 40, { xAxis: named, legend: { bottom: 5 } }));
		const text = nameOf(tight) + 4.8;
		expect(text).toBeGreaterThan(H - 70 + 5 + 14);
		expect(text + 14).toBeLessThan(Number(val(kid(all(tight, "c:legend")[0], "c:layout", "c:manualLayout"), "c:y")) * H + 5);
		const heightOf = async (more: Rec): Promise<number> => {
			const op = bubbles([THREE], 40, { xAxis: named, legend: { bottom: 5 }, ...more });
			const { doc } = await files(op);
			sameSizes(doc, op);
			return Number(val(kid(all(doc, "c:plotArea")[0], "c:layout", "c:manualLayout"), "c:h"));
		};
		expect(await heightOf({})).toBeCloseTo(1 - 130 / H, 3);
		expect(await heightOf({ legend: { bottom: 60 } })).toBeLessThan(0.5);
	});

	it("X27 an axis with ends of its own keeps them", async () => {
		const { doc } = await files(bubbles([THREE], 40, { xAxis: { ...num, min: -1, max: 5, interval: 2 }, yAxis: { ...num, inverse: true } }));
		const [x, y] = all(doc, "c:valAx");
		expect([val(x, "c:scaling", "c:min"), val(x, "c:scaling", "c:max"), val(x, "c:majorUnit"), val(y, "c:scaling", "c:orientation")]).toEqual(["-1", "5", "2", "maxMin"]);
	});

	it("X27 larger than the format can say: as large as it goes, and that is on the list", async () => {
		const op = bubbles([THREE], 250);
		expect(val(all((await files(op)).doc, "c:bubbleChart")[0], "c:bubbleScale")).toBe("300");
		expect(dropped(op)).toEqual(["bubbleCut", "symbolSize"]);
		expect(dropped(roomy([THREE], 100))).toEqual([]);
	});

	it("X27 colors, how solid, and borders, of a series and of a single point", async () => {
		const op = roomy([[[1, 2, 3], { value: [2, 3, 4], itemStyle: { color: "#FF0000", opacity: 1 } }], [[5, 6, 7]]]);
		Object.assign((op.series as Rec[])[1] as Rec, { itemStyle: { color: "#112233", opacity: 0.5, borderColor: "#445566", borderWidth: 2 } });
		const { doc } = await files(op);
		const look = (el: Element | undefined): unknown[] => {
			const [fill, ln] = [kid(el, "c:spPr", "a:solidFill", "a:srgbClr"), kid(el, "c:spPr", "a:ln")];
			return [fill?.getAttribute("val"), val(fill, "a:alpha"), kid(ln, "a:noFill") ? null : [ln?.getAttribute("w"), val(ln, "a:solidFill", "a:srgbClr")]];
		};
		const ss = all(doc, "c:ser");
		expect(ss.map(look)).toEqual([["5470C6", "80000", null], ["112233", "50000", ["19050", "445566"]]]);
		expect(kids(ss[0], "c:dPt").map((p) => [val(p, "c:idx"), look(p)])).toEqual([["1", ["FF0000", null, null]]]);
		expect(dropped(op)).toEqual([]);
	});

	it("X27 labels show Y in the middle of the circle, and none where there is no circle", async () => {
		const op = roomy([[[1, 2, 3], [2, 3, -4]]]);
		first(op).label = { show: true, fontSize: 16 };
		const { doc } = await files(op);
		const labels = kid(all(doc, "c:ser")[0], "c:dLbls");
		expect([val(labels, "c:showVal"), val(labels, "c:dLblPos"), val(labels, "c:showBubbleSize")]).toEqual(["1", "ctr", "0"]);
		expect(kids(labels, "c:dLbl").map((l) => [val(l, "c:idx"), val(l, "c:delete")])).toEqual([["1", "1"]]);
		expect(dropped(op)).toEqual([]);
	});

	it("X27 the legend names the series, not the X values", async () => {
		const { doc } = await files(bubbles([THREE, THREE], 40, { legend: { bottom: 5 } }));
		expect(Number(val(kid(all(doc, "c:legend")[0], "c:layout", "c:manualLayout"), "c:w"))).toBeGreaterThan(0.1);
	});
});

describe("X27 the sheet behind the chart", () => {
	it("X27 series with the same X values share a column", async () => {
		const { doc, cells } = await files(bubbles([[[1, 10, 5], [2, 0, 6]], [[1, 7, 8], [2, 9, 0]]]));
		expect(all(doc, "c:ser").map((s) => ["c:xVal", "c:yVal", "c:bubbleSize"].map((t) => range(s, t).ref))).toEqual([["$A$2:$A$3", "$B$2:$B$3", "$C$2:$C$3"], ["$A$2:$A$3", "$D$2:$D$3", "$E$2:$E$3"]]);
		expect(cells).toEqual({ A2: "1", B2: "10", C2: "5", D2: "7", E2: "8", A3: "2", B3: "0", C3: "6", D3: "9", E3: "0" });
	});

	it("X27 series with X values of their own have rows of their own, and each shows what its cells hold", async () => {
		const { doc, cells } = await files(bubbles([[[1, 10, 5], [2, 20, 6], [3, 30, 7]], [[7, 70, 8], [9, 90, 9]]]));
		const refs = all(doc, "c:ser").map((s) => ["c:xVal", "c:yVal", "c:bubbleSize"].map((t) => range(s, t)));
		expect(refs.map((s) => s.map((r) => r.ref))).toEqual([["$A$2:$A$4", "$B$2:$B$4", "$C$2:$C$4"], ["$A$5:$A$6", "$D$5:$D$6", "$E$5:$E$6"]]);
		for (const { ref, points } of refs.flat()) {
			const [, col, from] = /^\$([A-Z]+)\$(\d+)/.exec(ref) ?? [];
			for (const [i, n] of Object.entries(points)) expect(cells[`${String(col)}${String(Number(from) + Number(i))}`]).toBe(String(n));
		}
		expect(Object.keys(cells)).toHaveLength(15);
	});

	it("X27 a negative size is in the sheet as it is; an empty one is an empty cell and drawn as nothing", async () => {
		const { doc, cells } = await files(bubbles([[[1, 1, 9], [2, 2, null], [3, 3, -25]]]));
		expect([cells.C2, cells.C3, cells.C4]).toEqual(["9", undefined, "-25"]);
		expect(range(all(doc, "c:ser")[0], "c:bubbleSize").points).toEqual({ 0: 9, 1: 0, 2: -25 });
	});

	it("X27 a name with signs of XML does not break the parts of the sheet", async () => {
		const op = bubbles([THREE]);
		first(op).name = 'A & B <"x">';
		const { table } = await files(op);
		expect(parse(table).getElementsByTagName("parsererror")).toHaveLength(0);
		expect(table).not.toContain("A & B");
	});
});

describe("X27 circles that do not follow a size", () => {
	const kindOf = (op: Rec): string => {
		const m = nativeMap(op, exportLabelsFor("en"), { w: W, h: H });
		return m.ok ? m.type : m.reason;
	};
	const dots = (data: unknown[], more: Rec = {}): Rec => ({ xAxis: { ...num }, yAxis: { ...num }, series: [{ type: "scatter", data, ...more }] });

	it.each<[string, Rec, string[]]>([
		["one size for all", dots(THREE, { symbolSize: 30 }), ["symbolSize"]],
		["a width and a height", dots(THREE, { symbolSize: [10, 30] }), ["symbolSize"]],
		["a visual map", { ...dots(THREE), visualMap: { dimension: 2, inRange: { symbolSize: [10, 70] } } }, ["visualMap"]],
		["diameters of their own", dots([{ value: [1, 1, 100], symbolSize: 10 }, { value: [2, 2, 1], symbolSize: 60 }]), ["symbolSize"]],
	])("X27 %s: a scatter chart as before, with what is lost on the list", (_what, op, lost) => {
		expect(kindOf(op)).toBe("scatter");
		expect(dropped(op)).toEqual(lost);
	});

	it("X27 bubbles in a form the format does not have are circles, and that is on the list", () => {
		const op = roomy([THREE]);
		first(op).symbol = "diamond";
		expect([kindOf(op), dropped(op)]).toEqual(["bubble", ["symbolShape"]]);
	});

	it("X27 a color the format does not have is on the list, also that of one point", () => {
		const op = roomy([[[1, 1, 1], { value: [2, 2, 2], itemStyle: { color: { type: "radial", colorStops: [] } } }]]);
		expect(dropped(op)).toEqual(["gradient"]);
	});

	it("X27 bubbles without a place stay a picture", () => {
		const op = bubbles([[[null, null, 5]]]);
		expect([nativeChartOk(op), kindOf(op)]).toEqual([false, "scatterData"]);
	});
});
