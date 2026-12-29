// @vitest-environment happy-dom
import { getInstanceByDom } from "echarts/dist/echarts.esm.min.mjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearPage, renderPage, type RenderResult } from "../../src/core/render";
import { byId, deckOf, installFakeCanvas, mount, type Rec } from "./render-dom";

// K96: renderPage() with `chartPictures` draws each chart once, finished, and leaves a picture.
// What the picture looks like is compared with the live chart in a real browser.

installFakeCanvas();

const PNG = "data:image/png;base64,iVBORw0KGgo=";
const AXES = { xAxis: { type: "category", data: ["a", "b"] }, yAxis: {} };
const bar = (more: Rec = {}): Rec => ({ type: "bar", data: [1, 2], ...more });

/** What each chart was like when its picture was taken. */
let taken: { finished: boolean; size: number[]; option: Rec }[] = [];
beforeEach(() => {
	taken = [];
	/* The element is not in the document yet while its chart is drawn: remember it by ECharts' mark. */
	const marks = vi.spyOn(Element.prototype, "setAttribute");
	vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockImplementation(function (this: HTMLCanvasElement) {
		const last = marks.mock.calls.findLastIndex(([k, v]) => k === "_echarts_instance_" && v !== "");
		const inst = getInstanceByDom(marks.mock.contexts[last] as HTMLElement);
		const zr = inst?.getZr() as unknown as { animation: { isFinished(): boolean } };
		taken.push({ finished: zr.animation.isFinished(), size: [this.width, this.height], option: inst?.getOption() as Rec });
		return PNG;
	});
});
afterEach(() => {
	document.body.replaceChildren();
	vi.restoreAllMocks();
});

const chart = (option: unknown, more: Rec = {}): Rec => ({ id: "c1", type: "chart", x: 0, y: 0, w: 400, h: 300, option, ...more });
async function picture(option: unknown, more: Rec = {}): Promise<{ host: HTMLElement; result: RenderResult }> {
	const host = mount();
	const result = await renderPage(deckOf([chart(option, more)]), 0, host, { idPrefix: "k96", chartPictures: 0.5 });
	return { host, result };
}
const img = (host: HTMLElement) => byId(host, "c1")?.querySelector("img") ?? null;

describe("K96 a chart drawn as a picture", () => {
	it("K96 the picture has the asked resolution and the size of the chart", async () => {
		const { host, result } = await picture({ ...AXES, series: [bar()] });
		expect(result.problems).toEqual([]);
		expect(taken.map((t) => t.size)).toEqual([[200, 150]]);
		expect(img(host)?.getAttribute("src")).toBe(PNG);
		expect([img(host)?.style.width, img(host)?.style.height]).toEqual(["400px", "300px"]);
		expect(byId(host, "c1")?.querySelector("canvas")).toBeNull();
	});

	it("K96 a size that does not come out in whole pixels keeps the scale exact", async () => {
		const { host } = await picture({ ...AXES, series: [bar()] }, { w: 401, h: 303 });
		expect(taken[0]?.size).toEqual([200, 151]);
		expect([img(host)?.style.width, img(host)?.style.height]).toEqual(["400px", "302px"]);
	});

	it.each<[string, Rec]>([
		["a series that switches its animation on", { ...AXES, animation: true, series: [bar({ animation: true })] }],
		["a series that is a single object", { ...AXES, series: bar({ animation: true }) }],
		["baseOption with media", { baseOption: { ...AXES, animation: true, series: [bar()] }, media: [{ option: { animation: true, series: [bar({ animation: true })] } }] }],
		["a timeline", { timeline: { data: ["x", "y"], autoPlay: true }, ...AXES, series: [bar()], options: [{ animation: true, series: [bar({ animation: true })] }, { series: [bar()] }] }],
		["a force layout", { series: [{ type: "graph", layout: "force", data: [{ name: "a" }, { name: "b" }], links: [{ source: "a", target: "b" }] }] }],
		["a gauge that counts up", { series: [{ type: "gauge", data: [{ value: 40 }], detail: { valueAnimation: true } }] }],
	])("K96 taken in its finished state: %s", async (_name, option) => {
		const { host, result } = await picture(option);
		expect(result.problems).toEqual([]);
		expect(taken.map((t) => [t.finished, t.option.animation])).toEqual([[true, false]]);
		expect(img(host)).not.toBeNull();
	});

	it("K96 a force layout is worked out at once, not a step per timer", async () => {
		await picture({ series: [{ type: "graph", layout: "force", force: { repulsion: 80 }, data: [{ name: "a" }, { name: "b" }], links: [{ source: "a", target: "b" }] }] });
		expect((taken[0]?.option.series as Rec[])[0]?.force).toMatchObject({ repulsion: 80, layoutAnimation: false });
	});

	it("K96 a long series is drawn whole, not a part per frame", async () => {
		await picture({ xAxis: {}, yAxis: {}, series: [{ type: "scatter", progressive: 100, progressiveThreshold: 100, data: Array.from({ length: 5000 }, (_, i) => [i, i % 7]) }] });
		expect((taken[0]?.option.series as Rec[])[0]?.progressive).toBe(0);
	});

	it("K96 no timer is left behind, also by a chart that never stops moving", async () => {
		const pending = new Set<unknown>();
		const set = window.setTimeout.bind(window);
		const clear = window.clearTimeout.bind(window);
		vi.spyOn(window, "setTimeout").mockImplementation(((run: () => void, ms?: number) => {
			const id = set(() => {
				pending.delete(id);
				run();
			}, ms);
			pending.add(id);
			return id;
		}) as never);
		vi.spyOn(window, "clearTimeout").mockImplementation(((id: never) => {
			pending.delete(id);
			clear(id);
		}) as never);
		const t0 = performance.now();
		const { host } = await picture({ xAxis: {}, yAxis: {}, series: [{ type: "effectScatter", data: [[1, 2]] }] });
		expect(performance.now() - t0).toBeLessThan(1000);
		expect(img(host)).not.toBeNull();
		expect(pending.size).toBe(0);
	});

	it.each<[string, unknown]>([
		["an axis missing", { xAxis: { type: "category" }, series: [bar()] }],
		["no option", undefined],
		["a missing map", { series: [{ type: "map", map: "nowhere", data: [] }] }],
	])("K96 an option ECharts refuses draws what the live chart draws: %s", async (_name, option) => {
		const alive = mount();
		const live = await renderPage(deckOf([chart(option)]), 0, alive, { idPrefix: "k96" });
		const { host, result } = await picture(option);
		expect(byId(host, "c1")?.textContent).toBe(byId(alive, "c1")?.textContent);
		expect(result.problems).toEqual(live.problems);
		expect(Array.from(host.querySelectorAll<HTMLElement>("[_echarts_instance_]")).filter((n) => getInstanceByDom(n))).toEqual([]);
		clearPage(alive);
	}, 10000);

	describe("K96 images inside the chart", () => {
		const SYMBOL = "data:image/png;base64,c3ltYm9s";
		const option = { ...AXES, series: [{ type: "scatter", symbol: `image://${SYMBOL}`, data: [1, 2] }] };
		let load: (() => void)[] = [];
		beforeEach(() => {
			load = [];
			vi.spyOn(window, "Image").mockImplementation(function () {
				const made = document.createElement("img");
				Object.defineProperty(made, "src", { get: () => "", set: () => void load.push(() => void made.onload?.(new Event("load"))) });
				return made;
			});
		});

		it("K96 the picture is taken once they have loaded", async () => {
			const host = mount();
			const drawn = renderPage(deckOf([chart(option)]), 0, host, { idPrefix: "k96", chartPictures: 0.5 });
			await new Promise((r) => setTimeout(r, 30));
			expect(taken).toEqual([]);
			for (const go of load) go();
			await drawn;
			expect(taken).toHaveLength(1);
			expect(img(host)).not.toBeNull();
		});

		it("K96 a page cleared meanwhile takes no picture and keeps no chart", async () => {
			const host = mount();
			const drawn = renderPage(deckOf([chart(option)]), 0, host, { idPrefix: "k96", chartPictures: 0.5 });
			const at = byId(host, "c1")?.querySelector<HTMLElement>("[_echarts_instance_]") as HTMLElement;
			expect(getInstanceByDom(at)).toBeDefined();
			clearPage(host);
			expect(getInstanceByDom(at)).toBeUndefined();
			for (const go of load) go();
			expect((await drawn).problems).toEqual([]);
			expect(taken).toEqual([]);
		});
	});
});
