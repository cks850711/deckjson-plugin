// @vitest-environment happy-dom
/* Series with more data than their chart has categories. A point numbered beyond c:ptCount makes a file that LibreOffice
 * does not open. The answers to what the canvas shows come from ECharts: the elements it draws, and where. */
import { init } from "echarts/dist/echarts.esm.min.mjs";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { exportLabelsFor } from "../../src/core/export/labels";
import { nativeMap } from "../../src/core/export/native-chart";
import { chart, deckOf, exportZip, page, type Rec } from "./export-zip-helpers";

it.each([["same", 3], ["longer", 4]])("no point is numbered beyond the number of points: %s", async (_name, n) => {
	const { zip, problems } = await exportZip(deckOf([page("p1", [chart("c", { xAxis: { type: "category", data: ["a", "b", "c"] }, yAxis: {}, series: [{ type: "bar", data: [1, 2, 3, 4].slice(0, n) }] }, { native: true })])]));
	expect(problems).toEqual([]);
	const xml = (await zip.file(/^ppt\/charts\/chart\d+\.xml$/)[0]?.async("string")) ?? "";
	for (const m of xml.matchAll(/<c:ptCount val="(\d+)"\/>([\s\S]*?)<\/c:(?:num|multiLvlStr|str)Cache>/g)) for (const p of (m[2] ?? "").matchAll(/idx="(\d+)"/g)) expect(Number(p[1])).toBeLessThan(Number(m[1]));
});

const names = ["a", "b", "c"];
const grid = { left: 50, right: 50, top: 50, bottom: 50 };
const cat: Rec = { type: "category", data: names };
const flat = (series: Rec[], x: Rec = {}, y: Rec = {}): Rec => ({ animation: false, grid, xAxis: { ...cat, ...x }, yAxis: y, series });
const bar = (data: unknown[], s: Rec = {}): Rec => ({ type: "bar", data, ...s });
const line = (data: unknown[], s: Rec = {}): Rec => ({ type: "line", data, ...s });
const area = (data: unknown[], s: Rec = {}): Rec => line(data, { areaStyle: {}, ...s });

/** The chart as ECharts draws it, without the ids that count its charts. */
function svgOf(option: Rec): string {
	const inst = init(null, null, { renderer: "svg", ssr: true, width: 400, height: 300 });
	try {
		inst.setOption({ ...structuredClone(option), animation: false });
		return inst.renderToSVGString().replace(/zr\d+-/g, "").replace(/\s*class="[^"]*"/g, "").replace(/<style[\s\S]*?<\/style>/g, "");
	} finally {
		inst.dispose();
	}
}

/** The numbers of the points the canvas has an element for, for each series. */
function drawn(option: Rec): number[][] {
	const svg = svgOf(option);
	return (option.series as Rec[]).map((_s, i) => [...svg.matchAll(new RegExp(`ecmeta_series_index="${i}" ecmeta_data_index="(\\d+)"`, "g"))].map((m) => Number(m[1])));
}

const lost = (option: Rec): string[] => {
	const m = nativeMap(option, exportLabelsFor("en"));
	return m.ok ? [...m.drop] : [`not native: ${m.reason}`];
};

interface Part {
	counts: number[];
	names: string[];
	/** Number of the point and its value, for each series. */
	points: [number, number][][];
	/** The same from the workbook behind the chart. */
	sheet: [number, number][][];
	labels: number[];
	xml: string;
}

async function written(option: Rec): Promise<Part> {
	const { zip, problems } = await exportZip(deckOf([page("p1", [chart("c", option, { native: true })])]));
	expect(problems).toEqual([]);
	const xml = (await zip.file(/^ppt\/charts\/chart\d+\.xml$/)[0]?.async("string")) ?? "";
	const book = await JSZip.loadAsync((await zip.file(/^ppt\/embeddings\/.+\.xlsx$/)[0]?.async("uint8array")) ?? new Uint8Array());
	const sheet = (await book.file("xl/worksheets/sheet1.xml")?.async("string")) ?? "";
	const strings = [...((await book.file("xl/sharedStrings.xml")?.async("string")) ?? "").matchAll(/<si><t[^>]*>([^<]*)<\/t><\/si>|<si><t[^>]*\/><\/si>/g)].map((m) => m[1] ?? "");
	const rows = [...sheet.matchAll(/<row r="(\d+)"[^>]*>([\s\S]*?)<\/row>/g)].slice(1);
	const cell = (row: string, col: string): string | undefined => new RegExp(`<c r="${col}\\d+"[^>]*><v>([^<]*)</v>`).exec(row)?.[1];
	const list = [...xml.matchAll(/<c:ser>[\s\S]*?<\/c:ser>/g)].map((m) => m[0]);
	const points = (part: string): [number, number][] => [...part.matchAll(/<c:pt idx="(\d+)"><c:v>([^<]*)<\/c:v>/g)].map((m) => [Number(m[1]), Number(m[2])]);
	const inside = (ser: string, tag: string): string => new RegExp(`<c:${tag}>[\\s\\S]*?</c:${tag}>`).exec(ser)?.[0] ?? "";
	const cats = [...inside(list[0] ?? "", "cat").matchAll(/<c:pt idx="\d+"><c:v>([^<]*)<\/c:v>/g)].map((m) => m[1] ?? "");
	// The names in the workbook are those of the chart
	expect(rows.map((m) => strings[Number(cell(m[2] ?? "", "A"))])).toEqual(cats);
	return {
		counts: list.flatMap((ser) => ["cat", "val"].map((tag) => Number(/<c:ptCount val="(\d+)"/.exec(inside(ser, tag))?.[1]))),
		names: cats,
		points: list.map((ser) => points(inside(ser, "val"))),
		sheet: list.map((_ser, i) => rows.flatMap((m, r) => { const v = cell(m[2] ?? "", "BCDEF".charAt(i)); return v === undefined ? [] : [[r, Number(v)] as [number, number]]; })),
		labels: [...xml.matchAll(/<c:(?:dLbl|dPt)>\s*<c:idx val="(\d+)"/g)].map((m) => Number(m[1])),
		xml,
	};
}

describe("a chart has the categories and the points of the canvas", () => {
	it.each<[string, Rec]>([
		["columns", flat([bar([1, 2, 3, 4])])],
		["bars lying down", { animation: false, grid, yAxis: cat, xAxis: {}, series: [bar([1, 2, 3, 4])] }],
		["a line", flat([line([1, 2, 3, 4])])],
		["an area", flat([area([1, 2, 3, 4])])],
		["stacked columns", flat([bar([1, 2, 3, 4], { stack: "s" }), bar([3, 2, 1, 9, 9], { stack: "s" })])],
		["series of different length", flat([bar([1]), bar([1, 2, 3, 4, 5]), bar([1, 2])])],
		["empty points, inside and beyond", flat([bar([1, null, 3, null, 5]), bar(["-", 2, "", "-"])])],
		["only empty points beyond", flat([line([1, 2, 3, null, "-"])])],
		["points with a look and a label of their own", flat([line([1, 2, 3, 4].map((value) => ({ value, symbol: "rect", symbolSize: 9 + value, label: { show: true, fontSize: 10 + value } })))])],
		["no categories at all", { ...flat([bar([1, 2]), bar([4, 5, 6])]), xAxis: { type: "category", data: [] } }],
		["no categories at all, for a line with an empty point", { ...flat([line([1, null, 3])]), xAxis: { type: "category", data: [] } }],
	])("%s", async (_what, option) => {
		const got = await written(option);
		const axis = option[(option.xAxis as Rec).type === "category" ? "xAxis" : "yAxis"] as Rec;
		const places = (axis.data as unknown[]).length || Math.max(...(option.series as Rec[]).map((s) => (s.data as unknown[]).length));
		expect(got.counts.every((n) => n === places)).toBe(true);
		expect(got.points.map((ps) => ps.map(([i]) => i))).toEqual(drawn(option));
		expect(got.points.map((ps) => ps.map(([, v]) => v))).toEqual((option.series as Rec[]).map((s) => (s.data as unknown[]).slice(0, places).map((d) => (typeof d === "object" && d ? (d as Rec).value : d)).filter((v) => typeof v === "number")));
		expect(got.sheet).toEqual(got.points);
		expect(got.labels.every((i) => i < places)).toBe(true);
	});

	it("so have 300 random charts with up to twice as much data as categories", () => {
		let a = 28;
		// The same numbers in every run
		const r = (n: number): number => (a = (a * 48271) % 2147483647) % n;
		const all = ["a", "b", "c", "d", "e", "f"];
		for (let i = 0; i < 300; i++) {
			const n = [0, 2, 3, 6][r(4)] ?? 0;
			const kind = [bar, line, area][r(3)] ?? bar;
			const series = Array.from({ length: 1 + r(3) }, () => kind(Array.from({ length: 1 + r(12) }, () => (r(5) ? r(100) - 20 : [null, "-", ""][r(3)])), r(3) ? {} : { stack: "s" }));
			const [names6, values] = [{ type: "category", data: all.slice(0, n) }, {}];
			const option: Rec = { animation: false, grid, ...(r(2) ? { xAxis: names6, yAxis: values } : { xAxis: values, yAxis: names6 }), series: series.map((s) => (s.type === "line" ? { ...s, showAllSymbol: true } : s)) };
			const m = nativeMap(option, exportLabelsFor("en"));
			if (!m.ok) throw new Error(m.reason);
			const places = m.data[0]?.labels?.length ?? 0;
			expect(places).toBe(n || Math.max(...series.map((s) => (s.data as unknown[]).length)));
			expect(m.data.every((d) => d.values.length <= places)).toBe(true);
			expect(m.data.map((d) => d.values.flatMap((v, k) => (v === null ? [] : [k]))), JSON.stringify(option)).toEqual(drawn(option));
		}
	});

	it("without names the categories are blank, as on the canvas", async () => {
		const got = await written({ ...flat([bar([1, 2])]), xAxis: { type: "category", data: [] } });
		expect(got.names.map((s) => s.trim())).toEqual(["", ""]);
	});

	it.each<[string, Rec, Rec]>([
		["columns", flat([bar([1, 2, 3, 4], { label: { show: true } })]), flat([bar([1, 2, 3], { label: { show: true } })])],
		["a point beyond with a look of its own", flat([line([1, 2, 3, { value: 1, symbol: "pin", itemStyle: { color: "#ff0000" }, label: { show: true, formatter: "x" } }])]), flat([line([1, 2, 3])])],
		["minor grid lines", flat([bar([1, 2, 3, 400])], {}, { minorSplitLine: { show: true } }), flat([bar([1, 2, 3])], {}, { minorSplitLine: { show: true } })],
	])("%s: the file is the one of the chart without the data beyond", async (_what, longer, cut) => {
		expect((await written(longer)).xml).toBe((await written(cut)).xml);
	});

	it.each<[string, Rec]>([
		["a pie", { series: [{ type: "pie", data: [1, 2, null, 4] }] }],
		["points of a scatter chart", { xAxis: {}, yAxis: {}, series: [{ type: "scatter", data: [[1, 2]] }, { type: "scatter", data: [[1, 2], [3, 4], [5, null], [7, 8]] }] }],
	])("no number beyond the count without a category axis: %s", async (_what, option) => {
		const { zip } = await exportZip(deckOf([page("p1", [chart("c", option, { native: true })])]));
		const xml = (await zip.file(/^ppt\/charts\/chart\d+\.xml$/)[0]?.async("string")) ?? "";
		const caches = [...xml.matchAll(/<c:ptCount val="(\d+)"\/>([\s\S]*?)<\/c:\w+Cache>/g)];
		expect(caches.length).toBeGreaterThan(1);
		for (const m of caches) for (const p of (m[2] ?? "").matchAll(/idx="(\d+)"/g)) expect(Number(p[1])).toBeLessThan(Number(m[1]));
	});
});

describe("the list of lost settings names data beyond the axis when the canvas shows something of it", () => {
	/** The same chart without the data beyond the last category. */
	const without = (option: Rec): Rec => ({ ...option, series: (option.series as Rec[]).map((s) => ({ ...s, data: (s.data as unknown[]).slice(0, ((option.xAxis as Rec).data as unknown[]).length) })) });

	it.each<[string, Rec]>([
		["a value that makes the axis longer", flat([bar([1, 2, 3, 400])])],
		["one below 0", flat([bar([1, 2, 3, -1])])],
		["the line runs on to the edge", flat([line([1, 2, 3, 3])])],
		["so does an area", flat([area([1, 2, 3, 3])])],
		["a line across a gap", flat([line([1, 3, null, null, 2], { connectNulls: true })])],
		["bars that may leave the grid", flat([bar([1, 2, 3, 3], { clip: false })])],
		["points that name their category", flat([bar([["a", 1], ["b", 3], ["c", 1], ["a", 2]])])],
		["stacked on a value beyond", flat([bar([1, 2, 3, 3], { stack: "s" }), bar([1, 1, 1, 30], { stack: "s" })])],
		["half a bar reaches over the edge", flat([bar([1, 2, 3, 3])], { boundaryGap: false })],
		["all data stand in the only category", flat([bar([1, 2, 3])], { data: ["a"] })],
	])("on it: %s", (_what, option) => {
		expect(svgOf(option)).not.toBe(svgOf(without(option)));
		expect(lost(option)).toContain("extraData");
	});

	it.each<[string, Rec]>([
		["bars beyond the last category are not drawn", flat([bar([1, 2, 3, 2])])],
		["nothing beyond but empty points", flat([line([1, 2, 3, null, "-", ""])])],
		["the ends of the axis are set", flat([bar([1, 2, 3, 400])], {}, { min: 0, max: 5 })],
		["as many as there are categories", flat([line([1, 2, 3])])],
		["fewer", flat([line([1, 2])])],
	])("not on it: %s", (_what, option) => {
		expect(svgOf(option)).toBe(svgOf(without(option)));
		expect(lost(option)).not.toContain("extraData");
	});

	// Here ECharts has the points beyond in its picture, but the edge of the grid cuts all of them off
	it.each<[string, Rec]>([
		["a line on an axis without room at the ends", flat([line([1, 2, 3, 3])], { boundaryGap: false })],
		["a line with a gap at the last category", flat([line([1, 3, null, 2])])],
		["a line with a gap right after it", flat([line([1, 2, 3, null, 3])])],
		["points without a line", flat([line([1, 2, 3, 3], { lineStyle: { width: 0 } })])],
	])("not on it: %s", (_what, option) => {
		expect(lost(option)).not.toContain("extraData");
	});

	it("O1 on it: the curve of a smooth line depends on the next point, also without room at the ends", () => {
		const option = flat([line([1, 2, 3, 0], { smooth: true })], { boundaryGap: false });
		expect(svgOf(option)).not.toBe(svgOf(without(option)));
		expect(lost(option)).toContain("extraData");
	});

	it.each<[string, Rec]>([
		["a background behind every bar", flat([bar([1, 2, 3, 2], { showBackground: true })])],
		["a mark at the average of all data", flat([bar([1, 2, 3, 1], { markLine: { data: [{ type: "average" }] } })])],
		["steps run on to an empty point", flat([line([1, 2, 3, null], { step: "end" })])],
		["a line across a gap at the end, without room", flat([line([1, 3, null, 2], { connectNulls: true })], { boundaryGap: false })],
		["a gradient spans the whole line", flat([area([1, 2, 2, 3], { areaStyle: { color: { type: "linear", x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: "#ff0000" }, { offset: 1, color: "#0000ff" }] } } })], { boundaryGap: false }, { min: 0, max: 5 })],
		["a line width written as a text", flat([line([1, 2, 5, 1], { lineStyle: { width: "2" } })], { boundaryGap: false }, { min: 0, max: 5 })],
		["the ends of the axis stay, its ticks do not", flat([bar([-7, 1, 27, 29])])],
		["the only value of the chart", flat([bar([null, null, null, true])])],
		["bars that need 1 px each on a crowded axis", { ...flat(Array.from({ length: 9 }, () => bar(new Array<number>(81).fill(2)))), xAxis: { type: "category", data: Array.from({ length: 80 }, (_x, i) => `n${i}`) } }],
	])("O1 on it: %s", (_what, option) => {
		expect(svgOf(option)).not.toBe(svgOf(without(option)));
		expect(lost(option)).toContain("extraData");
	});

	it.each<[string, Rec]>([
		["stacked columns", flat([bar([1, 2, 3, 2], { stack: "s" }), bar([1, 2, 3, 2], { stack: "s" })])],
		["columns side by side", flat([bar([1, 2, 3, 2], { name: "x" }), bar([1, 2, 3, 2, 1], { name: "y" })], { axisLabel: { rotate: 30 } }, { name: "kg" })],
		["one series with a width in percent", flat([bar([1, 2, 3, 2], { barWidth: "60%", itemStyle: { color: "#ff0000" }, label: { show: true } })])],
		["settings that are off", flat([bar([1, 2, 3, 2], { realtimeSort: false, showBackground: false, barGap: null })], { max: null })],
	])("O1 not on it: %s", (_what, option) => {
		expect(svgOf(option)).toBe(svgOf(without(option)));
		expect(lost(option)).not.toContain("extraData");
	});

	it("not on it: without categories the canvas has a place for all data, and so has the chart", () => {
		expect(lost({ ...flat([line([1, 2, 3, 400])]), xAxis: { type: "category", data: [] } })).not.toContain("extraData");
	});
});

/** The data beyond the categories that the canvas has an element for. */
const beyond = (o: Rec): number[] => {
	const c = init(null, null, { renderer: "svg", ssr: true, width: 480, height: 320 });
	try { c.setOption({ ...structuredClone(o), animation: false }); return [...new Set([...c.renderToSVGString().matchAll(/ecmeta_data_index="(\d+)"/g)].map((m) => Number(m[1])))].filter((i) => i >= 3); } finally { c.dispose(); }
};
const threeNames = (more: Rec = {}): Rec => ({ type: "category", data: ["a", "b", "c"], ...more });
it.each<[string, Rec]>([
	["columns, max 5", { xAxis: threeNames({ max: 5 }), yAxis: {}, series: [{ type: "bar", data: [1, 2, 3, 2, 1, 2] }] }],
	["columns, max dataMax", { xAxis: threeNames({ max: "dataMax" }), yAxis: {}, series: [{ type: "bar", data: [1, 2, 3, 2, 1, 2] }] }],
	["bars lying down, max 5", { yAxis: threeNames({ max: 5 }), xAxis: {}, series: [{ type: "bar", data: [1, 2, 3, 2, 1, 2] }] }],
	["a line, max 5, no room at the ends", { xAxis: threeNames({ max: 5, boundaryGap: false }), yAxis: {}, series: [{ type: "line", showAllSymbol: true, data: [1, 2, 3, 2, 1, 2] }] }],
	["sorted bars", { xAxis: threeNames(), yAxis: {}, series: [{ type: "bar", realtimeSort: true, data: [1, 2, 3, 2] }] }],
	["bars moved apart reach over the edge", { xAxis: threeNames(), yAxis: {}, series: [{ type: "bar", barGap: "200%", barWidth: "50%", data: [1, 2, 3, 2] }, { type: "bar", barWidth: "50%", data: [2, 2, 3, 2] }] }],
	["a stack named like the number of another series", { xAxis: threeNames(), yAxis: {}, series: [{ type: "bar", stack: 1, barWidth: "90%", data: [1, 2, 3, 2] }, { type: "bar", barWidth: "90%", data: [1, 2, 3, 2] }] }],
	["pairs, then a single number: columns", { xAxis: threeNames(), yAxis: {}, series: [{ type: "bar", data: [["a", 3], ["c", 2], ["c", 2], 1] }] }],
	["pairs, then a single number: bars lying down", { yAxis: threeNames(), xAxis: {}, series: [{ type: "bar", data: [[3, "a"], [2, "c"], [2, "c"], 1] }] }],
])("O1 what the canvas draws is in the chart or on the list: %s", async (_what, option) => {
	expect(beyond(option).length).toBeGreaterThan(0);
	const m = nativeMap(option, exportLabelsFor("en"));
	if (!m.ok) throw new Error(m.reason);
	const { problems } = await exportZip(deckOf([page("p1", [chart("c", option, { native: true })])]));
	const [had, kept] = [((option.series as Rec[])[0]?.data as unknown[]).length, m.data[0]?.values.length];
	expect(kept === had || m.drop.includes("extraData") || problems.length > 0, `kept ${String(kept)} of ${had}, list: [${m.drop.join()}], problems: ${problems.length}`).toBe(true);
});
