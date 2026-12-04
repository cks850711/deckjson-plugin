/* Shared by the K38 editor tests: a three-page deck with a master and a big picture used twice, and
 * ways to work the two JSON panels the way a person does. */
import { afterEach, beforeEach } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";
import { installFakeCanvas } from "../core/render-dom";
import { click, role, tick } from "./format-helpers";

installFakeCanvas();

export { click, role, tick };
export const wait = (ms = 60) => new Promise((r) => setTimeout(r, ms));

/* happy-dom does not decode pictures: a stand-in Image reads the size from the file's text. */
class FakeImage {
	naturalWidth = 400;
	naturalHeight = 200;
	onload: (() => void) | null = null;
	onerror: (() => void) | null = null;
	set src(_url: string) {
		setTimeout(() => this.onload?.(), 0);
	}
}
const realImage = window.Image;
const opened: EditorInstance[] = [];

/** Call once per test file. */
export function cleanUp(): void {
	beforeEach(() => {
		Object.defineProperty(window, "Image", { value: FakeImage, configurable: true, writable: true });
	});
	afterEach(() => {
		Object.defineProperty(window, "Image", { value: realImage, configurable: true, writable: true });
		for (const ed of opened.splice(0)) ed.destroy();
		document.body.replaceChildren();
	});
}

export const BIG = `data:image/png;base64,${"QUJD".repeat(700)}`;
const text = (id: string, s: string, extra: object = {}) => ({ id, type: "text", x: 100, y: 80, w: 300, h: 60, paras: [{ runs: [{ text: s }] }], ...extra });
const cells = [[{ text: "A1" }, { text: "A2" }, { text: "A3" }], [{ text: "B1" }, { text: "B2" }, { text: "B3" }]];

export const deck = () => ({
	format: "deckjson",
	version: 1,
	title: "json panel",
	lang: "zh-TW",
	master: { on: true, elements: [text("mt1", "footer", { y: 660 })] },
	pages: [
		{
			id: "p1",
			name: "main",
			elements: [
				text("t1", "Hello JSON"),
				{ id: "s1", type: "shape", shape: "rect", x: 500, y: 90, w: 100, h: 80 },
				{ id: "tb1", type: "table", x: 100, y: 300, colW: [100, 100, 100], rowH: [40, 40], cells },
				{ id: "im1", type: "image", x: 600, y: 300, w: 100, h: 50, natW: 400, natH: 200, dataUrl: BIG },
				{ id: "im2", type: "image", x: 600, y: 400, w: 100, h: 50, natW: 400, natH: 200, dataUrl: BIG },
			],
		},
		{ id: "p2", name: "second", bg: "FFF3BF", notes: "second notes", section: "Sec 2", elements: [text("q1", "Second page")] },
		{ id: "p3", name: "", elements: [{ id: "r1", type: "shape", shape: "rect", x: 10, y: 10, w: 50, h: 50 }] },
	],
});

export interface Harness {
	ed: EditorInstance;
	root: HTMLDivElement;
	notices: string[];
	copied: string[];
}

export async function open(options: { lang?: string; deck?: unknown } = {}): Promise<Harness> {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const h: Harness = { ed: undefined as unknown as EditorInstance, root, notices: [], copied: [] };
	const services = { notify: (m: string) => void h.notices.push(m) };
	h.ed = await mount(root, { deck: options.deck ?? deck(), lang: options.lang ?? "zh", idPrefix: "t", zoom: 1, services });
	opened.push(h.ed);
	Object.defineProperty(h.ed.win.navigator, "clipboard", { value: { writeText: (s: string) => (h.copied.push(s), Promise.resolve()) }, configurable: true });
	return h;
}

export const area = (h: Harness, r = "page-json-area"): HTMLTextAreaElement => role<HTMLTextAreaElement>(h.root, r) as HTMLTextAreaElement;
export const shown = (h: Harness, r = "page-json-panel"): boolean => {
	const n = role(h.root, r);
	return !!n && !n.hidden;
};
export const text0 = (h: Harness, r = "page-json-area"): string => area(h, r).value;
export const json = (h: Harness, r = "page-json-area"): Record<string, unknown> => JSON.parse(text0(h, r)) as Record<string, unknown>;
export const marked = (h: Harness): string => area(h).value.slice(area(h).selectionStart, area(h).selectionEnd);

export async function pressRole(h: Harness, r: string): Promise<void> {
	click(role(h.root, r));
	await wait();
}
export const openPanel = (h: Harness) => pressRole(h, "page-json-open");
export const applyPanel = (h: Harness) => pressRole(h, "page-json-apply");

/** Types into a text area the way a person does: the value changes and an input event follows. */
export function typeIn(h: Harness, value: string, r = "page-json-area"): void {
	const a = area(h, r);
	a.value = value;
	a.dispatchEvent(new Event("input", { bubbles: true }));
}
export const edit = (h: Harness, from: string, to: string, r = "page-json-area"): void => typeIn(h, text0(h, r).replace(from, to), r);

export async function openPage(h: Harness, i: number): Promise<void> {
	click(h.root.querySelectorAll<HTMLElement>('[data-role="page-item"]')[i] ?? null);
	await wait();
}
export async function select(h: Harness, ...ids: string[]): Promise<void> {
	h.ed.setSelection(ids);
	await tick();
}
export const page = (h: Harness, i: number): Record<string, unknown> => h.ed.deck.pages[i] as unknown as Record<string, unknown>;
export const elementsOf = (h: Harness, i: number): Record<string, unknown>[] => page(h, i).elements as Record<string, unknown>[];
export const undo = async (h: Harness): Promise<void> => {
	h.ed.undo();
	await wait();
};
