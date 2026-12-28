// @vitest-environment happy-dom
/* A chart the canvas cannot draw, with minor grid lines, a legend and dataZoom inside: the chart that was made to ask
 * for the interval then throws once more while it is disposed. That is no error of the export. */
import { init } from "echarts/dist/echarts.esm.min.mjs";
import { expect, it, vi } from "vitest";
import { nativeMap } from "../../src/core/export/native-chart";
import { exportLabelsFor } from "../../src/core/export/labels";
import { chart, deckOf, exportZip, page, type Rec } from "./export-zip-helpers";

vi.mock("echarts/dist/echarts.esm.min.mjs", async (original) => {
	const real = await original<typeof import("echarts/dist/echarts.esm.min.mjs")>();
	return { ...real, init: vi.fn(real.init) };
});

const option: Rec = { xAxis: { type: "category", data: ["a", "b", "c"] }, yAxis: { minorSplitLine: { show: true } }, legend: {}, dataZoom: [{ type: "inside" }], series: [{ type: "line", name: "s", data: [1, 2, 3], symbol: "constructor" }] };
it("nativeMap does not throw when the chart it asks cannot be disposed", () => { expect(() => nativeMap(option, exportLabelsFor("en"))).not.toThrow(); });
it("a chart that cannot be disposed is still written as a native chart", async () => {
	const { zip, problems } = await exportZip(deckOf([page("p1", [chart("c", option, { native: true })])]));
	expect([zip.file(/^ppt\/charts\/chart\d+\.xml$/).length, problems]).toEqual([1, []]);
});
it("a chart that cannot be disposed leaves no timer behind", () => {
	const made = vi.mocked(init);
	made.mockClear();
	nativeMap(option, exportLabelsFor("en"));
	expect(made).toHaveBeenCalledTimes(1);
	const chartMade = made.mock.results[0]?.value as { getZr(): { animation: { _running: boolean } } };
	expect(chartMade.getZr().animation?._running ?? false).toBe(false);
});
