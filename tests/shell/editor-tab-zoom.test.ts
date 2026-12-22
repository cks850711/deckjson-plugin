// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { deckToBytes } from "../../src/core/io/container";
import { EditorTab } from "../../src/shell/editor-tab";

// The zoom a tab opens a deck with (K30). The test DOM has no layout and no ResizeObserver: the size of
// the scroll area is chosen by the test, and a resize is reported by hand.

const deck = {
	format: "deckjson",
	version: 1,
	lang: "zh-TW",
	stage: { w: 1280, h: 720 },
	pages: [{ id: "p1", elements: [{ id: "a", type: "text", x: 40, y: 40, w: 160, h: 60, text: "A" }] }, { id: "p2", elements: [] }],
};

const area = { w: 0, h: 0 };
let watchers: (() => void)[] = [];
class FakeObserver {
	constructor(private readonly callback: () => void) {}
	observe(): void {
		watchers.push(this.callback);
	}
	disconnect(): void {
		watchers = watchers.filter((w) => w !== this.callback);
	}
}
const resize = (w: number, h: number): void => {
	Object.assign(area, { w, h });
	for (const w of watchers) w();
};

const saved: [object, string, PropertyDescriptor | undefined][] = [];
function replace(target: object, key: string, d: PropertyDescriptor): void {
	saved.push([target, key, Object.getOwnPropertyDescriptor(target, key)]);
	Object.defineProperty(target, key, { configurable: true, ...d });
}
const sizeOf = (side: "w" | "h") =>
	function (this: HTMLElement): number {
		return this.classList.contains("dje-stage-scroll") ? area[side] : 0;
	};

const open: EditorTab[] = [];
beforeEach(() => {
	replace(HTMLElement.prototype, "clientWidth", { get: sizeOf("w") });
	replace(HTMLElement.prototype, "clientHeight", { get: sizeOf("h") });
	replace(window, "ResizeObserver", { value: FakeObserver, writable: true });
});
afterEach(() => {
	for (const t of open.splice(0)) t.close();
	for (const [target, key, d] of saved.splice(0).reverse()) {
		if (d) Object.defineProperty(target, key, d);
		else delete (target as Record<string, unknown>)[key];
	}
	watchers = [];
	Object.assign(area, { w: 0, h: 0 });
	document.body.replaceChildren();
});

async function tab(): Promise<{ t: EditorTab; root: HTMLElement }> {
	const u = await deckToBytes(deck);
	const bytes = u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;
	const root = document.createElement("div");
	document.body.appendChild(root);
	const t = new EditorTab(root, { lang: "zh-TW", idPrefix: "t", isActive: () => true, readFile: () => Promise.resolve(bytes) });
	open.push(t);
	await t.open();
	return { t, root };
}

const zoomBox = (root: HTMLElement): HTMLInputElement => root.querySelector('[data-role="zoom-input"]') as HTMLInputElement;
const zoom = (root: HTMLElement): number => Number(zoomBox(root).value);
function type(root: HTMLElement, value: string): void {
	zoomBox(root).value = value;
	zoomBox(root).dispatchEvent(new Event("change", { bubbles: true }));
}
const fitted = (w: number, h: number): number => Math.min(Math.floor(((w - 32) / 1280) * 100), Math.floor(((h - 32) / 720) * 100));

describe("the zoom a tab opens a deck with", () => {
	it("K30 the whole page is in view: the smaller of fit width and fit height, centred", async () => {
		resize(1000, 700);
		const wide = await tab();
		expect(zoom(wide.root)).toBe(fitted(1000, 700));
		const slide = wide.root.querySelector('[data-role="slide"]') as HTMLElement;
		expect(slide.style.transform).toBe(`scale(${fitted(1000, 700) / 100})`);
		expect(Number.parseFloat(slide.style.marginTop)).toBeGreaterThan(16);
		wide.t.close();
		resize(1600, 500);
		expect(zoom((await tab()).root)).toBe(fitted(1600, 500));
	});

	it("K30 a page that fits at 100% is not enlarged", async () => {
		resize(3000, 2000);
		expect(zoom((await tab()).root)).toBe(100);
	});

	it("K30 the page keeps fitting as the window changes, until the person chooses a zoom", async () => {
		resize(1000, 700);
		const { root } = await tab();
		resize(800, 700);
		expect(zoom(root)).toBe(fitted(800, 700));
		type(root, "40");
		resize(1200, 900);
		expect(zoom(root)).toBe(40);
	});

	it("K30 a tab that has no size yet fits the page once it has one", async () => {
		const { root } = await tab();
		expect(zoom(root)).toBe(100);
		resize(900, 600);
		expect(zoom(root)).toBe(fitted(900, 600));
	});

	it("K30 the zoom the person typed stays when the file is read again", async () => {
		resize(1000, 700);
		const { t, root } = await tab();
		type(root, "130");
		await t.open();
		expect(zoom(root)).toBe(130);
		t.editor?.openPage("p2");
		expect(zoom(root)).toBe(130);
	});

	it("K30 a fit the person chose is still followed after the file is read again", async () => {
		resize(1600, 500);
		const { t, root } = await tab();
		(root.querySelector('[data-role="fit-width"]') as HTMLElement).click();
		await t.open();
		expect(zoom(root)).toBe(Math.floor(((1600 - 32) / 1280) * 100));
		resize(900, 500);
		expect(zoom(root)).toBe(Math.floor(((900 - 32) / 1280) * 100));
	});

	it("K30 a tab that was closed fits the page again when it shows a file", async () => {
		resize(1000, 700);
		const { t, root } = await tab();
		type(root, "40");
		t.close();
		await t.open();
		expect(zoom(root)).toBe(fitted(1000, 700));
	});
});
