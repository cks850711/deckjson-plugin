// @vitest-environment happy-dom
/* X17: a scatter chart as a native chart: points without lines between them, x values of their own for each series,
 * and axes with the range, step and look of the option. Read back from the exported file. */
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { exportLabelsFor } from "../../src/core/export/labels";
import { nativeMap } from "../../src/core/export/native-chart";
import { nativeChartOk } from "../../src/core/model/chart";
import { chart, deckOf, exportZip, page, type Rec } from "./export-zip-helpers";

async function exported(option: Rec): Promise<{ doc: Document; cells: Record<string, string> }> {
	const { zip, problems } = await exportZip(deckOf([page("p1", [chart("c", option, { native: true })])]));
	expect(problems).toEqual([]);
	const xml = (await zip.file(/^ppt\/charts\/chart\d+\.xml$/)[0]?.async("string")) ?? "";
	const book = await JSZip.loadAsync((await zip.file(/^ppt\/embeddings\/.+\.xlsx$/)[0]?.async("uint8array")) ?? new Uint8Array());
	const sheet = (await book.file("xl/worksheets/sheet1.xml")?.async("string")) ?? "";
	return {
		doc: new DOMParser().parseFromString(xml, "application/xml"),
		cells: Object.fromEntries([...sheet.matchAll(/<c r="([A-Z]+\d+)"><v>([^<]*)<\/v><\/c>/g)].map((m) => [m[1] ?? "", m[2] ?? ""])),
	};
}
const kid = (el: Element | undefined, ...path: string[]): Element | undefined =>
	path.reduce<Element | undefined>((at, tag) => Array.from(at?.children ?? []).find((k) => k.tagName === tag), el);
const val = (el: Element | undefined, ...path: string[]): string | null => kid(el, ...path)?.getAttribute("val") ?? null;

interface Values {
	ref: string;
	count: number;
	points: Record<string, string>;
}
function values(ser: Element, tag: string): Values {
	const ref = kid(ser, tag, "c:numRef");
	const cache = kid(ref, "c:numCache");
	return {
		ref: kid(ref, "c:f")?.textContent ?? "",
		count: Number(val(cache, "c:ptCount")),
		points: Object.fromEntries(Array.from(cache?.getElementsByTagName("c:pt") ?? []).map((p) => [p.getAttribute("idx") ?? "", p.textContent ?? ""])),
	};
}
const series = (doc: Document): Element[] => Array.from(doc.getElementsByTagName("c:ser"));

/** The drawn points of each series. */
async function points(option: Rec): Promise<[number, number][][]> {
	return series((await exported(option)).doc).map((ser) => {
		const [x, y] = [values(ser, "c:xVal").points, values(ser, "c:yVal").points];
		return Object.keys(y).map((i) => [Number(x[i]), Number(y[i])] as [number, number]);
	});
}

const dots = (data: unknown[], more: Rec = {}): Rec => ({ type: "scatter", data, ...more });
const plot = (list: Rec[], x: Rec = {}, y: Rec = {}): Rec => ({ xAxis: x, yAxis: y, series: list });
const dropped = (option: Rec): string[] => {
	const m = nativeMap(option, exportLabelsFor("en"));
	return m.ok ? m.drop : [m.reason];
};

describe("X17 the points of a native scatter chart", () => {
	it("X17 there is no line between the points, and the points are drawn", async () => {
		const { doc } = await exported(plot([dots([[1, 2], [3, 4]]), dots([[1, 5], [3, 6]], { itemStyle: { color: "#C0392B" } })]));
		expect(series(doc)).toHaveLength(2);
		for (const ser of series(doc)) {
			const ln = kid(ser, "c:spPr", "a:ln");
			expect(Array.from(ln?.children ?? []).map((k) => k.tagName)).toEqual(["a:noFill"]);
			expect(val(ser, "c:marker", "c:symbol")).toBe("circle");
			expect(kid(ser, "c:marker", "c:spPr", "a:solidFill")).toBeDefined();
		}
	});

	it("X17 each series has its own x values", async () => {
		const op = plot([dots([[1, 10], [2, 20], [3, 30]]), dots([[7, 70], [9, 90]]), dots([[1, 1], [2, 2], [4, 4]])]);
		expect(await points(op)).toEqual([[[1, 10], [2, 20], [3, 30]], [[7, 70], [9, 90]], [[1, 1], [2, 2], [4, 4]]]);
	});

	it("X17 what a series shows is what its cells in the sheet hold, so editing the data changes that series", async () => {
		const { doc, cells } = await exported(plot([dots([[1, 10], [2, 0], [3, "-"]]), dots([[7, 70], [0, 90]])]));
		const seen = new Set<string>();
		for (const ser of series(doc)) {
			for (const tag of ["c:xVal", "c:yVal"]) {
				const v = values(ser, tag);
				const [, c1, r1, c2, r2] = /^Sheet1!\$([A-Z]+)\$(\d+):\$([A-Z]+)\$(\d+)$/.exec(v.ref) ?? [];
				expect(c1).toBe(c2);
				expect(Number(r2) - Number(r1) + 1).toBe(v.count);
				const col = Array.from({ length: v.count }, (_x, i) => `${String(c1)}${String(Number(r1) + i)}`);
				expect(Object.fromEntries(col.flatMap((c, i) => (cells[c] === undefined ? [] : [[String(i), cells[c]]])))).toEqual(v.points);
				for (const c of col) {
					expect(seen.has(c)).toBe(false);
					seen.add(c);
				}
			}
		}
		// Nothing in the sheet belongs to no series
		expect(Object.keys(cells).filter((c) => !seen.has(c))).toEqual([]);
	});

	it("X17 series with the same x values share one column, as before", async () => {
		const { doc, cells } = await exported(plot([dots([[1, 10], [2, 20]]), dots([[1, 5], [2, 6]])]));
		expect(series(doc).map((s) => values(s, "c:xVal").ref)).toEqual(["Sheet1!$A$2:$A$3", "Sheet1!$A$2:$A$3"]);
		expect(cells).toEqual({ A2: "1", B2: "10", C2: "5", A3: "2", B3: "20", C3: "6" });
	});

	it("X17 a point written as { value: [x, y] } is there too", async () => {
		const op = plot([dots([[1, 2], { value: [3, 4] }, { value: [5, 6], itemStyle: { color: "#FF0000" } }]), dots([{ value: [8, 9] }])]);
		expect(await points(op)).toEqual([[[1, 2], [3, 4], [5, 6]], [[8, 9]]]);
	});

	it("X17 a chart with only such points can be exported as a native chart", () => {
		const op = plot([dots([{ value: [3, 4] }])]);
		expect(nativeChartOk(op)).toBe(true);
		expect(dropped(op)).toEqual([]);
	});

	it("X17 a first series without points does not take the others along", async () => {
		const op = plot([dots([]), dots([[7, 70], [9, 90]])]);
		expect(nativeChartOk(op)).toBe(true);
		expect(await points(op)).toEqual([[], [[7, 70], [9, 90]]]);
	});

	it("X17 numbers written as text count, other text does not: it would break the file", async () => {
		expect(await points(plot([dots([["1", "2"], ["Mon", 3], [4, "x"], [5, 6]])]))).toEqual([[[1, 2], [5, 6]]]);
	});

	it.each<[string, unknown[]]>([
		["names of categories", [["Mon", 3], ["Tue", 4]]],
		["dates", [["2024-01-05", 3], ["2024-01-06", 4]]],
		["single numbers", [3, 4]],
		["nothing", []],
	])("X17 a chart whose points have no x that is a number (%s) stays a picture, in the panel and at export", (_what, data) => {
		const op = plot([dots(data)]);
		expect(nativeChartOk(op)).toBe(false);
		expect(dropped(op)).toEqual(["scatterData"]);
	});

	it("X17 an entry that is no point keeps the ones after it in place, with their own labels", async () => {
		const { doc } = await exported(plot([dots([[1, 2], null, { value: [3, 4], label: { show: true, color: "#008800" } }]), dots([[9, 9]])]));
		const ser = series(doc)[0] as Element;
		expect(values(ser, "c:yVal").points).toEqual({ 0: "2", 2: "4" });
		expect(val(kid(ser, "c:dLbls", "c:dLbl"), "c:idx")).toBe("2");
	});
});

describe("X17 the axes of a native scatter chart", () => {
	async function axes(x: Rec, y: Rec): Promise<[Element, Element]> {
		const { doc } = await exported(plot([dots([[1, 2], [3, 4]])], x, y));
		return Array.from(doc.getElementsByTagName("c:valAx")) as [Element, Element];
	}
	const range = (ax: Element): (string | null)[] => [val(ax, "c:scaling", "c:min"), val(ax, "c:scaling", "c:max"), val(ax, "c:majorUnit")];

	it("X17 each axis has its own range and step", async () => {
		const [x, y] = await axes({ min: -5, max: 25, interval: 10 }, { min: 0, max: 8, interval: 2 });
		expect([range(x), range(y)]).toEqual([["-5", "25", "10"], ["0", "8", "2"]]);
	});

	it("X17 what the option leaves open stays open", async () => {
		const [x, y] = await axes({ min: "dataMin" }, { max: 8 });
		expect([range(x), range(y)]).toEqual([[null, null, null], [null, "8", null]]);
	});

	it("X17 an axis can run the other way", async () => {
		const [x, y] = await axes({ inverse: true }, {});
		expect([val(x, "c:scaling", "c:orientation"), val(y, "c:scaling", "c:orientation")]).toEqual(["maxMin", "minMax"]);
		expect(val((await axes({}, { inverse: true }))[1], "c:scaling", "c:orientation")).toBe("maxMin");
	});

	it("X17 the minor grid lines divide the step of their axis", async () => {
		const minorSplitLine = { show: true };
		const [x, y] = await axes({ interval: 10, minorSplitLine }, { interval: 2, minorTick: { splitNumber: 4 }, minorSplitLine });
		expect([val(x, "c:minorUnit"), val(y, "c:minorUnit")]).toEqual(["2", "0.5"]);
		expect(dropped(plot([dots([[1, 2]])], { interval: 10, minorTick: { splitNumber: 4 }, minorSplitLine }))).toEqual([]);
	});

	it("X17 grid lines, axis lines and labels follow the option", async () => {
		const grid = (ax: Element): string | null => val(kid(ax, "c:majorGridlines", "c:spPr", "a:ln"), "a:solidFill", "a:srgbClr");
		const [x, y] = await axes(
			{ splitLine: { show: false }, axisLine: { lineStyle: { color: "#112233" } }, axisLabel: { color: "#445566" } },
			{ splitLine: { lineStyle: { color: "#DCE3EA" } }, axisLine: { show: false } },
		);
		expect([kid(x, "c:majorGridlines"), grid(y)]).toEqual([undefined, "DCE3EA"]);
		expect(val(kid(x, "c:spPr", "a:ln"), "a:solidFill", "a:srgbClr")).toBe("112233");
		expect(kid(y, "c:spPr", "a:ln", "a:noFill")).toBeDefined();
		expect(x.getElementsByTagName("c:txPr")[0]?.getElementsByTagName("a:srgbClr")[0]?.getAttribute("val")).toBe("445566");
	});

	it("X17 both axes hold only what the format allows for a value axis, in its order", async () => {
		const ORDER = ["axId", "scaling", "delete", "axPos", "majorGridlines", "minorGridlines", "title", "numFmt", "majorTickMark", "minorTickMark", "tickLblPos", "spPr", "txPr", "crossAx", "crosses", "crossesAt", "crossBetween", "majorUnit", "minorUnit"];
		for (const ax of await axes({ name: "x", interval: 5, minorSplitLine: { show: true } }, { name: "y", interval: 5, minorSplitLine: { show: true } })) {
			const at = Array.from(ax.children).map((k) => ORDER.indexOf(k.tagName.replace("c:", "")));
			expect(at).not.toContain(-1);
			expect(at).toEqual([...at].sort((a, b) => a - b));
			expect(val(ax, "c:crossBetween")).toBe("midCat");
		}
	});
});

describe("X17 what a scatter chart still loses", () => {
	it("X17 points sized or shaped by the data are written alike, and that is on the list", async () => {
		const op: Rec = { ...plot([dots([[1, 2, 50], [3, 4, 90]], { symbolSize: 30, symbol: "diamond" })]), visualMap: { dimension: 2 } };
		expect(dropped(op)).toEqual(["symbolShape", "symbolSize", "visualMap"]);
		expect(await points(op)).toEqual([[[1, 2], [3, 4]]]);
		expect(dropped(plot([dots([[1, 2], { value: [3, 4], symbolSize: 30 }])]))).toEqual(["symbolSize"]);
		expect(dropped(plot([dots([[1, 2], { value: [3, 4], symbol: "rect" }])]))).toEqual(["symbolShape"]);
		expect(dropped(plot([dots([[1, 2]], { symbol: "circle" })]))).toEqual([]);
	});
});
