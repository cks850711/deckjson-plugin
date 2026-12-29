// @vitest-environment happy-dom
import { Window as HappyWindow } from "happy-dom";
import { getInstanceByDom } from "echarts/dist/echarts.esm.min.mjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";
import { followWindow } from "../../src/editor/follow-window";
import { installFakeCanvas } from "../core/render-dom";

// K96: thumbnails show charts as still pictures. A live chart in every thumbnail plays its opening
// animation (about a second each, one after the other) and keeps its canvases for as long as the
// deck is open. How the pictures look is measured in a real browser; happy-dom draws nothing.

installFakeCanvas();

const PNG = "data:image/png;base64,iVBORw0KGgo=";
type Rec = Record<string, unknown>;

const bars = (n: number): Rec => ({ xAxis: { type: "category", data: ["a", "b"] }, yAxis: {}, series: [{ type: "bar", data: [n, n + 1] }] });
const chart = (id: string, option: unknown): Rec => ({ id, type: "chart", x: 10, y: 10, w: 400, h: 300, option });
const deckOf = (options: unknown[], extra: Rec = {}): Rec => ({ format: "deckjson", version: 1, lang: "zh-TW", ...extra, pages: options.map((o, i) => ({ id: `p${i + 1}`, elements: [chart(`c${i + 1}`, o)] })) });
const pagesOf = (n: number): Rec => deckOf(Array.from({ length: n }, (_, i) => bars(i)));

const opened: EditorInstance[] = [];
beforeEach(() => {
	vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue(PNG);
});
afterEach(() => {
	for (const ed of opened.splice(0)) ed.destroy();
	document.body.replaceChildren();
	vi.restoreAllMocks();
});

async function open(deck: unknown): Promise<{ ed: EditorInstance; root: HTMLDivElement }> {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const ed = await mount(root, { deck, lang: "zh", idPrefix: "t", zoom: 1 });
	opened.push(ed);
	return { ed, root };
}

const hosts = (root: Element) => Array.from(root.querySelectorAll<HTMLElement>(".dje-thumb-host"));
const slides = (root: Element) => hosts(root).map((h) => h.firstElementChild);
const pictures = (root: Element) => hosts(root).map((h) => h.querySelector("img")?.getAttribute("src") ?? null);
const live = (at: Element) => Array.from(at.querySelectorAll<HTMLElement>("[_echarts_instance_]")).filter((n) => getInstanceByDom(n));
const onSlide = (root: Element) => root.querySelector('.el[data-id="c1"]') as HTMLElement;

async function timed(work: Promise<void>): Promise<number> {
	const t0 = performance.now();
	await work;
	return performance.now() - t0;
}

describe("K96 charts in the thumbnails", () => {
	it("K96 ten pages of charts are drawn without waiting for one opening animation, and so they are after a move", async () => {
		const { ed, root } = await open(pagesOf(10));
		expect(await timed(ed.thumbsSettled())).toBeLessThan(900);
		expect(pictures(root)).toEqual(Array(10).fill(PNG));
		const before = slides(root);
		ed.deck.pages.unshift(...ed.deck.pages.splice(9, 1));
		await ed.render();
		expect(await timed(ed.thumbsSettled())).toBeLessThan(900);
		expect(pictures(root)).toEqual(Array(10).fill(PNG));
		for (const s of slides(root)) expect(before).not.toContain(s);
	}, 30000);

	it("K96 no live chart stays in a thumbnail; the slide keeps its own", async () => {
		const { ed, root } = await open(pagesOf(2));
		await ed.thumbsSettled();
		for (const h of hosts(root)) {
			expect(live(h)).toEqual([]);
			expect(h.querySelector("canvas")).toBeNull();
		}
		expect(live(onSlide(root))).toHaveLength(1);
		expect(onSlide(root).querySelector("canvas")).not.toBeNull();
		expect(onSlide(root).querySelector("img")).toBeNull();
	}, 30000);

	it("K96 the slide's chart still plays its animation, and the deck's option is left as it is", async () => {
		const { ed, root } = await open(pagesOf(1));
		await ed.thumbsSettled();
		const inst = getInstanceByDom(live(onSlide(root))[0] as HTMLElement);
		expect((inst?.getOption() as Rec).animation).not.toBe(false);
		expect((ed.deck.pages[0]?.elements[0] as unknown as Rec).option).toEqual(bars(0));
	}, 30000);

	it("K96 only the page whose chart changed is drawn again", async () => {
		const { ed, root } = await open(pagesOf(3));
		await ed.thumbsSettled();
		const before = slides(root);
		(ed.deck.pages[1]?.elements[0] as unknown as Rec).option = bars(50);
		await ed.render();
		await ed.thumbsSettled();
		const after = slides(root);
		expect(after[0]).toBe(before[0]);
		expect(after[1]).not.toBe(before[1]);
		expect(after[2]).toBe(before[2]);
	}, 30000);

	it("K96 charts on the master are pictures too", async () => {
		const { ed, root } = await open({ ...pagesOf(2), master: { on: true, elements: [chart("m1", bars(3))] } });
		await ed.thumbsSettled();
		for (const h of hosts(root)) {
			expect(h.querySelectorAll("img")).toHaveLength(2);
			expect(live(h)).toEqual([]);
		}
	}, 30000);

	it("K96 a chart ECharts refuses shows the same words as on the slide", async () => {
		const bad = { xAxis: { type: "category" }, series: [{ type: "bar", data: [1] }] };
		const { ed, root } = await open(deckOf([bad]));
		await ed.thumbsSettled();
		const words = onSlide(root).textContent;
		expect(words).not.toBe("");
		expect(hosts(root)[0]?.querySelector(".el")?.textContent).toBe(words);
		expect(hosts(root)[0]?.querySelector("img")).toBeNull();
		expect(live(hosts(root)[0] as Element)).toEqual([]);
	}, 30000);

	it("K96 the thumbnails are drawn one at a time, with a turn for the page in between", async () => {
		const { ed, root } = await open({ ...pagesOf(0), pages: Array.from({ length: 12 }, (_, i) => ({ id: `p${i}`, elements: [] })) });
		const seen: number[] = [];
		let on = true;
		const look = (): void => {
			seen.push(slides(root).filter(Boolean).length);
			if (on) setTimeout(look, 0);
		};
		look();
		await ed.thumbsSettled();
		on = false;
		seen.push(slides(root).filter(Boolean).length);
		expect(seen.at(-1)).toBe(12);
		expect(Math.max(...seen.map((n, i) => n - (seen[i - 1] ?? 0)))).toBeLessThanOrEqual(2);
	}, 30000);

	it("K96 the rest are still drawn when the window that was drawing them goes away", async () => {
		const popout = new HappyWindow() as unknown as Window & typeof globalThis;
		const root = popout.document.body.appendChild(popout.document.createElement("div"));
		const ed = await mount(root, { deck: { ...pagesOf(0), pages: Array.from({ length: 6 }, (_, i) => ({ id: `p${i}`, elements: [] })) }, lang: "zh", idPrefix: "t", zoom: 1 });
		opened.push(ed);
		/* A window that closes runs none of its timers. */
		(popout as unknown as Rec).setTimeout = () => 0;
		const settled = ed.thumbsSettled();
		await new Promise((r) => setTimeout(r, 50));
		expect(slides(root).filter(Boolean).length).toBeLessThan(6);
		document.body.appendChild(root);
		followWindow(ed);
		await settled;
		expect(slides(root).filter(Boolean)).toHaveLength(6);
	}, 30000);
});
