/* Shared by the K34 editor tests: a deck with pictures (one uncropped, one cropped, one without its
 * own pixel size, one round), opening an editor on it, and ways to press, drag and scroll on the slide. */
import { afterEach } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";
import { installFakeCanvas } from "../core/render-dom";

installFakeCanvas();

const PNG = "data:image/png;base64,AAAA";

export const deck = {
	format: "deckjson",
	version: 1,
	lang: "zh-TW",
	pages: [
		{
			id: "p1",
			elements: [
				{ id: "a", type: "image", x: 100, y: 100, w: 360, h: 240, natW: 1200, natH: 800, dataUrl: PNG },
				{ id: "b", type: "image", x: 600, y: 100, w: 300, h: 280, natW: 1200, natH: 800, dataUrl: PNG, crop: { l: 0.25, t: 0.1, r: 0.25, b: 0.2 } },
				{ id: "c", type: "image", x: 100, y: 450, w: 200, h: 100, dataUrl: PNG },
				{ id: "d", type: "image", x: 600, y: 450, w: 120, h: 120, natW: 400, natH: 400, dataUrl: PNG, round: true },
				{ id: "t", type: "text", x: 400, y: 500, w: 100, h: 40, paras: [{ runs: [{ text: "x" }] }] },
			],
		},
	],
};

export type Rec = Record<string, unknown>;
const opened: EditorInstance[] = [];

/** Call once per test file: destroys the editors a test opened. */
export function cleanUpEditors(): void {
	afterEach(() => {
		for (const ed of opened.splice(0)) ed.destroy();
		document.body.replaceChildren();
	});
}

export async function open(): Promise<{ ed: EditorInstance; root: HTMLDivElement }> {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const ed = await mount(root, { deck: structuredClone(deck), lang: "zh", idPrefix: "t", zoom: 1 });
	opened.push(ed);
	return { ed, root };
}

export const tick = () => new Promise((r) => setTimeout(r, 0));
export const el = (ed: EditorInstance, id: string) => ed.elements().find((e) => e.id === id) as unknown as Rec;
export const boxOf = (root: Element, id: string) => Array.from(root.querySelectorAll<HTMLElement>(".el[data-id]")).find((n) => n.dataset.id === id) as HTMLElement;
export const role = <T extends HTMLElement = HTMLElement>(root: Element, r: string): T | null => root.querySelector<T>(`[data-role="${r}"]`);
export const slideOf = (root: Element) => role(root, "slide") as HTMLElement;
export const click = (n: Element | null) => (n as HTMLElement).dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
export const ptr = (type: string, [x, y]: [number, number], init: PointerEventInit = {}) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, ...init });

/** Two quick presses on the middle of the picture, as a double-click is. */
export async function dbl(root: Element, id: string): Promise<void> {
	const target = boxOf(root, id);
	for (let i = 0; i < 2; i++) for (const type of ["pointerdown", "pointerup"]) target.dispatchEvent(ptr(type, [150, 150]));
	await tick();
}

/** Opens the panel's picture tab. */
export function imageTab(root: Element): void {
	click(root.querySelector('[data-role="prop-tab"][data-tab="content"]'));
}

export function wheel(root: Element, deltaY: number, init: WheelEventInit = {}): WheelEvent {
	const e = new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY, ...init });
	/* the test DOM's WheelEvent leaves the modifier keys out of its init */
	if (init.ctrlKey) Object.defineProperty(e, "ctrlKey", { value: true });
	slideOf(root).dispatchEvent(e);
	return e;
}

/** Presses on the slide at `from`, moves to `to` and lets go. */
export function dragOn(root: Element, target: Element, from: [number, number], to: [number, number]): void {
	target.dispatchEvent(ptr("pointerdown", from));
	slideOf(root).dispatchEvent(ptr("pointermove", to));
	slideOf(root).dispatchEvent(ptr("pointerup", to));
}

export const key = (ed: EditorInstance, k: string, init: KeyboardEventInit = {}) => {
	const e = new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...init });
	const used = ed.handleKey(e);
	return { e, used };
};

export const cropping = (ed: EditorInstance): string | null => (ed.debugState() as unknown as { cropping: string | null }).cropping;
