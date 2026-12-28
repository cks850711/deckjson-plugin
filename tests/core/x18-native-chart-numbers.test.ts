// @vitest-environment happy-dom
/* X10, X18: a number of the option may be a text, with a unit or not, or far out of range. What a native chart gets
 * is always a number the format allows. Read back from the exported file. */
import { describe, expect, it } from "vitest";
import { nativeChartOk } from "../../src/core/model/chart";
import { axisStep, dataNumber, degrees, fontPoints, lineWidth, settingNumber } from "../../src/core/model/option-number";
import { exportLabelsFor } from "../../src/core/export/labels";
import { nativeMap } from "../../src/core/export/native-chart";
import { chart, deckOf, exportZip, page, type Rec } from "./export-zip-helpers";

/** The chart parts of one file with all these charts, in order: many files take seconds. */
async function xmlsOf(options: Rec[]): Promise<string[]> {
	const { zip, problems } = await exportZip(deckOf([page("p1", options.map((option, i) => chart(`c${String(i)}`, option, { native: true })))]));
	expect(problems).toEqual([]);
	const nr = (name: string): number => Number(/(\d+)\.xml$/.exec(name)?.[1]);
	const parts = zip.file(/^ppt\/charts\/chart\d+\.xml$/).sort((a, b) => nr(a.name) - nr(b.name));
	const xmls = await Promise.all(parts.map((f) => f.async("string")));
	expect(xmls).toHaveLength(options.length);
	for (const xml of xmls) expect(xml).toContain("<c:chartSpace");
	return xmls;
}
const xmlOf = async (option: Rec): Promise<string> => (await xmlsOf([option]))[0] ?? "";

/** Attributes and values that are no number at all. */
const noNumber = (xml: string): string[] => [
	...[...xml.matchAll(/\b(?:sz|rot|w)="(?!-?\d+")[^"]*"/g)].map((m) => m[0]),
	...[...xml.matchAll(/="[^"]*(?:NaN|Infinity|undefined)[^"]*"/g)].map((m) => m[0]),
	...[...xml.matchAll(/<c:numCache>[\s\S]*?<\/c:numCache>/g)].flatMap((m) => [...m[0].matchAll(/<c:v>([^<]*)<\/c:v>/g)]).filter((v) => !v[1]?.trim() || !Number.isFinite(Number(v[1]))).map((v) => v[0]),
];
/** What the format gives as limits: ST_TextFontSize, ST_LineWidth, ST_Angle (an int), ST_FirstSliceAng, ST_AxisUnit, ST_HoleSize. */
const LIMITS: [RegExp, number, number][] = [
	[/\bsz="([^"]*)"/g, 100, 400000],
	[/<a:ln\b[^>]*\bw="([^"]*)"/g, 0, 20116800],
	[/\brot="([^"]*)"/g, -21600000, 21600000],
	[/<c:firstSliceAng val="([^"]*)"/g, 0, 360],
	[/<c:m(?:aj|in)orUnit val="([^"]*)"/g, Number.MIN_VALUE, Number.MAX_VALUE],
	[/<c:holeSize val="([^"]*)"/g, 1, 90],
	[/<c:gapWidth val="([^"]*)"/g, 0, 500],
	[/<a:alpha val="([^"]*)"/g, 0, 100000],
	[/<c:[xywh] val="([^"]*)"/g, 0, 1],
];
const outside = (xml: string): string[] => LIMITS.flatMap(([re, lo, hi]) => [...xml.matchAll(re)].filter((m) => !(Number(m[1]) >= lo && Number(m[1]) <= hi)).map((m) => m[0]));

const SCATTER = [[1, 2], [3, 4]];
const axesOf = (type: string): Rec => (type === "pie" ? {} : type === "scatter" ? { xAxis: {}, yAxis: {} } : { xAxis: { type: "category", data: ["a", "b"] }, yAxis: { type: "value" } });

/** A chart of this type with one setting changed, and whatever has to be there for the setting to show. */
function withSetting(type: string, path: string, v: unknown): Rec {
	const one = (data: unknown[]): Rec => ({ type: type === "area" ? "line" : type, data, ...(type === "area" ? { areaStyle: {} } : {}) });
	const op = JSON.parse(JSON.stringify({ ...axesOf(type), series: type === "pie" ? [one([1, 2])] : type === "scatter" ? [one(SCATTER), one([[1, 5], [3, 6]])] : [one([1, 2]), one([2, 3])] })) as Rec;
	const keys = path.split(".");
	let o = op;
	for (const k of keys.slice(0, -1)) o = (o[k] ??= {}) as Rec;
	o[keys.at(-1) ?? ""] = v;
	if (op.title) (op.title as Rec).text = "T";
	if (op.legend) (op.legend as Rec).show = true;
	for (const a of ["xAxis", "yAxis"]) {
		if (path.startsWith(`${a}.name`)) (op[a] as Rec).name = "N";
		if (path.startsWith(`${a}.minor`)) (op[a] as Rec).minorSplitLine = { ...((op[a] as Rec).minorSplitLine as Rec), show: true };
	}
	for (const s of op.series as Rec[]) {
		if (path.includes(".label.")) s.label = { ...(s.label as Rec), show: true };
		if (path.includes("borderWidth")) s.itemStyle = { ...(s.itemStyle as Rec), borderColor: "#112233" };
	}
	return op;
}
const PATHS = [
	"title.textStyle.fontSize", "legend.textStyle.fontSize", "legend.left", "legend.top", "grid.left", "grid.top",
	...["xAxis", "yAxis"].flatMap((a) => ["axisLabel.fontSize", "nameTextStyle.fontSize", "axisLabel.rotate", "nameRotate", "axisLine.lineStyle.width", "splitLine.lineStyle.width", "minorSplitLine.lineStyle.width", "minorTick.splitNumber", "interval", "min", "max"].map((k) => `${a}.${k}`)),
	"series.0.label.fontSize", "series.1.label.fontSize", "series.0.lineStyle.width", "series.1.lineStyle.width", "series.0.itemStyle.borderWidth", "series.0.areaStyle.opacity",
	"series.0.barWidth", "series.0.startAngle",
];
const pathsOf = (type: string): string[] => PATHS.filter((path) => type !== "pie" || !/Axis|series\.1/.test(path));

describe("X18 every number of a native chart is one the format allows", () => {
	for (const type of ["bar", "line", "area", "scatter", "pie"]) {
		it.each<[unknown]>([["12px"], ["16"], [" 7.5 px "], ["50%"], ["abc"], [""], [true], [{ a: 1 }], [-30], [-1e9], [0.001], [1e9], [1e300]])(`X18 ${type}: %j`, async (v) => {
			const paths = pathsOf(type);
			const options = paths.map((path) => withSetting(type, path, v));
			const hole = { ...options[0], series: [{ type, data: [1, 2], radius: [v, "70%"] }] };
			const xmls = await xmlsOf(type === "pie" ? [...options, hole] : options);
			expect(xmls.flatMap((xml, i) => [...noNumber(xml), ...outside(xml)].map((bad) => `${paths[i] ?? "radius"}: ${bad}`))).toEqual([]);
		});
	}
});

describe("X10 sizes written as text", () => {
	const plot = (type: string, more: Rec): Rec => ({ ...axesOf(type), series: [{ type, name: "S", data: type === "scatter" ? SCATTER : [1, 2] }], ...more });

	it("X10 a size that is a number is written as it is", async () => {
		const xml = await xmlOf(plot("scatter", { xAxis: { axisLabel: { fontSize: 12 } } }));
		expect(noNumber(xml)).toEqual([]);
	});

	it("X10 \"12px\" on the labels of a scatter axis is 12", async () => {
		const xml = await xmlOf(plot("scatter", { xAxis: { axisLabel: { fontSize: "17px" } } }));
		expect(noNumber(xml)).toEqual([]);
		expect(xml).toBe(await xmlOf(plot("scatter", { xAxis: { axisLabel: { fontSize: 17 } } })));
	});

	it("X10 title and legend of a bar chart too", async () => {
		const sized = (title: unknown, legend: unknown): Rec => plot("bar", { title: { text: "T", textStyle: { fontSize: title } }, legend: { textStyle: { fontSize: legend } } });
		const xml = await xmlOf(sized("18px", "13px"));
		expect(noNumber(xml)).toEqual([]);
		expect(xml).toMatch(/sz="1350"/);
		expect(xml).toMatch(/sz="975"/);
		expect(xml).toBe(await xmlOf(sized(18, 13)));
	});

	it("X10 every setting: with the unit it gives the same file as the number", async () => {
		for (const type of ["bar", "line", "area", "scatter", "pie"]) {
			const paths = pathsOf(type);
			const [text, number] = [await xmlsOf(paths.map((path) => withSetting(type, path, "14px"))), await xmlsOf(paths.map((path) => withSetting(type, path, 14)))];
			paths.forEach((path, i) => expect([type, path, text[i]]).toEqual([type, path, number[i]]));
		}
	});

	it("X10 what cannot be read counts as not set", async () => {
		for (const size of ["50%", "1.5em", "large", "", null, true, 0, -5]) {
			expect([size, await xmlOf(plot("bar", { yAxis: { axisLabel: { fontSize: size } } }))]).toEqual([size, await xmlOf(plot("bar", { yAxis: { axisLabel: {} } }))]);
		}
	});
});

/** The points in the caches of the values: index to value. */
async function points(option: Rec, tag = "c:val"): Promise<Record<string, string>[]> {
	const doc = new DOMParser().parseFromString(await xmlOf(option), "application/xml");
	return Array.from(doc.getElementsByTagName(tag)).map((v) =>
		Object.fromEntries(Array.from(v.getElementsByTagName("c:pt")).map((p) => [p.getAttribute("idx") ?? "", p.getElementsByTagName("c:v")[0]?.textContent ?? ""])));
}

describe("X18 values written as text, and true", () => {
	const cat = (type: string, data: unknown[], more: Rec = {}): Rec => ({ xAxis: { type: "category", data: ["a", "b", "c", "d"] }, yAxis: {}, series: [{ type, data, ...more }] });

	it("X18 a slice of \"35%\" is empty, as on the canvas, and keeps its name", async () => {
		const op: Rec = { series: [{ type: "pie", data: [{ name: "a", value: "35%" }, { name: "b", value: 65 }, { name: "c", value: "12px" }, { name: "d", value: " 7 " }] }] };
		expect(noNumber(await xmlOf(op))).toEqual([]);
		expect(await points(op)).toEqual([{ 1: "65", 3: "7" }]);
		expect(await points(op, "c:cat")).toEqual([{ 0: "a", 1: "b", 2: "c", 3: "d" }]);
	});

	it("X18 true is 1 and false is 0", async () => {
		for (const [type, more] of [["bar", {}], ["line", {}], ["line", { areaStyle: {} }], ["pie", {}]] as [string, Rec][]) {
			expect(await points(cat(type, [true, { value: false }, 3, { value: true }], more))).toEqual([{ 0: "1", 1: "0", 2: "3", 3: "1" }]);
		}
		const op: Rec = { xAxis: {}, yAxis: {}, series: [{ type: "scatter", data: [[1, true], [true, 4]] }] };
		expect(nativeChartOk(op)).toBe(true);
		expect(await points(op, "c:yVal")).toEqual([{ 0: "1", 1: "4" }]);
		expect(await points(op, "c:xVal")).toEqual([{ 0: "1", 1: "1" }]);
	});

	it("X18 without end or not a number at all: nothing is written that is no number", async () => {
		for (const type of ["bar", "line", "pie"]) expect(noNumber(await xmlOf(cat(type, [Infinity, NaN, { value: { a: 1 } }, "abc"])))).toEqual([]);
	});
});

describe("X18 labels outside stacked bars", () => {
	const bars = (label: Rec, more: Rec = {}, second: Rec = label): Rec => ({ ...axesOf("bar"), series: [{ type: "bar", data: [1, 2], label, ...more }, { type: "bar", data: [2, 3], label: second, ...more }] });
	const places = async (op: Rec): Promise<string[]> => [...new Set([...(await xmlOf(op)).matchAll(/<c:dLblPos val="(\w+)"/g)].map((m) => m[1] ?? ""))];
	const lost = (op: Rec): string[] => {
		const m = nativeMap(op, exportLabelsFor("en"));
		return m.ok ? m.drop : [m.reason];
	};
	const outsideLabel: Rec = { show: true, position: "outside" };

	it("X18 they go to the end inside, and that is on the list", async () => {
		expect(await places(bars(outsideLabel, { stack: "s" }))).toEqual(["inEnd"]);
		expect(lost(bars(outsideLabel, { stack: "s" }))).toEqual(["labelOutside"]);
	});

	it("X18 the label of a single point too", async () => {
		const op = bars({ show: true, position: "inside" }, { stack: "s" });
		(op.series as Rec[])[1]!.data = [1, { value: 2, label: { position: "outside" } }];
		expect(await places(op)).toEqual(["ctr"]);
		expect(lost(op)).toEqual(["labelPosition", "labelOutside"]);
	});

	it("X18 a series with its labels at the end inside then has the same place", () => {
		expect(lost(bars(outsideLabel, { stack: "s" }, { show: true, position: "insideTop" }))).toEqual(["labelOutside"]);
	});

	it("X18 beside each other they stay outside, and hidden ones are not lost", async () => {
		expect(lost(bars(outsideLabel))).toEqual([]);
		// Without a place PowerPoint puts them there by itself
		expect(await places(bars(outsideLabel))).toEqual([]);
		expect(lost(bars({ show: false, position: "outside" }, { stack: "s" }))).toEqual([]);
		expect(lost({ series: [{ type: "pie", stack: "s", data: [1], label: { show: true, formatter: "{c}", position: "outside" } }] })).toEqual([]);
	});
});

describe("X18 how a number of the option is read", () => {
	it("X18 a setting", () => {
		expect(["12px", "12", 12, " 1.5 PX ", "-3", "+4", ".5", "2.", "1e2"].map(settingNumber)).toEqual([12, 12, 12, 1.5, -3, 4, 0.5, 2, 100]);
		for (const v of ["35%", "2em", "px", "", " ", "1.2.3", "12 px 3", "0x10", "Infinity", "1e999", NaN, Infinity, true, null, undefined, [], [5], {}]) expect([v, settingNumber(v)]).toEqual([v, undefined]);
	});

	it("X18 the ranges", () => {
		expect([0.2, "0.5px", 1, 9.5, 4000, 1e9].map(fontPoints)).toEqual([1, 1, 1, 7.125, 3000, 4000]);
		expect([0, -5, "x"].map(fontPoints)).toEqual([undefined, undefined, undefined]);
		expect([[-1, 2], [undefined, 2], ["3px", 2], [1e9, 2]].map(([v, or]) => lineWidth(v, or as number))).toEqual([0, 2, 3, 1584]);
		expect(lineWidth(1e9, 1, 96 / 72)).toBe(2112);
		expect([90, -45, 360, 765, -400, "30"].map((v) => degrees(v))).toEqual([90, -45, 0, 45, -40, 30]);
		expect([5, "2", 0, -1, "a"].map(axisStep)).toEqual([5, 2, undefined, undefined, undefined]);
	});

	it("X18 a value of the data, as ECharts reads it", () => {
		expect([5, "5", " 7 ", true, false, "1e3", 0, "0"].map(dataNumber)).toEqual([5, 5, 7, 1, 0, 1000, 0, 0]);
		for (const v of ["35%", "12px", "-", "", "abc", null, undefined, NaN, Infinity, {}]) expect([v, dataNumber(v)]).toEqual([v, null]);
	});
});
