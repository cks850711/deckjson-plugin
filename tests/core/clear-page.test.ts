// @vitest-environment happy-dom
import { getInstanceByDom } from "echarts/dist/echarts.esm.min.mjs";
import { describe, expect, it } from "vitest";
import { clearPage, renderPage } from "../../src/core/render";
import { byId, deckOf, installFakeCanvas, mount } from "./render-dom";

// E05: an embed that goes away (its note closes, the plugin unloads) must not leave chart
// instances behind; a live instance keeps its listeners and, while animating, its frame loop.

installFakeCanvas();

const CHART = { id: "c1", type: "chart", x: 0, y: 0, w: 400, h: 300, option: { animation: false, xAxis: { type: "category", data: ["a"] }, yAxis: { type: "value" }, series: [{ type: "bar", data: [1] }] } };

describe("E05 clearing a drawn page", () => {
	it("E05 clearPage disposes the page's charts and empties the host", async () => {
		const host = mount();
		await renderPage(deckOf([CHART]), 0, host, { idPrefix: "e05" });
		const container = byId(host, "c1")?.querySelector<HTMLElement>("[_echarts_instance_]") as HTMLElement;
		const chart = getInstanceByDom(container);
		expect(chart).toBeDefined();
		// isDisposed() is undefined, not false, until the chart is disposed
		expect(chart?.isDisposed()).toBeFalsy();
		clearPage(host);
		expect(chart?.isDisposed()).toBe(true);
		expect(host.childNodes.length).toBe(0);
	});

	it("E05 clearPage on a host that was never drawn, or twice, does nothing harmful", async () => {
		const host = mount();
		expect(() => clearPage(host)).not.toThrow();
		await renderPage(deckOf([CHART]), 0, host, { idPrefix: "e05b" });
		clearPage(host);
		expect(() => clearPage(host)).not.toThrow();
	});
});
