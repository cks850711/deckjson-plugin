// @vitest-environment happy-dom
/* X13: each series of a native chart keeps its own data labels, and an empty point stays empty. Read back from the exported file. */
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { exportLabelsFor } from "../../src/core/export/labels";
import { nativeMap } from "../../src/core/export/native-chart";
import { chart, deckOf, exportZip, page, type Rec } from "./export-zip-helpers";

async function exported(option: Rec, extra: Rec = {}): Promise<{ chart: Document; sheet: string }> {
	const { zip, problems } = await exportZip(deckOf([page("p1", [chart("c", option, { native: true })])], extra));
	expect(problems).toEqual([]);
	const xml = (await zip.file(/^ppt\/charts\/chart\d+\.xml$/)[0]?.async("string")) ?? "";
	const book = await JSZip.loadAsync((await zip.file(/^ppt\/embeddings\/.+\.xlsx$/)[0]?.async("uint8array")) ?? new Uint8Array());
	return { chart: new DOMParser().parseFromString(xml, "application/xml"), sheet: (await book.file("xl/worksheets/sheet1.xml")?.async("string")) ?? "" };
}
const kids = (el: Element | undefined, tag: string): Element[] => Array.from(el?.children ?? []).filter((k) => k.tagName === tag);
const val = (el: Element | undefined, tag: string): string | null => kids(el, tag)[0]?.getAttribute("val") ?? null;

interface Label { show: boolean; size: number; color: string | null; font: string | null }
interface SeriesLabels extends Label { points: Record<string, Label | "none"> }

/** What a dLbls or dLbl element says. */
function readLabel(el: Element): Label {
	const rp = el.getElementsByTagName("c:txPr")[0]?.getElementsByTagName("a:defRPr")[0];
	return {
		show: val(el, "c:showVal") === "1" || val(el, "c:showCatName") === "1",
		size: Number(rp?.getAttribute("sz")) / 100,
		color: val(kids(rp, "a:solidFill")[0], "a:srgbClr"),
		font: kids(rp, "a:latin")[0]?.getAttribute("typeface") ?? null,
	};
}
async function labels(option: Rec): Promise<SeriesLabels[]> {
	const { chart: doc } = await exported(option);
	return Array.from(doc.getElementsByTagName("c:ser")).map((ser) => {
		const group = kids(ser, "c:dLbls")[0];
		if (!group) throw new Error("no labels");
		// The labels of single points come first, then the settings of the series
		expect(Array.from(group.children).map((k) => k.tagName).join(" ")).toMatch(/^(c:dLbl )*c:numFmt c:txPr (c:dLblPos )?c:showLegendKey /);
		const points = kids(group, "c:dLbl").map((d) => [val(d, "c:idx"), val(d, "c:delete") === "1" ? "none" : readLabel(d)] as const);
		const copy = group.cloneNode(true) as Element;
		kids(copy, "c:dLbl").forEach((d) => d.remove());
		return { ...readLabel(copy), points: Object.fromEntries(points) as SeriesLabels["points"] };
	});
}

const cat: Rec = { type: "category", data: ["a", "b", "c", "d"] };
const lab = (color: string, fontSize: number, more: Rec = {}): Rec => ({ show: true, color, fontSize, ...more });
const RED = lab("#C00000", 20);
const BLUE = lab("#0055AA", 10);
const two = (type: string, l1: unknown, l2: unknown, more: Rec = {}): Rec => ({ xAxis: cat, yAxis: {}, series: [{ type, data: [1, 2, 3, 4], label: l1, ...more }, { type, data: [5, 6, 7, 8], label: l2, ...more }] });
const one = (type: string, data: unknown[], more: Rec = {}): Rec => ({ xAxis: cat, yAxis: {}, series: [{ type, data, ...more }] });
const dropped = (option: Rec): string[] => {
	const m = nativeMap(option, exportLabelsFor("en"));
	return m.ok ? m.drop : [m.reason];
};

describe("X13 the data labels of each series", () => {
	it.each<[string, string, Rec]>([
		["column", "bar", {}],
		["stacked column", "bar", { stack: "s" }],
		["line", "line", {}],
		["area", "line", { areaStyle: {} }],
	])("X13 %s: size and color of each series are its own", async (_kind, type, more) => {
		expect(await labels(two(type, RED, BLUE, more))).toMatchObject([{ show: true, size: 15, color: "C00000" }, { show: true, size: 7.5, color: "0055AA" }]);
	});

	it("X13 a bar chart lying down too", async () => {
		const op = two("bar", RED, BLUE);
		/* Bars side by side are written last to first (X18), the labels with them. */
		expect(await labels({ ...op, xAxis: {}, yAxis: cat })).toMatchObject([{ size: 7.5, color: "0055AA" }, { size: 15, color: "C00000" }]);
	});

	it("X13 a series that hides its labels shows none, whichever one it is", async () => {
		expect((await labels(two("bar", RED, { ...BLUE, show: false }))).map((l) => l.show)).toEqual([true, false]);
		expect((await labels(two("line", undefined, BLUE))).map((l) => l.show)).toEqual([false, true]);
		expect((await labels(two("bar", undefined, undefined))).map((l) => l.show)).toEqual([false, false]);
	});

	it("X13 a series without a size or color does not take them from the first one", async () => {
		expect((await labels(two("bar", RED, { show: true })))[1]).toMatchObject({ show: true, size: 9, color: "000000" });
		expect((await labels(two("bar", { show: true }, RED))).map((l) => [l.size, l.color])).toEqual([[9, "000000"], [15, "C00000"]]);
	});

	it("X13 each series keeps its own font as well", async () => {
		expect((await labels(two("bar", { ...RED, fontFamily: "Georgia" }, { ...BLUE, fontFamily: "Menlo" }))).map((l) => l.font)).toEqual(["Georgia", "Menlo"]);
	});

	it("X13 a scatter chart: each series has labels of its own, placed where the format wants them", async () => {
		const s = (label: unknown): Rec => ({ type: "scatter", data: [[1, 2], [3, 4]], label });
		const op: Rec = { xAxis: {}, yAxis: {}, series: [s({ ...RED, fontFamily: "Georgia" }), s(BLUE), s(undefined)] };
		expect(await labels(op)).toMatchObject([{ show: true, size: 15, color: "C00000", font: "Georgia" }, { show: true, size: 7.5, color: "0055AA", font: "Arial" }, { show: false }]);
		expect(await labels({ ...op, series: [s(undefined), s(BLUE)] })).toMatchObject([{ show: false }, { show: true, size: 7.5 }]);
		const ser = (await exported(op)).chart.getElementsByTagName("c:ser")[0];
		expect(Array.from(ser?.children ?? []).map((k) => k.tagName)).toEqual(["c:idx", "c:order", "c:tx", "c:spPr", "c:marker", "c:dLbls", "c:xVal", "c:yVal", "c:smooth"]);
	});
});

describe("X13 the label of a single point", () => {
	it.each(["bar", "line"])("X13 %s: a point can have a size, color and font of its own, or no label", async (type) => {
		const data = [1, { value: 2, label: { show: false } }, { value: 3, label: { color: "#008800", fontSize: 28 } }, { value: 4, label: { fontFamily: "Menlo" } }];
		const [l] = await labels(one(type, data, { label: { ...RED, fontFamily: "Georgia" } }));
		expect(l).toEqual({ show: true, size: 15, color: "C00000", font: "Georgia", points: {
			1: "none",
			2: { show: true, size: 21, color: "008800", font: "Georgia" },
			3: { show: true, size: 15, color: "C00000", font: "Menlo" },
		} });
	});

	it("X13 a font of one point does not reach the others", async () => {
		const [a, b] = await labels({ xAxis: cat, yAxis: {}, series: [{ type: "bar", data: [{ value: 1, label: { fontFamily: "Menlo" } }, 2], label: RED }, { type: "bar", data: [1, 2], label: BLUE }] });
		expect([(a?.points[0] as Label).font, a?.font, b?.font]).toEqual(["Menlo", "Arial", "Arial"]);
	});

	it("X13 a point set to a generic family has the fonts of the deck, not the one of its series", async () => {
		const [l] = await labels(one("bar", [1, { value: 2, label: { fontFamily: "sans-serif" } }], { label: { ...RED, fontFamily: "Georgia" } }));
		expect([l?.font, (l?.points[1] as Label).font]).toEqual(["Georgia", "Arial"]);
	});

	it("X13 the only label of a series can be one of its points", async () => {
		const [l] = await labels(one("bar", [1, 2, { value: 3, label: { show: true, color: "#008800" } }]));
		expect(l).toMatchObject({ show: false, points: { 2: { show: true, color: "008800", size: 9 } } });
	});

	it("X13 a point label that says nothing new is not written", async () => {
		expect((await labels(one("bar", [{ value: 1, label: {} }, { value: 2, label: { ...RED } }], { label: RED })))[0]?.points).toEqual({});
	});

	it.each([["pie", "60%"], ["doughnut", ["40%", "60%"]]])("X13 %s: each item has its own", async (_kind, radius) => {
		const data = [{ name: "a", value: 1 }, { name: "b", value: 2, label: { fontSize: 26, color: "#FFFFFF" } }, { name: "c", value: 3, label: { show: false } }, { name: "d", value: 4, label: { fontFamily: "Menlo" } }];
		const [l] = await labels({ series: [{ type: "pie", radius, data, label: { ...RED, position: "inside" } }] });
		expect(l?.points).toEqual({
			0: { show: true, size: 15, color: "C00000", font: "Arial" },
			1: { show: true, size: 19.5, color: "FFFFFF", font: "Arial" },
			2: "none",
			3: { show: true, size: 15, color: "C00000", font: "Menlo" },
		});
	});

	it("X13 a pie that shows only one of its labels", async () => {
		const [l] = await labels({ series: [{ type: "pie", label: { show: false }, data: [{ value: 1 }, { value: 2, label: { show: true } }] }] });
		expect(l?.points).toMatchObject({ 0: { show: false }, 1: { show: true } });
	});

	it("X13 what a label still loses is on the list: its own text, and a place other than that of the first series", () => {
		expect(dropped(two("bar", RED, BLUE))).toEqual([]);
		expect(dropped(one("bar", [1, { value: 2, label: { formatter: "{b}" } }], { label: RED }))).toEqual(["labelFormatter"]);
		expect(dropped(two("bar", { ...RED, position: "top" }, { ...BLUE, position: "inside" }))).toEqual(["labelPosition"]);
		expect(dropped(two("bar", { ...RED, position: "top" }, { ...BLUE, position: "inside", show: false }))).toEqual([]);
		expect(dropped(one("bar", [1, { value: 2, label: { position: "inside" } }], { label: RED }))).toEqual(["labelPosition"]);
		expect(dropped(one("bar", [1, { value: 2, label: { show: true, position: "inside" } }]))).toEqual(["labelPosition"]);
		expect(dropped(one("bar", [1, { value: 2, label: { show: false, position: "inside" } }], { label: RED }))).toEqual([]);
	});
});

/** The points in the caches of the series: index to value. An empty point has no entry. */
async function points(option: Rec, tag = "c:val"): Promise<Record<string, string>[]> {
	const { chart: doc } = await exported(option);
	return Array.from(doc.getElementsByTagName(tag)).map((v) =>
		Object.fromEntries(Array.from(v.getElementsByTagName("c:pt")).map((p) => [p.getAttribute("idx") ?? "", p.getElementsByTagName("c:v")[0]?.textContent ?? ""])));
}
const count = (doc: Document): string | null => doc.getElementsByTagName("c:numCache")[0]?.getElementsByTagName("c:ptCount")[0]?.getAttribute("val") ?? null;
const blanks = async (option: Rec): Promise<string | null> => (await exported(option)).chart.getElementsByTagName("c:dispBlanksAs")[0]?.getAttribute("val") ?? null;

describe("X13 an empty point stays empty", () => {
	const kinds: [string, string, Rec][] = [["column", "bar", {}], ["line", "line", {}], ["area", "line", { areaStyle: {} }]];

	it.each(kinds)("X13 %s: \"-\", null and \"\" are left out, 0 is 0", async (_kind, type, more) => {
		for (const empty of ["-", " - ", null, "", { value: "-" }, { value: null }]) {
			const op = one(type, [1, empty, 0, 4], more);
			expect(await points(op)).toEqual([{ 0: "1", 2: "0", 3: "4" }]);
			expect(count((await exported(op)).chart)).toBe("4");
		}
	});

	it("X13 a point cleared in the data table and a \"-\" give the same file", async () => {
		const of = async (v: unknown): Promise<string[]> => {
			const x = await exported(one("line", [1, v, 3, 4]));
			return [new XMLSerializer().serializeToString(x.chart), x.sheet];
		};
		expect(await of("-")).toEqual(await of(null));
	});

	it("X13 pie and doughnut: the item keeps its name and has no value", async () => {
		for (const radius of ["60%", ["40%", "60%"]]) {
			const op: Rec = { series: [{ type: "pie", radius, data: [{ name: "a", value: 3 }, { name: "b", value: "-" }, { name: "c", value: 0 }] }] };
			expect(await points(op)).toEqual([{ 0: "3", 2: "0" }]);
			expect(await points(op, "c:cat")).toEqual([{ 0: "a", 1: "b", 2: "c" }]);
		}
	});

	it("X13 scatter: a point without x or y is left out", async () => {
		const op: Rec = { xAxis: {}, yAxis: {}, series: [{ type: "scatter", data: [[1, 2], [3, "-"], ["-", 5], [0, 0]] }] };
		expect(await points(op, "c:yVal")).toEqual([{ 0: "2", 3: "0" }]);
		expect(await points(op, "c:xVal")).toEqual([{ 0: "1", 1: "3", 3: "0" }]);
		expect((await exported(op)).sheet).not.toMatch(/<v>(null|undefined|-)?<\/v>/);
	});

	it("X13 the line has a gap there, unless the series joins its points", async () => {
		expect(await blanks(one("line", [1, "-", 3, 4]))).toBe("gap");
		expect(await blanks(one("line", [1, "-", 3, 4], { connectNulls: true }))).toBe("span");
		expect(await blanks(one("bar", [1, "-", 3, 4]))).toBe("gap");
	});

	it("X13 an area cannot have a gap, it would drop to 0: its points are joined, and that is on the list", async () => {
		const area = (more: Rec): Rec => one("line", [1, "-", 3, 4], { areaStyle: {}, ...more });
		expect(await blanks(area({}))).toBe("span");
		expect(dropped(area({}))).toEqual(["areaGap"]);
		expect(dropped(area({ connectNulls: true }))).toEqual([]);
		expect(dropped(one("line", [1, 2, 3, 4], { areaStyle: {} }))).toEqual([]);
	});

	it("X13 one series joins its points and another does not: a gap for both, and it is on the list", async () => {
		const op: Rec = { xAxis: cat, yAxis: {}, series: [{ type: "line", data: [1, "-", 3], connectNulls: true }, { type: "line", data: [1, null, 3] }] };
		expect(await blanks(op)).toBe("gap");
		expect(dropped(op)).toEqual(["connectNulls"]);
		expect(dropped({ ...op, series: [(op.series as Rec[])[0], { type: "line", data: [1, 2, 3] }] })).toEqual([]);
	});

	it("X13 in the sheet behind the chart 0 is a 0 and the empty point an empty cell", async () => {
		const cells = async (op: Rec): Promise<Record<string, string>> => Object.fromEntries([...(await exported(op)).sheet.matchAll(/<c r="(B\d+)"><v>([^<]*)<\/v><\/c>/g)].map((m) => [m[1] ?? "", m[2] ?? ""]));
		expect(await cells(one("bar", [1, "-", 0, 4]))).toEqual({ B2: "1", B4: "0", B5: "4" });
		expect(await cells({ series: [{ type: "pie", data: [{ value: 1 }, { value: "-" }, { value: 0 }] }] })).toEqual({ B2: "1", B4: "0" });
	});
});
