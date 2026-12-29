// @vitest-environment happy-dom
/* X25: series without a color of their own have the color of the canvas in a native chart. What the canvas gives them is
 * asked from ECharts itself, for the same option. */
import { init } from "echarts/dist/echarts.esm.min.mjs";
import { describe, expect, it, vi } from "vitest";
import { exportLabelsFor } from "../../src/core/export/labels";
import { nativeMap } from "../../src/core/export/native-chart";
import { chart, deckOf, exportZip, page, type Rec } from "./export-zip-helpers";

interface Data {
	getVisual(key: string): { fill?: unknown };
	getItemVisual(i: number, key: string): { fill?: unknown };
	count(): number;
}
interface Model {
	eachRawSeries(f: (s: { getData(): Data }) => void): void;
}
const hex = (c: unknown): string => String(c).replace("#", "").toUpperCase();

/** The colors of the canvas: one for each series, or for each slice of the first pie. */
function onCanvas(option: Rec): string[] {
	const inst = init(null, null, { renderer: "svg", ssr: true, width: 400, height: 300 });
	inst.setOption({ animation: false, ...(JSON.parse(JSON.stringify(option)) as Rec) } as Parameters<typeof inst.setOption>[0]);
	const all: Data[] = [];
	(inst as unknown as { getModel(): Model }).getModel().eachRawSeries((s) => all.push(s.getData()));
	inst.dispose();
	const pie = (option.series as Rec[])[0]?.type === "pie" ? all[0] : undefined;
	return pie ? Array.from({ length: pie.count() }, (_v, i) => hex(pie.getItemVisual(i, "style").fill)) : all.map((d) => hex(d.getVisual("style").fill));
}
const mapped = (option: Rec): Extract<ReturnType<typeof nativeMap>, { ok: true }> => {
	const m = nativeMap(option, exportLabelsFor("en"));
	if (!m.ok) throw new Error(m.reason);
	return m;
};
const native = (option: Rec): unknown => mapped(option).opts.chartColors;
const dropped = (option: Rec): string[] => mapped(option).drop;

const [BLACK, RED] = [{ itemStyle: { color: "#000000" } }, { itemStyle: { color: "#FF0000" } }];
type Kind = "bar" | "line" | "area" | "scatter";
const KINDS: readonly Kind[] = ["bar", "line", "area", "scatter"];
const plot = (kind: Kind, series: Rec[], more: Rec = {}): Rec => ({
	...(kind === "scatter" ? { xAxis: {}, yAxis: {} } : { xAxis: { type: "category", data: ["a", "b"] }, yAxis: {} }),
	series: series.map((s) => ({ type: kind === "area" ? "line" : kind, data: kind === "scatter" ? [[1, 2], [3, 4]] : [1, 2], ...(kind === "area" ? { areaStyle: {} } : {}), ...s })),
	...more,
});
const pie = (data: unknown[], s: Rec = {}, more: Rec = {}): Rec => ({ series: [{ type: "pie", data, ...s }], ...more });
const times = (n: number, s: Rec = {}): Rec[] => Array.from({ length: n }, () => s);

describe("X25 the colors of series without one of their own", () => {
	it.each(KINDS.flatMap((kind) => ([
		["after a series with its own", [BLACK, {}, RED, {}], {}, ["000000", "5470C6", "FF0000", "91CC75"]],
		["the ninth one, and the tenth", times(10), {}, ["5470C6", "91CC75", "FAC858", "EE6666", "73C0DE", "3BA272", "FC8452", "9A60B4", "EA7CCC", "5470C6"]],
		["with the same name", [{ name: "x" }, { name: "y" }, { name: "x" }, {}], {}, ["5470C6", "91CC75", "5470C6", "FAC858"]],
		["with the name of one that has its own", [{ name: "x", ...BLACK }, { name: "x" }, { name: "x" }], {}, ["000000", "5470C6", "5470C6"]],
		["with empty names, which are no names", [{ name: "" }, { name: "" }], {}, ["5470C6", "91CC75"]],
		["with a number for a name", [{ name: 1 }, { name: "1" }, {}], {}, ["5470C6", "5470C6", "91CC75"]],
		["in a chart with a short palette of its own", times(5), { color: ["#112233", "#ABC"] }, ["112233", "AABBCC", "112233", "AABBCC", "112233"]],
		["in a chart with a long one", times(11), { color: Array.from({ length: 11 }, (_v, i) => `#0000${String(10 + i)}`) }, Array.from({ length: 11 }, (_v, i) => `0000${String(10 + i)}`)],
		["in a chart with one color", times(2), { color: "#112233" }, ["112233", "112233"]],
		["with a palette of the series", [{ color: "#112233" }, {}, { color: ["#445566", "#000000"] }], {}, ["112233", "5470C6", "445566"]],
		["set to auto", [{ itemStyle: { color: "auto" } }, {}], {}, ["5470C6", "91CC75"]],
	] as [string, Rec[], Rec, string[]][]).map((c) => [kind, ...c] as const)))("X25 %s chart: a series %s", (kind, _what, series, more, want) => {
		const option = plot(kind, series, more);
		// ECharts does not know "ABC" for a short form
		expect(onCanvas(option).map((c) => (c.length === 3 ? [...c].map((x) => x + x).join("") : c))).toEqual(want);
		expect(native(option)).toEqual(want);
		expect(dropped(option)).toEqual([]);
	});

	it.each<[string, Rec, string[]]>([
		["after a slice with its own", pie([1, { value: 2, ...BLACK }, 3]), ["5470C6", "000000", "91CC75"]],
		["the ninth one", pie(Array.from({ length: 10 }, () => 1)), ["5470C6", "91CC75", "FAC858", "EE6666", "73C0DE", "3BA272", "FC8452", "9A60B4", "EA7CCC", "5470C6"]],
		["with the same name", pie([{ name: "x", value: 1 }, { name: "x", value: 2 }, { name: "y", value: 3 }]), ["5470C6", "5470C6", "91CC75"]],
		["whose name is the number of another one", pie([{ value: 1 }, { value: 2 }, { name: "1", value: 3 }]), ["5470C6", "91CC75", "91CC75"]],
		["in a chart with a palette", pie([1, 2, 3], {}, { color: ["#112233", "#445566"] }), ["112233", "445566", "112233"]],
		["in a pie with a palette", pie([1, 2, 3], { color: ["#112233", "#445566"] }), ["112233", "445566", "112233"]],
		["in a pie of one color", pie([1, { value: 2, ...RED }, 3], BLACK), ["000000", "FF0000", "000000"]],
		["in a pie colored as a series", pie([1, 2, 3], { colorBy: "series" }), ["5470C6", "5470C6", "5470C6"]],
		["next to one without a value", pie([1, null, 3]), ["5470C6", "91CC75", "FAC858"]],
	])("X25 pie: a slice %s", (_what, option, want) => {
		expect(onCanvas(option)).toEqual(want);
		expect(native(option)).toEqual(want);
		const ring = { ...option, series: (option.series as Rec[]).map((s) => ({ ...s, radius: ["40%", "70%"] })) };
		expect(native(ring)).toEqual(want);
		expect(dropped(option)).toEqual([]);
	});

	it("X25 the line color of bars and points is none of theirs: the canvas does not draw it", () => {
		for (const kind of ["bar", "scatter"] as const) {
			const option = plot(kind, [{ lineStyle: { color: "#FF0000" } }, {}]);
			expect(native(option)).toEqual(onCanvas(option));
		}
	});

	it("X25 a line with a color for its line only keeps it, and still uses up one of the palette", () => {
		expect(native(plot("line", [{ lineStyle: { color: "#FF0000" } }, {}]))).toEqual(["FF0000", "91CC75"]);
	});

	it("X25 in 1,500 charts of all kinds the colors are those of the canvas", () => {
		let seed = 25;
		const r = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
		const one = <T>(list: readonly T[]): T => list[Math.floor(r() * list.length)] as T;
		const maybe = (p: number, o: Rec): Rec => (r() < p ? o : {});
		const colors = (): string[] => Array.from({ length: 1 + Math.floor(r() * 12) }, () => `#${String(100000 + Math.floor(r() * 899999))}`);
		// Names that are no texts or numbers make ECharts say so
		vi.spyOn(console, "warn").mockImplementation(() => undefined);
		let kept = 0;
		for (let i = 0; i < 1500; i++) {
			const own = (p: number): Rec => ({ ...maybe(p, { itemStyle: { color: one([...colors(), "auto"]) } }), ...maybe(0.5, { name: one(["x", "y", "z", "0", "1", "", 1, 2, "constructor"]) }) });
			const n = 1 + Math.floor(r() * 12);
			const top = { ...maybe(0.3, { color: one([colors(), colors()[0]]) }), ...maybe(0.1, { colorBy: "series" }), ...maybe(0.3, { legend: {} }) };
			const option = r() < 0.3
				? pie(Array.from({ length: n }, () => (r() < 0.3 ? 5 : { value: one([1, 2, null]), ...own(0.3), ...maybe(0.1, { itemStyle: { color: null } }) })), { ...maybe(0.1, { color: colors() }), ...maybe(0.1, { colorBy: "series" }), ...maybe(0.1, BLACK) }, top)
				: plot(one(KINDS), Array.from({ length: n }, () => ({ ...own(0.3), ...maybe(0.1, { color: one([colors(), colors()[0]]) }) })), top);
			// A slice set to "auto" is drawn without a color on the canvas
			if (JSON.stringify(option).includes('"pie"') && JSON.stringify(option).includes('"auto"')) continue;
			kept++;
			expect(native(option), JSON.stringify(option)).toEqual(onCanvas(option));
			expect(dropped(option)).toEqual([]);
		}
		expect(kept).toBeGreaterThan(1200);
		vi.restoreAllMocks();
	}, 60000);
});

describe("X25 in the exported file", () => {
	async function sers(option: Rec): Promise<string[]> {
		const { zip, problems } = await exportZip(deckOf([page("p1", [chart("ch", option, { native: true })])]));
		expect(problems).toEqual([]);
		return [...((await zip.file(/^ppt\/charts\/chart\d+\.xml$/)[0]?.async("string")) ?? "").matchAll(/<c:ser>[\s\S]*?<\/c:ser>/g)].map((m) => m[0]);
	}
	/** All colors of a series but those of its texts. */
	const colorsOf = (ser: string): string[] => [...new Set([...ser.replace(/<c:dLbls>[\s\S]*?<\/c:dLbls>/g, "").matchAll(/<a:srgbClr val="(\w+)"/g)].map((m) => m[1] ?? ""))];

	it("X25 bars, lines with their points, and scatter points have one color each, which is that of the legend too", async () => {
		const series = [BLACK, { name: "x" }, { name: "x" }, {}];
		const want = [["000000"], ["5470C6"], ["5470C6"], ["91CC75"]];
		expect((await sers(plot("bar", series))).map(colorsOf)).toEqual(want);
		expect((await sers(plot("line", series.map((s) => ({ ...s, symbol: "circle" }))))).map(colorsOf)).toEqual(want);
		expect((await sers(plot("scatter", series))).map(colorsOf)).toEqual(want);
		expect((await sers(plot("area", series))).map(colorsOf)).toEqual(want);
	});

	it("X25 bars that are written the other way round keep the color of the canvas", async () => {
		const op = plot("bar", [BLACK, { name: "x" }, { name: "x" }, {}]);
		expect((await sers({ ...op, xAxis: op.yAxis, yAxis: op.xAxis })).map(colorsOf)).toEqual([["91CC75"], ["5470C6"], ["5470C6"], ["000000"]]);
	});

	it("X25 each slice has its color", async () => {
		const [ser = ""] = await sers(pie([1, { value: 2, ...BLACK }, 3], {}, { color: ["#112233", "#445566"] }));
		expect([...ser.matchAll(/<c:dPt>[\s\S]*?<a:srgbClr val="(\w+)"/g)].map((m) => m[1])).toEqual(["112233", "000000", "445566"]);
	});
});

describe("X25 what a native chart still cannot have", () => {
	it("X25 a palette is on the list only when a color of it that is used cannot be written", () => {
		expect(dropped(plot("bar", times(2), { color: ["#112233", "red"] }))).toEqual(["palette"]);
		expect(dropped(plot("bar", times(1), { color: ["#112233", "red"] }))).toEqual([]);
		expect(dropped(plot("bar", [BLACK], { color: ["red"] }))).toEqual([]);
		expect(dropped(plot("line", [{ color: { type: "linear", colorStops: [] } }]))).toEqual(["palette"]);
		expect(dropped(pie([1, 2], {}, { color: ["#112233", "rgba(1,2,3,0.5)"] }))).toEqual(["palette"]);
		expect(dropped(pie([{ value: 1, ...BLACK }], {}, { color: ["red"] }))).toEqual([]);
		// Without any color the canvas draws in black
		expect(dropped(plot("bar", times(1), { color: [] }))).toEqual(["palette"]);
		// Palettes by the number of series
		expect(dropped(plot("bar", times(1), { colorLayer: [["#112233"]] }))).toEqual(["palette"]);
	});

	it("X25 the place of a color that cannot be written stays used, so the ones after it are right", () => {
		expect(native(plot("bar", times(3), { color: ["#112233", "red", "#445566"] }))).toEqual(["112233", "91CC75", "445566"]);
	});

	it("X25 a color for each bar is on the list", () => {
		expect(dropped(plot("bar", [{ colorBy: "data" }]))).toEqual(["pointColor"]);
		expect(dropped(plot("bar", times(1), { colorBy: "data" }))).toEqual(["pointColor"]);
		expect(dropped(plot("bar", [{ colorBy: "data", ...BLACK }]))).toEqual([]);
	});
});
