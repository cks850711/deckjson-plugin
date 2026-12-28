/* X20: which settings are on the list of what a native chart cannot keep, and which are not. */
import { describe, expect, it } from "vitest";
import { exportLabelsFor } from "../../src/core/export/labels";
import { nativeMap } from "../../src/core/export/native-chart";
import { sampleChart } from "../../src/core/model/chart";

type Rec = Record<string, unknown>;
const lost = (option: Rec): string[] => {
	const m = nativeMap(option, exportLabelsFor("en"));
	return m.ok ? [...m.drop].sort() : [`not native: ${m.reason}`];
};
const cat = { type: "category", data: ["a", "b"] };
const chart = (type: string, s: Rec = {}, op: Rec = {}): Rec => ({ xAxis: cat, yAxis: {}, series: [{ type, data: [1, 2], ...s }], ...op });
const bar = (s: Rec = {}, op: Rec = {}): Rec => chart("bar", s, op);
const line = (s: Rec = {}, op: Rec = {}): Rec => chart("line", s, op);
const pie = (s: Rec = {}, op: Rec = {}): Rec => ({ series: [{ type: "pie", data: [{ name: "a", value: 1 }], label: { show: true, formatter: "{c}" }, ...s }], ...op });

describe("X20 what is on the list", () => {
	it.each<[string, Rec, string[]]>([
		["the chart a new element starts with", sampleChart(["1", "2", "3", "4"]), []],
		["plain settings that are kept", bar({ itemStyle: { color: "#112233", borderColor: "#445566", borderWidth: 2 }, label: { show: true, color: "#000000" }, barWidth: "50%" }, { title: { text: "T", left: "center" }, legend: { bottom: 0 }, backgroundColor: "transparent" }), []],
		["an area with its opacity", line({ areaStyle: { opacity: 0.3 } }), []],
		["a pie that shows its values", pie(), []],
		["points of a line with a shape and size of their own", line({ symbol: "rect", symbolSize: 12 }), []],
		["a pie with its names", pie({ label: undefined }), []],
		["a pie with names and percentages", pie({ label: { formatter: "{b}: {d}%" } }), []],
		["a pie without labels", pie({ label: { show: false } }), []],
	])("X20 nothing for %s", (_what, option, want) => {
		expect(lost(option)).toEqual(want);
	});

	it.each<[string, Rec, string[]]>([
		["a color that runs", bar({ itemStyle: { color: { type: "linear", colorStops: [] } } }), ["gradient"]],
		["a color written with a name or as rgba", bar({ itemStyle: { color: "rgba(1,2,3,0.5)" } }), ["colorForm"]],
		["the palette of the chart", bar({}, { color: ["#112233"] }), ["palette"]],
		["bars with a width in px", bar({ barWidth: 20 }), ["barWidth"]],
		["the space between bars", bar({ barGap: "10%" }), ["barGap"]],
		["a background behind bars", bar({ showBackground: true }), ["barBackground"]],
		["shadow and opacity", bar({ itemStyle: { shadowBlur: 5, opacity: 0.5 } }), ["opacity", "shadow"]],
		["round corners", bar({ itemStyle: { borderRadius: [4, 4, 0, 0] } }), ["barRadius"]],
		["a dashed line in steps", line({ lineStyle: { type: "dashed" }, step: "end" }), ["lineType", "step"]],
		["shape and size of the points", line({ symbol: "pin", symbolSize: 200 }), ["symbolShape", "symbolSize"]],
		["the line of an area", line({ areaStyle: {}, lineStyle: { width: 3 } }), ["areaLine"]],
		["areas beside lines", { ...line(), series: [{ type: "line", data: [1, 2], areaStyle: {} }, { type: "line", data: [1, 2] }] }, ["areaMixed"]],
		["a second axis", { ...bar(), yAxis: [{}, {}], series: [{ type: "bar", data: [1, 2] }, { type: "bar", data: [1, 2], yAxisIndex: 1 }] }, ["secondAxis"]],
		["the settings of an axis in a list", bar({}, { yAxis: [{ name: "n", min: 0 }] }), ["axisList"]],
		["an axis that is hidden, on the far side, logarithmic", bar({}, { yAxis: { show: false, position: "right", type: "log" } }), ["axisHidden", "axisPosition", "axisType"]],
		["texts of the axis labels and minor ticks", bar({}, { yAxis: { axisLabel: { formatter: "{value} %" }, minorTick: { show: true } } }), ["axisFormatter", "minorTick"]],
		["title at a side, with a second line", bar({}, { title: { text: "T", subtext: "S" } }), ["subtitle", "titlePosition"]],
		["a legend with only a left or right", bar({}, { legend: { left: 5 } }), ["legendPosition"]],
		["the text size of the whole chart", bar({}, { textStyle: { fontSize: 20 } }), ["textSize"]],
		["a text on a pie with more than a native label can say", pie({ label: { formatter: "{b} ({d}%)" } }), ["pieLabel"]],
		["a rose", pie({ roseType: "radius" }), ["roseType"]],
		["what only a pointer shows", bar({ emphasis: { focus: "series" } }, { tooltip: { trigger: "axis" } }), ["emphasis", "tooltip"]],
		["data of a dataset", bar({}, { dataset: { source: [] } }), ["dataset"]],
	])("X20 %s", (_what, option, want) => {
		expect(lost(option)).toEqual(want);
	});

	it("X20 what the option switches off is not lost", () => {
		expect(lost(bar({ label: { show: false, formatter: "{b}" }, itemStyle: { borderRadius: [0, 0, 0, 0], opacity: 1 } }, { tooltip: { show: false } }))).toEqual([]);
		expect(lost(line({ symbol: "none", symbolSize: 12 }))).toEqual([]);
		expect(lost(line({ showSymbol: false, symbol: "rect" }))).toEqual([]);
	});
});
