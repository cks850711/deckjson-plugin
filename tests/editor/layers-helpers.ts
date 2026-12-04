/* Shared by the K27 editor tests: a page of ten elements (top row first: v, t, k, h, g2, g1, d, c, b,
 * a; h is hidden, k locked, g1 and g2 one group) and ways to work the layer panel like a person. */
import { afterEach } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";
import { installFakeCanvas } from "../core/render-dom";
import { click, role, tick } from "./format-helpers";

installFakeCanvas();

export { click, role, tick };
export const deck = (extra: Record<string, unknown> = {}) => ({
	format: "deckjson",
	version: 1,
	lang: "zh-TW",
	...extra,
	pages: [
		{
			id: "p1",
			elements: [
				{ id: "a", type: "text", x: 40, y: 40, w: 300, h: 40, paras: [{ runs: [{ text: "Title" }] }] },
				{ id: "b", type: "shape", shape: "rect", x: 40, y: 100, w: 100, h: 60 },
				{ id: "c", type: "shape", shape: "ellipse", x: 160, y: 100, w: 100, h: 60 },
				{ id: "d", type: "shape", shape: "line", x: 40, y: 200, w: 200, h: 0, lineColor: "333333", linePt: 2 },
				{ id: "g1", type: "text", x: 300, y: 100, w: 150, h: 40, groupId: "G", paras: [{ runs: [{ text: "Group  A" }] }] },
				{ id: "g2", type: "shape", shape: "roundRect", x: 300, y: 160, w: 150, h: 60, groupId: "G" },
				{ id: "h", type: "shape", shape: "rect", x: 500, y: 100, w: 80, h: 80, hidden: true },
				{ id: "k", type: "shape", shape: "rect", x: 500, y: 200, w: 80, h: 80, locked: true },
				{ id: "t", type: "shape", shape: "rect", x: 600, y: 100, w: 120, h: 60, paras: [{ runs: [{ text: "Label inside" }] }] },
				{ id: "v", type: "text", x: 40, y: 400, w: 600, h: 40, paras: [{ runs: [{ text: "A very long line of text that goes on" }] }] },
			],
		},
		{ id: "p2", elements: [{ id: "q1", type: "shape", shape: "rect", x: 10, y: 10, w: 50, h: 50 }] },
	],
});

const opened: EditorInstance[] = [];
export function cleanUp(): void {
	afterEach(() => {
		for (const ed of opened.splice(0)) ed.destroy();
		document.body.replaceChildren();
	});
}

export interface Harness {
	ed: EditorInstance;
	root: HTMLDivElement;
}

export async function open(lang = "zh", extra: Record<string, unknown> = {}): Promise<Harness> {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const ed = await mount(root, { deck: deck(extra), lang, idPrefix: "t", zoom: 1 });
	opened.push(ed);
	return { ed, root };
}

export const panel = (root: Element): HTMLElement | null => role(root, "layers-panel");
export const rows = (root: Element): HTMLElement[] => Array.from(root.querySelectorAll<HTMLElement>('[data-role="layer-row"]'));
export const rowIds = (root: Element): (string | undefined)[] => rows(root).map((r) => r.dataset.id);
export const names = (root: Element): string[] => rows(root).map((r) => r.querySelector('[data-role="layer-name"]')?.textContent ?? "");
export const rowOf = (root: Element, id: string): HTMLElement => rows(root).find((r) => r.dataset.id === id) as HTMLElement;
export const sub = (row: HTMLElement, r: string): HTMLElement => row.querySelector(`[data-role="${r}"]`) as HTMLElement;
export const order = (ed: EditorInstance): string[] => ed.elements().map((e) => e.id);

export async function openPanel(root: Element): Promise<void> {
	click(role(root, "layers-toggle"));
	await tick();
}

const ev = (type: string, y: number, x = 20) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, button: 0 });
export { ev };

/** happy-dom has no layout: every row gets a 30 px slot, the first one at 100. */
export function layout(root: Element): void {
	rows(root).forEach((n, i) => {
		n.getBoundingClientRect = () => ({ top: 100 + i * 30, bottom: 130 + i * 30, left: 0, right: 260, width: 260, height: 30, x: 0, y: 100 + i * 30 }) as DOMRect;
	});
}

/** Drags row `from` and drops it at height `y` (a row's slot starts at 100 + 30 * its index). */
export async function dragRow(root: Element, from: number, y: number): Promise<void> {
	layout(root);
	const list = role(root, "layers-list") as HTMLElement;
	(rows(root)[from] as HTMLElement).dispatchEvent(ev("pointerdown", 115 + from * 30));
	list.dispatchEvent(ev("pointermove", y + 20));
	list.dispatchEvent(ev("pointermove", y));
	list.dispatchEvent(ev("pointerup", y));
	await tick();
}
