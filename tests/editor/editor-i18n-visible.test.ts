// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { chartDeck, click, role, settle, openChart } from "./chart-helpers";
import { cleanUp, open as openDeck, type Harness, type Rec } from "./deck-helpers";
import { tick } from "./format-helpers";

cleanUp();

/* I01: what a person can see or hover in the English interface has no Chinese, and the same cases in the
 * Chinese interface are Chinese. "Seen" is every text node, every title, aria-label, placeholder and alt
 * attribute, and every <option> label under the editor's root. The deck's own content is English on
 * purpose, so any Chinese found comes from the interface. */

const HAN = /[㐀-鿿]/;
const SRC = join(import.meta.dirname, "../..");

function seen(root: Element): string[] {
	const out: string[] = [];
	const walk = (n: Node): void => {
		if (n.nodeType === 3) {
			const t = (n.textContent ?? "").trim();
			if (t) out.push(t);
			return;
		}
		if (n.nodeType !== 1) return;
		const el = n as Element;
		if (el.tagName === "STYLE" || el.tagName === "SCRIPT") return;
		for (const a of ["title", "aria-label", "placeholder", "alt"]) {
			const v = el.getAttribute(a);
			if (v) out.push(`[${a}] ${v}`);
		}
		for (const c of Array.from(el.childNodes)) walk(c);
	};
	walk(root);
	return out;
}
const chinese = (root: Element): string[] => seen(root).filter((s) => HAN.test(s));

const link = { url: "https://example.com/a", tooltip: "Open it" };
const SAMPLE: readonly Rec[] = [
	{ id: "tx", type: "text", x: 40, y: 40, w: 300, h: 40, link, paras: [{ runs: [{ text: "Hello", link: { url: "https://example.com/b" } }, { text: " jump", link: { slide: 2 } }] }] },
	{ id: "tx2", type: "text", groupId: "G", x: 400, y: 40, w: 300, h: 40, link: { slide: 2, tooltip: "Next page" }, paras: [{ runs: [{ text: "" }] }] },
	{ id: "sh", type: "shape", shape: "rect", groupId: "G", x: 40, y: 100, w: 100, h: 60, link },
	{ id: "ln", type: "shape", shape: "line", locked: true, x: 40, y: 200, w: 200, h: 0, lineColor: "333333", linePt: 2 },
	{ id: "el", type: "shape", shape: "ellipse", hidden: true, x: 200, y: 100, w: 100, h: 60 },
	{ id: "im", type: "image", x: 400, y: 100, w: 120, h: 80, natW: 400, natH: 400, dataUrl: "data:image/png;base64,AAAA", link },
	{ id: "tb", type: "table", x: 40, y: 300, colW: [60, 60], rowH: [24, 24], cells: [[{ text: "a", runs: [{ text: "a", link: { url: "https://example.com/c" } }] }, { text: "b" }], [{ text: "c" }, { text: "d" }]] },
	{ id: "ch", type: "chart", x: 300, y: 300, w: 300, h: 200, option: { animation: false, series: [{ type: "pie", data: [{ name: "Red", value: 3 }] }] } },
	{ id: "v1", type: "video", mode: "online", embed: "https://www.youtube.com/embed/aqz-KE-bpKQ", x: 700, y: 100, w: 240, h: 135 },
	{ id: "v2", type: "video", mode: "local", src: { name: "clip.mp4", durationSec: 75, natW: 640, natH: 480 }, x: 700, y: 300, w: 200, h: 150 },
];
const sampleDeck = (): Rec => ({
	format: "deckjson",
	version: 1,
	title: "i18n",
	lang: "zh-TW",
	stage: { w: 1280, h: 720 },
	pages: [
		{ id: "p1", name: "Intro", section: "Part one", elements: SAMPLE.map((e) => structuredClone(e)) },
		{ id: "p2", skip: true, elements: [] },
		{ id: "p3", elements: [] },
		{ id: "p4", skip: true, name: "Backup", section: "Part two", elements: [{ id: "x", type: "text", x: 10, y: 10, w: 100, h: 30, paras: [{ runs: [{ text: "x" }] }] }] },
	],
});

async function openSample(lang: string): Promise<Harness> {
	return openDeck({ deck: sampleDeck(), lang });
}

const pagesList = (h: Harness): HTMLElement => (role(h.root, "add-page") as HTMLElement).parentElement as HTMLElement;

describe("I01 the page list", () => {
	it("I01 the English page list, with empty, skipped, unnamed and sectioned pages, has no Chinese", async () => {
		const h = await openSample("en");
		const list = pagesList(h);
		const words = seen(list);
		expect(words.filter((w) => w === "Hidden")).toHaveLength(2);
		expect(words).toContain("Slide 3");
		expect(words.some((w) => w.startsWith("[title] Section") && w.includes("starts at slide"))).toBe(true);
		expect(chinese(list)).toEqual([]);
	});

	it("I01 the same page list in Chinese says 不放映 and 頁 3", async () => {
		const h = await openSample("zh");
		const words = seen(pagesList(h));
		expect(words).toContain("不放映");
		expect(words.some((w) => w.startsWith("頁 3"))).toBe(true);
	});
});

describe("I01 the layer panel", () => {
	it("I01 every type of element has an English layer name and no Chinese appears in the panel", async () => {
		const h = await openSample("en");
		click(role(h.root, "layers-toggle"));
		await tick();
		const panel = role(h.root, "layers-panel") as HTMLElement;
		const names = Array.from(panel.querySelectorAll('[data-role="layer-name"]')).map((n) => n.textContent ?? "");
		expect(names.length).toBe(SAMPLE.length);
		expect(chinese(panel)).toEqual([]);
		for (const n of names) expect(n).toMatch(/^[\x20-\x7e⧉]+$/);
	});

	it("I01 the same layers in Chinese are named in Chinese", async () => {
		const h = await openSample("zh");
		click(role(h.root, "layers-toggle"));
		await tick();
		const names = Array.from((role(h.root, "layers-panel") as HTMLElement).querySelectorAll('[data-role="layer-name"]')).map((n) => n.textContent ?? "");
		expect(names).toContain("表格");
		expect(names).toContain("圖表");
		expect(names).toContain("影片");
		expect(names).toContain("圖片");
		expect(names).toContain("橢圓");
	});
});

describe("I01 hyperlink hints on the canvas", () => {
	it("I01 an element's and a run's hyperlink hint is English in the English interface", async () => {
		const h = await openSample("en");
		const slide = role(h.root, "slide") as HTMLElement;
		const hints = Array.from(slide.querySelectorAll("[title]")).map((n) => n.getAttribute("title") ?? "");
		expect(hints.some((t) => t.includes("Hyperlink: https://example.com/a"))).toBe(true);
		expect(hints.some((t) => t.includes("slide 2 of this deck"))).toBe(true);
		expect(hints.some((t) => t.includes("tooltip: Open it"))).toBe(true);
		expect(hints.filter((t) => HAN.test(t))).toEqual([]);
		expect(chinese(slide)).toEqual([]);
	});

	it("I01 the same hints in Chinese are Chinese", async () => {
		const h = await openSample("zh");
		const slide = role(h.root, "slide") as HTMLElement;
		const hints = Array.from(slide.querySelectorAll("[title]")).map((n) => n.getAttribute("title") ?? "");
		expect(hints.some((t) => t.includes("超連結：https://example.com/a"))).toBe(true);
		expect(hints.some((t) => t.includes("本簡報第 2 頁"))).toBe(true);
	});
});

/* Charts of kinds the shared chart deck does not have, so every branch of the form that builds its
 * texts while it runs (stack names, item numbers, series rows, hints about what the panel does not cover) is drawn. */
const cat = { type: "category", data: ["a", "b", "c"] };
const val = { type: "value" };
const kinds: Record<string, Rec> = {
	stacked: { xAxis: cat, yAxis: val, legend: { show: true }, series: [{ type: "bar", name: "A", stack: "s", data: [1, 2, 3], label: { show: true } }, { type: "bar", name: "B", stack: "s", data: [2, 1, 1] }, { type: "line", data: [1, 1, 1], smooth: true, areaStyle: {} }] },
	dual: { xAxis: cat, yAxis: [val, { type: "value", position: "right" }], title: { text: "T", left: "center" }, series: [{ type: "bar", data: [1, 2, 3] }, { type: "line", yAxisIndex: 1, data: [3, 2, 1] }] },
	horizontal: { xAxis: val, yAxis: cat, series: [{ type: "bar", name: "H", data: [1, 2, 3], itemStyle: { borderRadius: 4 } }] },
	scatter: { xAxis: val, yAxis: val, series: [{ type: "scatter", data: [[1, 2], [2, 3]] }] },
	radar: { radar: { indicator: [{ name: "a", max: 5 }, { name: "b", max: 5 }] }, series: [{ type: "radar", data: [{ value: [1, 2], name: "R" }] }] },
	gauge: { series: [{ type: "gauge", data: [{ value: 40 }] }] },
	funnel: { series: [{ type: "funnel", data: [{ name: "x", value: 9 }, { name: "y", value: 4 }] }] },
	heat: { xAxis: cat, yAxis: cat, visualMap: { min: 0, max: 5 }, series: [{ type: "heatmap", data: [[0, 0, 1]] }] },
	donut: { legend: {}, series: [{ type: "pie", radius: ["40%", "70%"], label: { show: true, position: "inside" }, data: [{ name: "Red", value: 3 }, { name: "Blue", value: 7 }] }] },
	marks: { xAxis: cat, yAxis: val, grid: { show: true }, series: [{ type: "line", name: "M", data: [1, 2, 3], markPoint: { data: [{ type: "max" }] }, markLine: { data: [{ type: "average" }] }, lineStyle: { type: "dashed" }, symbol: "none" }] },
	dataZoom: { xAxis: cat, yAxis: val, dataZoom: [{ type: "slider" }], series: [] },
};

describe("I01 the chart window", () => {
	const ids = ["c1", "c2", "c3", "n1", "n3", "n5", "d1", "n6", "m1"];

	async function chartHarness(lang: string): Promise<Harness> {
		return openDeck({ deck: chartDeck(), lang });
	}

	it("I01 for every kind of chart the English window (visual page, option JSON page and every dropdown) has no Chinese", async () => {
		const h = await chartHarness("en");
		const bad: string[] = [];
		let selects = 0;
		let options = 0;
		for (const id of ids) {
			await openChart(h, id);
			const win = role(h.root, "chart-modal") as HTMLElement;
			expect(win.hidden).toBe(false);
			for (const tab of ["vis", "json"]) {
				click(role(h.root, "chart-tab", ["data-tab", tab]));
				await settle(h);
				bad.push(...chinese(win).map((s) => `${id}/${tab}: ${s}`));
			}
			click(role(h.root, "chart-tab", ["data-tab", "vis"]));
			await settle(h);
			const sel = Array.from(win.querySelectorAll("select"));
			selects += sel.length;
			options += win.querySelectorAll("option").length;
			click(role(h.root, "chart-close"));
		}
		expect(bad).toEqual([]);
		expect(selects).toBeGreaterThan(8);
		expect(options).toBeGreaterThan(20);
	});

	it("I01 charts of other kinds (stacked, two axes, horizontal, scatter, radar, gauge, funnel, heat map, donut, marks) have no Chinese either", async () => {
		const deck = { format: "deckjson", version: 1, lang: "zh-TW", stage: { w: 1280, h: 720 }, pages: [{ id: "p1", elements: Object.entries(kinds).map(([id, option]) => ({ id, type: "chart", x: 10, y: 10, w: 300, h: 200, option: { animation: false, ...option } })) }] };
		const h = await openDeck({ deck, lang: "en" });
		const bad: string[] = [];
		/* Different charts draw different forms: if every window had the same fields the loop would be testing one page. */
		const counts = new Set<string>();
		for (const id of Object.keys(kinds)) {
			await openChart(h, id);
			const win = role(h.root, "chart-modal") as HTMLElement;
			bad.push(...chinese(win).map((s) => `${id}: ${s}`));
			click(role(h.root, "chart-close"));
			counts.add(String(win.querySelectorAll('[data-role="chart-field"]').length));
		}
		expect(bad).toEqual([]);
		expect(counts.size).toBeGreaterThan(1);
	});

	it("I01 the same window in Chinese shows Chinese section titles and dropdown labels", async () => {
		const h = await chartHarness("zh");
		await openChart(h, "c1");
		const win = role(h.root, "chart-modal") as HTMLElement;
		const words = seen(win);
		expect(words).toContain("圖種");
		expect(words).toContain("標題");
		expect(words).toContain("實線");
	});

	it("I01 the pie, the native chart and the empty chart are covered (their dropdowns differ)", async () => {
		const h = await chartHarness("en");
		const labels = new Set<string>();
		for (const id of ["c3", "n1", "n6"]) {
			await openChart(h, id);
			for (const o of Array.from((role(h.root, "chart-modal") as HTMLElement).querySelectorAll("option"))) labels.add(o.textContent ?? "");
			click(role(h.root, "chart-close"));
		}
		expect(labels.size).toBeGreaterThan(5);
		expect(Array.from(labels).filter((l) => HAN.test(l))).toEqual([]);
	});
});

describe("I01 stylesheets", () => {
	it("I01 no stylesheet writes Chinese into a pseudo-element's content or an attribute", () => {
		for (const file of ["styles.css", "src/editor/editor.css"]) {
			const css = readFileSync(join(SRC, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
			const bad = css.match(/content\s*:[^;}]*[㐀-鿿][^;}]*/g) ?? [];
			expect(bad, file).toEqual([]);
			expect(HAN.test(css), `${file} has Chinese outside comments`).toBe(false);
		}
	});
});
