// @vitest-environment happy-dom
/* X15: what is written for the points of lines, the lines of areas and the labels of pies stays out of every other
 * chart. The sums are those of the chart parts as the export wrote them before either was there (at 8de77da).
 * A change to bars or scatter charts that is meant changes them: look at the part, then take the new sum. */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { chart, deckOf, exportZip, page, type Rec } from "./export-zip-helpers";

const cat = { type: "category", data: ["a", "b", "c"], name: "Month" };
const bars = (more: Rec = {}): Rec[] => ["Item 1", "Item 2"].map((name, i) => ({ name, type: "bar", data: [1 + i, { value: 5, label: { show: false } }, "-"], ...more }));
const base: Rec = { title: { text: "Title" }, legend: { bottom: 0 } };
/* Settings that only mean something for lines, areas and pies are in there on purpose. */
const stray: Rec = { symbol: "diamond", symbolSize: 20, lineStyle: { width: 6 }, label: { show: true, formatter: "{b}: {c}", fontSize: 14 } };

const CHARTS: Readonly<Record<string, readonly [Rec, string]>> = {
	column: [{ ...base, xAxis: cat, yAxis: { name: "Count" }, series: bars(stray) }, "0b3a41f4c5ef15d2"],
	"stacked, lying, with borders": [{ ...base, yAxis: cat, xAxis: {}, series: bars({ stack: "s", itemStyle: { borderColor: "#112233", borderWidth: 2 } }) }, "a0ce82582d7a0162"],
	"minor grid lines": [{ ...base, xAxis: cat, yAxis: { interval: 2, minorSplitLine: { show: true } }, series: bars() }, "4b0c061aec8f0537"],
	scatter: [{ ...base, xAxis: {}, yAxis: {}, series: [{ name: "Item 1", type: "scatter", data: [[1, 2], [3, 4]], ...stray }, { name: "Item 2", type: "scatter", data: [[2, 5]] }] }, "0c8c779fe1fd87bc"],
};

describe("X15 charts without lines, areas or slices", () => {
	it.each(Object.entries(CHARTS))("X15 %s: the chart part is the same, byte for byte", async (_name, [option, sum]) => {
		const { zip, problems } = await exportZip(deckOf([page("p1", [chart("c", option, { native: true })])]));
		expect(problems).toEqual([]);
		const part = (await zip.file(/^ppt\/charts\/chart\d+\.xml$/)[0]?.async("string")) ?? "";
		expect(part).toContain("<c:ser>");
		expect(createHash("sha256").update(part).digest("hex").slice(0, 16)).toBe(sum);
	});
});
