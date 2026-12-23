// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";
import { HELP_LANGS, helpContent } from "../../src/editor/help/content";
import { cleanUp, deck, enter, fireResize, open, press, role, sizeArea, slideOf, tick, zoomInput } from "./view-helpers";

/* K49: a zoom slider in the bar under the canvas, 100% in its middle. The test environment computes no
 * layout, so the slider is given a place: 116 px wide at x 0, which with its 16 px thumb puts place p of
 * 200 at x = 8 + p / 2. */

cleanUp();

const slider = (root: Element): HTMLInputElement => role<HTMLInputElement>(root, "zoom-slider") as HTMLInputElement;
const xOf = (place: number): number => 8 + place / 2;

function place(root: Element): HTMLInputElement {
	const s = slider(root);
	s.getBoundingClientRect = () => ({ left: 0, top: 0, width: 116, height: 20, right: 116, bottom: 20, x: 0, y: 0, toJSON: () => ({}) });
	return s;
}

const pointer = (target: Element, type: string, x: number, init: PointerEventInit = {}): PointerEvent => {
	const e = new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, button: 0, clientX: x, clientY: 10, ...init });
	target.dispatchEvent(e);
	return e;
};

/** A press at one place of the slider and a release there. */
async function click(root: Element, at: number): Promise<void> {
	const s = place(root);
	pointer(s, "pointerdown", xOf(at));
	pointer(s, "pointerup", xOf(at));
	await tick();
}

const key = (target: Element, k: string): KeyboardEvent => {
	const e = new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true });
	target.dispatchEvent(e);
	return e;
};

describe("K49 the zoom slider", () => {
	it("K49 it stands in the bar between fit height and the zoom box, with a name in both languages", async () => {
		const zh = (await open()).root;
		const s = slider(zh);
		expect(s.type).toBe("range");
		expect([s.min, s.max, s.step]).toEqual(["0", "200", "1"]);
		const bar = role(zh, "view-bar") as HTMLElement;
		const at = (r: string) => Array.from(bar.querySelectorAll("[data-role]")).findIndex((n) => n.getAttribute("data-role") === r);
		expect(at("zoom-slider")).toBeGreaterThan(at("fit-height"));
		expect(at("zoom-slider")).toBeLessThan(at("zoom-input"));
		expect(s.getAttribute("aria-label")).toBe("縮放拉桿（中間是 100%）");
		expect(s.title).toBe("縮放拉桿（中間是 100%）");
		const en = slider((await open({ lang: "en" })).root);
		expect(en.getAttribute("aria-label")).toBe("Zoom slider (100% in the middle)");
		expect(en.title).toBe("Zoom slider (100% in the middle)");
	});

	it("K49 it starts where the zoom is: 100% in the middle, the limits at the ends", async () => {
		expect(slider((await open()).root).value).toBe("100");
		expect(slider((await open({ zoom: 0.1 })).root).value).toBe("0");
		expect(slider((await open({ zoom: 3 })).root).value).toBe("200");
		expect(slider((await open()).root).getAttribute("aria-valuetext")).toBe("100%");
	});

	it("K49 a drag zooms the slide as it goes, left smaller and right larger, and the box follows", async () => {
		const { ed, root } = await open();
		const s = place(root);
		pointer(s, "pointerdown", xOf(100));
		pointer(s, "pointermove", xOf(0));
		expect(ed.zoom).toBe(0.1);
		expect(slideOf(root).style.transform).toBe("scale(0.1)");
		expect(zoomInput(root).value).toBe("10");
		pointer(s, "pointermove", xOf(200));
		expect(ed.zoom).toBe(3);
		expect(zoomInput(root).value).toBe("300");
		expect(s.value).toBe("200");
		pointer(s, "pointermove", 500);
		expect(ed.zoom).toBe(3);
		pointer(s, "pointerup", xOf(200));
		pointer(s, "pointermove", xOf(0));
		expect(ed.zoom).toBe(3);
	});

	it("K49 near the middle the drag catches on 100%", async () => {
		const { ed, root } = await open({ zoom: 0.5 });
		await click(root, 104);
		expect(ed.zoom).toBe(1);
		expect(slider(root).value).toBe("100");
		await click(root, 96);
		expect(ed.zoom).toBe(1);
		await click(root, 112);
		expect(ed.zoom).toBeGreaterThan(1.1);
	});

	it("K49 only the main button drags", async () => {
		const { ed, root } = await open();
		pointer(place(root), "pointerdown", xOf(0), { button: 2 });
		expect(ed.zoom).toBe(1);
	});

	it("K49 the point of the slide in the middle of the area stays in the middle", async () => {
		const { ed, root } = await open();
		sizeArea(ed, { w: 600, h: 400 });
		await enter(root, "zoom-input", "100");
		const sc = ed.layout.scroll;
		const middle = () => (sc.scrollLeft + 300 - ed.viewState.margin.x) / (ed.deck.stage.w * ed.zoom);
		sc.scrollLeft = 500;
		const before = middle();
		await click(root, 160);
		expect(ed.zoom).toBeGreaterThan(1.5);
		expect(middle()).toBeCloseTo(before, 2);
	});

	it("K49 a zoom taken from the slider is the person's own: a fit is no longer followed", async () => {
		const { ed, root } = await open();
		sizeArea(ed, { w: 1000, h: 700 });
		await press(root, "fit-width");
		await click(root, 50);
		const pct = ed.viewState.pct;
		expect(ed.viewState.mode).toBe("manual");
		sizeArea(ed, { w: 600, h: 500 });
		fireResize();
		expect(ed.viewState.pct).toBe(pct);
	});

	it("K49 the zoom box, the fit buttons and Ctrl with the wheel move the slider", async () => {
		const { ed, root } = await open();
		await enter(root, "zoom-input", "300");
		expect(slider(root).value).toBe("200");
		sizeArea(ed, { w: 1000, h: 700 });
		await press(root, "fit-width");
		expect(Number(slider(root).value)).toBeLessThan(100);
		expect(slider(root).getAttribute("aria-valuetext")).toBe("75%");
		const before = Number(slider(root).value);
		const wheel = new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -100 });
		Object.defineProperty(wheel, "ctrlKey", { value: true });
		ed.layout.scroll.dispatchEvent(wheel);
		expect(Number(slider(root).value)).toBeGreaterThan(before);
	});

	it("K49 the arrow keys step the zoom, and the keys the browser handles itself zoom too", async () => {
		const { ed, root } = await open();
		const s = slider(root);
		expect(key(s, "ArrowRight").defaultPrevented).toBe(true);
		expect(ed.zoom).toBe(1.05);
		key(s, "ArrowUp");
		expect(ed.zoom).toBe(1.1);
		key(s, "ArrowLeft");
		key(s, "ArrowDown");
		key(s, "ArrowDown");
		expect(ed.zoom).toBe(0.95);
		expect(zoomInput(root).value).toBe("95");
		/* Home, End and Page keys move a range input natively, which then says "input". */
		s.value = "200";
		s.dispatchEvent(new Event("input", { bubbles: true }));
		expect(ed.zoom).toBe(3);
		expect(ed.viewState.mode).toBe("manual");
		expect(key(s, "a").defaultPrevented).toBe(false);
	});

	it("K49 arrows pressed on the slider do not move the selected element", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t1"]);
		const s = slider(root);
		s.focus();
		const used = ed.handleKey(new KeyboardEvent("keydown", { key: "ArrowRight", cancelable: true }));
		expect(used).toBe(false);
		expect((ed.elements().find((e) => e.id === "t1") as { x?: number }).x).toBe(100);
	});

	it("K49 dragging it leaves a text being typed where it is, with its focus", async () => {
		const { ed, root } = await open();
		const block = root.querySelector('.el[data-id="t1"] .txt') as HTMLElement;
		for (let i = 0; i < 2; i++) for (const type of ["pointerdown", "pointerup"]) pointer(block, type, 150);
		await tick();
		const area = root.querySelector("[contenteditable]") as HTMLElement;
		expect(ed.editing).not.toBeNull();
		(area.querySelector("[data-r]") as HTMLElement).textContent = "Region A";
		area.dispatchEvent(new Event("input", { bubbles: true }));
		const s = place(root);
		const down = pointer(s, "pointerdown", xOf(0));
		const mouse = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
		s.dispatchEvent(mouse);
		pointer(s, "pointerup", xOf(0));
		/* What keeps the focus in a browser: both presses are refused their default. */
		expect(down.defaultPrevented).toBe(true);
		expect(mouse.defaultPrevented).toBe(true);
		expect(ed.zoom).toBe(0.1);
		expect(ed.editing).not.toBeNull();
		expect(document.activeElement).toBe(area);
		expect(area.textContent).toContain("Region A");
	});

	it("K49 zooming with it changes nothing of the deck and adds no undo step", async () => {
		const { ed, root } = await open();
		const before = JSON.stringify(ed.debugState().deck);
		await click(root, 0);
		key(slider(root), "ArrowRight");
		expect((role(root, "tb-undo") as HTMLButtonElement).disabled).toBe(true);
		ed.undo();
		await tick();
		expect(JSON.stringify(ed.debugState().deck)).toBe(before);
		expect(ed.zoom).toBe(0.15);
	});

	it("K49 the shell is not handed a changed deck by a zoom", async () => {
		const seen: string[] = [];
		const root = document.createElement("div");
		document.body.appendChild(root);
		const mounted: { ed?: EditorInstance } = {};
		const onChange = vi.fn(() => void (mounted.ed && seen.push(JSON.stringify(mounted.ed.currentDeck()))));
		const ed = (mounted.ed = await mount(root, { deck: structuredClone(deck), lang: "zh", idPrefix: "t", zoom: 1, onChange }));
		const before = JSON.stringify(ed.currentDeck());
		await click(root, 40);
		key(slider(root), "ArrowLeft");
		expect(seen.length).toBeGreaterThan(0);
		expect(seen.every((s) => s === before)).toBe(true);
		ed.destroy();
	});
});

describe("K49 the slider in the style sheet and the help", () => {
	const css = readFileSync("src/editor/editor.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
	const rule = (end: string): string =>
		[...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
			.filter((m) => (m[1] ?? "").split(",").some((s) => s.trim().endsWith(end)))
			.map((m) => m[2] ?? "")
			.join("\n");

	it("K49 it is between 90 and 110 pixels wide and its track takes a theme colour", () => {
		const width = Number(/(?:^|;)\s*width:\s*(\d+)px/.exec(rule(".dje-vb-slider"))?.[1]);
		expect(width).toBeGreaterThanOrEqual(90);
		expect(width).toBeLessThanOrEqual(110);
		expect(rule(".dje-vb-range")).toMatch(/background[^;]*var\(--/);
	});

	it("K49 in a very narrow canvas the slider goes and the zoom box stays", () => {
		const at = css.indexOf("@container (max-width: 479px)");
		expect(at).toBeGreaterThan(-1);
		const block = css.slice(at, css.indexOf("}", css.indexOf("}", at) + 1) + 1);
		expect(block).toContain(".dje-vb-slider");
		expect(block).toContain("display: none");
		expect(block).not.toContain(".dje-vb-zoom");
	});

	it.each(HELP_LANGS)("K49 the %s manual says the bar has a zoom slider with one hundred percent in its middle", (lang) => {
		const text = new DOMParser().parseFromString(helpContent(lang).html, "text/html").body.textContent ?? "";
		expect(text).toMatch(lang === "zh" ? /拉桿[^。]*100%/ : /slider[^.]*100%/i);
	});
});
