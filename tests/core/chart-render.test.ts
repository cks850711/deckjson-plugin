// @vitest-environment happy-dom
// happy-dom over jsdom: it has constructable stylesheets and adoptedStyleSheets, which renderPage uses.
import { getInstanceByDom } from "echarts/dist/echarts.esm.min.mjs";
import { describe, expect, it } from "vitest";
import { byId, deckOf, draw, installFakeCanvas } from "./render-dom";

// R04: a chart whose series is a single object draws like a one-element list. Normalization alone
// is covered in chart-series.test.ts; this draws the deck with renderPage().

installFakeCanvas();

describe("R04 drawing single-object series", () => {
	it("R04 a single-object series draws, and the other elements on the page still render", async () => {
		const deck = deckOf([
			{ id: "t1", type: "text", x: 0, y: 0, w: 200, h: 40, text: "hello" },
			{ id: "c1", type: "chart", x: 10, y: 60, w: 400, h: 300, option: { xAxis: { type: "category", data: ["a", "b", "c"] }, yAxis: { type: "value" }, series: { name: "Sales", type: "bar", data: [3, 5, 8] } } },
			{ id: "s1", type: "shape", shape: "rect", x: 500, y: 0, w: 100, h: 60, fill: "336699" },
		]);
		const { host, result } = await draw(deck, { idPrefix: "r" });
		expect(result.problems).toEqual([]);
		expect(byId(host, "t1")?.textContent).toBe("hello");
		expect(byId(host, "s1")?.querySelector("path")).not.toBeNull();
		const container = byId(host, "c1")?.querySelector<HTMLElement>("[_echarts_instance_]");
		expect(container?.querySelector("canvas")).not.toBeNull();
		const series = getInstanceByDom(container as HTMLElement)?.getOption().series as { name: string; type: string; data: number[] }[];
		expect(series.map((s) => [s.name, s.type, s.data])).toEqual([["Sales", "bar", [3, 5, 8]]]);
	});
});

// With animation off, ECharts fires "finished" synchronously inside setOption(). A listener attached
// after setOption() never hears it, and renderPage() then sits out the whole chart timeout (5 s).
describe("R01 chart without animation", () => {
	it("R01 a chart with animation off resolves without waiting for the chart timeout", async () => {
		const deck = deckOf([
			{ id: "c1", type: "chart", x: 0, y: 0, w: 400, h: 300, option: { animation: false, xAxis: { type: "category", data: ["a", "b"] }, yAxis: { type: "value" }, series: [{ type: "bar", data: [1, 2] }] } },
		]);
		const started = performance.now();
		const { result } = await draw(deck, { idPrefix: "n" });
		expect(result.problems).toEqual([]);
		expect(performance.now() - started).toBeLessThan(2000);
	}, 10000);
});
