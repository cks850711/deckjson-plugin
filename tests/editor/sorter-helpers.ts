/* Shared by the K94 and K95 editor tests: a deck with something of every kind on its first page, an editor opened on
 * it, and boxes for the pages of the slide sorter, which happy-dom does not lay out: three in a row. */
import { afterEach, vi } from "vitest";
import { mount, type EditorInstance, type MountOptions } from "../../src/editor/index";
import { installFakeCanvas } from "../core/render-dom";

installFakeCanvas();

const PNG = "data:image/png;base64,AAAA";
const paras = (text: string) => [{ align: "left", runs: [{ text, sizePt: 18 }] }];
/** Seven pages; a section starts on the fourth. */
export const deck = () => ({
	format: "deckjson",
	version: 1,
	lang: "zh-TW",
	pages: Array.from({ length: 7 }, (_, i) => ({
		id: `p${String(i + 1)}`,
		...(i === 3 ? { section: "B" } : {}),
		elements: i > 0 ? [{ id: `s${String(i + 1)}`, type: "shape", shape: "rect", x: 100, y: 100, w: 50, h: 50 }] : [
			{ id: "t1", type: "text", x: 100, y: 80, w: 300, h: 60, paras: paras("Hello") },
			{ id: "s1", type: "shape", shape: "rect", x: 560, y: 90, w: 200, h: 120, fill: "E63946" },
			{ id: "i1", type: "image", x: 100, y: 200, w: 360, h: 240, natW: 1200, natH: 800, dataUrl: PNG },
			{ id: "tb1", type: "table", x: 100, y: 500, colW: [60, 60], rowH: [24, 24], cells: [["a", "b"], ["c", "d"]].map((r) => r.map((text) => ({ text }))) },
			{ id: "g1", type: "shape", shape: "custGeom", x: 800, y: 300, w: 100, h: 100, pathW: 100, pathH: 100, points: [{ x: 0, y: 0, moveTo: true }, { x: 100, y: 0 }, { x: 100, y: 100 }, { close: true }] },
			{ id: "c1", type: "chart", x: 700, y: 450, w: 300, h: 200, option: { animation: false, xAxis: { type: "category", data: ["a", "b"] }, yAxis: {}, series: [{ type: "bar", data: [1, 2] }] } },
		],
	})),
});

const opened: EditorInstance[] = [];
afterEach(() => {
	for (const ed of opened.splice(0)) ed.destroy();
	document.body.replaceChildren();
	vi.restoreAllMocks();
});

export const role = <T extends HTMLElement = HTMLElement>(root: Element, r: string) => root.querySelector<T>(`[data-role="${r}"]`) as T;
export const items = (root: Element) => Array.from(root.querySelectorAll<HTMLElement>('[data-role="page-item"]'));
export const order = (ed: EditorInstance) => ed.deck.pages.map((p) => p.id);
export const json = (ed: EditorInstance) => JSON.stringify(ed.deck);
export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface Opened { ed: EditorInstance; root: HTMLElement; list: HTMLElement; button: HTMLButtonElement; item(id: string): HTMLElement }

export async function open(options: Partial<MountOptions> = {}): Promise<Opened> {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const ed = await mount(root, { deck: deck(), lang: "zh", zoom: 1, ...options });
	opened.push(ed);
	return { ed, root, list: role(root, "page-panel"), button: role<HTMLButtonElement>(root, "sorter-toggle"), item: (id) => root.querySelector(`[data-page-id="${id}"]`) as HTMLElement };
}

export const click = (n: Element) => n.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
export const pointer = (type: string, x: number, y: number, more: PointerEventInit = {}) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, button: 0, ...more });
/** A press and its click, as the browser sends them. */
export function press(n: Element, x = 0, y = 0): void {
	n.dispatchEvent(pointer("pointerdown", x, y));
	n.dispatchEvent(pointer("pointerup", x, y));
	click(n);
}
export function double(n: Element): void {
	press(n);
	press(n);
	n.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true }));
}
export function key(ed: EditorInstance, k: string, more: KeyboardEventInit = {}): boolean {
	return ed.handleKey(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...more }));
}

export const W = 200;
export const H = 100;
export const STEP_X = 220;
export const STEP_Y = 120;
export const BAR = 20;
export const TOP = 100;
const box = (left: number, top: number, w: number, h: number) => ({ left, top, right: left + w, bottom: top + h, width: w, height: h, x: left, y: top }) as DOMRect;

/** Gives the list and its rows boxes: `height` pixels are in sight, three pages in a row, a bar takes a row of its own. */
export function layOut({ root, list }: Opened, height = 1000): void {
	let at = 0;
	const place = (n: Element): DOMRect => {
		let col = 0;
		let y = TOP;
		for (const c of Array.from(list.children)) {
			const bar = c.classList.contains("dje-section-bar");
			if (bar || col === 3) {
				if (col > 0) y += STEP_Y;
				col = 0;
			}
			if (c === n) return bar ? box(0, y - at, 3 * STEP_X, BAR) : box(col * STEP_X, y - at, W, H);
			if (bar) y += BAR;
			else col++;
		}
		throw new Error("not in the list");
	};
	const full = (): number => (place(items(root).at(-1) as Element).bottom ?? 0) + at - TOP;
	Object.defineProperty(list, "clientHeight", { value: height });
	Object.defineProperty(list, "scrollHeight", { get: () => Math.max(height, full()) });
	Object.defineProperty(list, "scrollTop", { get: () => at, set: (v: number) => void (at = Math.min(Math.max(0, full() - height), Math.max(0, v))) });
	/* Not on the nodes: a bar is another node when its section starts on another page. */
	vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
		if (this === list) return box(0, TOP, 3 * STEP_X, height);
		return this.parentElement === list ? place(this) : box(0, 0, 0, 0);
	});
}
