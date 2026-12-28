// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanUp, click, modal, open, openChart, role, type Harness } from "./chart-helpers";

/* K87: the chart window stays inside a narrow tab. happy-dom has no layout, so the tab, the toolbar and the window
 * get rectangles here that follow the styles the way the stylesheet does: 236 from the right, 400 wide. The real
 * thing is measured in a browser by the private test repo. */
const tab = { left: 300, top: 40, w: 1000, h: 700, bar: 48 };
const NATURAL = { w: 400, h: 600, right: 236, top: 56 };
const rect = (left: number, top: number, width: number, height: number) => ({ left, top, right: left + width, bottom: top + height, width, height, x: left, y: top }) as DOMRect;
const px = (v: string, none: number): number => (v === "" ? none : parseFloat(v));

function panelRect(el: HTMLElement): DOMRect {
	const s = el.style;
	const width = Math.min(NATURAL.w, px(s.maxWidth, Infinity));
	const height = Math.min(NATURAL.h, px(s.maxHeight, Infinity));
	const moved = el.classList.contains("dje-chart-moved");
	const left = s.left !== "" && s.left !== "auto" ? tab.left + parseFloat(s.left) : moved ? NaN : tab.left + tab.w - NATURAL.right - width;
	return rect(left, tab.top + px(s.top, NATURAL.top), width, height);
}

let observers: { run: () => void; nodes: Element[] }[] = [];
const realObserver = window.ResizeObserver;
cleanUp();
beforeEach(() => {
	Object.assign(tab, { left: 300, top: 40, w: 1000, h: 700, bar: 48 });
	observers = [];
	window.ResizeObserver = class {
		readonly entry: { run: () => void; nodes: Element[] };
		constructor(run: ResizeObserverCallback) {
			this.entry = { run: () => run([], this), nodes: [] };
			observers.push(this.entry);
		}
		observe(node: Element): void {
			this.entry.nodes.push(node);
		}
		unobserve(): void {}
		disconnect(): void {
			this.entry.nodes = [];
		}
	};
	vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
		if (this.dataset.role === "drag-frame") return rect(tab.left, tab.top, tab.w, tab.h);
		if (this.classList.contains("dje-toolbar")) return rect(tab.left, tab.top, tab.w, tab.bar);
		if (this.dataset.role === "chart-modal") return panelRect(this);
		return rect(0, 0, 0, 0);
	});
});
afterEach(() => {
	vi.restoreAllMocks();
	window.ResizeObserver = realObserver;
});

/** The tab or its toolbar takes another size; whoever watches what changed hears of it. */
function resize(h: Harness, to: Partial<typeof tab>): void {
	Object.assign(tab, to);
	const changed: Element[] = [];
	if (to.w !== undefined || to.h !== undefined) changed.push(h.ed.root);
	if (to.w !== undefined || to.bar !== undefined) changed.push(h.ed.layout.toolbar);
	for (const o of observers) if (o.nodes.some((n) => changed.includes(n))) o.run();
}
const box = (h: Harness): DOMRect => (modal(h) as HTMLElement).getBoundingClientRect();
function expectInside(h: Harness): void {
	const r = box(h);
	expect(r.left).toBeGreaterThanOrEqual(tab.left);
	expect(r.right).toBeLessThanOrEqual(tab.left + tab.w);
	expect(r.top).toBeGreaterThanOrEqual(tab.top);
	expect(r.bottom).toBeLessThanOrEqual(tab.top + tab.h);
	expect(r.width).toBeGreaterThan(0);
}
function drag(h: Harness, to: { x: number; y: number }): void {
	const head = modal(h)?.querySelector(".dje-chart-head") as HTMLElement;
	const r = box(h);
	const at = (type: string, x: number, y: number): void => void head.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, pointerId: 1, clientX: x, clientY: y }));
	at("pointerdown", r.left + 10, r.top + 10);
	at("pointermove", to.x + 10, to.y + 10);
	at("pointerup", to.x + 10, to.y + 10);
}

describe("K87 the chart window in a narrow tab", () => {
	it("K87 with room for it the window keeps its place, clear of the properties panel", async () => {
		const h = await open();
		for (const w of [1000, 700, 648]) {
			tab.w = w;
			await openChart(h, "c1");
			expect(box(h).right).toBe(tab.left + w - NATURAL.right);
			expect(box(h).width).toBe(400);
		}
	});

	it.each([640, 500, 400, 260])("K87 a tab %i wide: it opens at the left edge, all of it inside", async (w) => {
		tab.w = w;
		const h = await open();
		await openChart(h, "c1");
		expectInside(h);
		expect(box(h).left - tab.left).toBeLessThanOrEqual(12);
		expect(box(h).width).toBe(Math.min(400, w - 16));
	});

	it("K87 it stays inside on all three pages", async () => {
		tab.w = 400;
		const h = await open();
		await openChart(h, "c1");
		for (const t of ["data", "json", "vis"]) {
			click(role(h.root, "chart-tab", ["data-tab", t]));
			expectInside(h);
		}
	});

	it("K87 while it is open it follows the tab: to the left edge when that narrows, back when there is room again", async () => {
		const h = await open();
		await openChart(h, "c1");
		resize(h, { w: 500 });
		expectInside(h);
		expect(box(h).left - tab.left).toBeLessThanOrEqual(12);
		resize(h, { w: 1000 });
		expect(box(h).right).toBe(tab.left + 1000 - NATURAL.right);
	});

	it("K87 it follows a tab that only gets lower, and a toolbar that only gets taller", async () => {
		const h = await open();
		await openChart(h, "c1");
		resize(h, { h: 400 });
		expectInside(h);
		resize(h, { bar: 96 });
		expectInside(h);
		expect(box(h).top).toBeGreaterThanOrEqual(tab.top + 96);
	});

	it("K87 a window that was dragged stays where it is as long as it fits, and is pulled in when the tab gets smaller", async () => {
		const h = await open();
		await openChart(h, "c1");
		drag(h, { x: tab.left + 580, y: tab.top + 60 });
		expect(box(h).left).toBe(tab.left + 580);
		resize(h, { w: 990 });
		expect(box(h).left).toBe(tab.left + 580);
		for (const to of [{ w: 700 }, { w: 500 }, { w: 400 }, { h: 300 }]) {
			resize(h, to);
			expectInside(h);
		}
		resize(h, { w: 1000, h: 700 });
		expect(box(h).width).toBe(400);
		expectInside(h);
	});

	it("K87 a window dragged and closed is inside again when it opens in a narrower tab", async () => {
		const h = await open();
		await openChart(h, "c1");
		drag(h, { x: tab.left + 580, y: tab.top + 60 });
		click(role(h.root, "chart-close"));
		resize(h, { w: 400 });
		await openChart(h, "c1");
		expectInside(h);
	});

	it("K87 a tab that is not shown changes nothing", async () => {
		const h = await open();
		await openChart(h, "c1");
		const before = (modal(h) as HTMLElement).style.cssText;
		vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(() => rect(0, 0, 0, 0));
		resize(h, { w: 1000 });
		expect((modal(h) as HTMLElement).style.cssText).toBe(before);
	});
});
