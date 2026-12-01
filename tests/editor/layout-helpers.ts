/* Shared by the K16 editor tests: a deck with one of each kind of element, and ways to operate the
 * layout and effects tabs the way a person does. */
import { afterEach } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";
import { installFakeCanvas } from "../core/render-dom";
import { role, tick } from "./format-helpers";

installFakeCanvas();

export { check, press, tab } from "./text-panel-helpers";
export { role, tick };

const cell = (text: string) => ({ text });
export const deck = {
	format: "deckjson",
	version: 1,
	lang: "zh-TW",
	pages: [
		{
			id: "p1",
			elements: [
				{ id: "t1", type: "text", x: 100, y: 80, w: 300, h: 60, paras: [{ align: "left", runs: [{ text: "Hello world", sizePt: 18 }] }] },
				{ id: "s1", type: "shape", shape: "rect", x: 560, y: 90, w: 200, h: 120 },
				{ id: "s2", type: "shape", shape: "roundRect", x: 560, y: 400, w: 200, h: 100, rot: 30, paras: [{ align: "center", runs: [{ text: "abc", sizePt: 14 }] }] },
				{ id: "l1", type: "shape", shape: "line", x: 560, y: 300, w: 240, h: 0, lineColor: "333333", linePt: 2 },
				{ id: "tb1", type: "table", x: 100, y: 300, colW: [100, 100, 100], rowH: [30, 30, 30], cells: [0, 1, 2].map((r) => [0, 1, 2].map((c) => cell(`${String(r)}${String(c)}`))) },
				{ id: "im1", type: "image", x: 100, y: 450, w: 160, h: 80, natW: 320, natH: 160, dataUrl: "data:image/png;base64,AAAA" },
			],
		},
		{ id: "p2", elements: [] },
	],
};

const opened: EditorInstance[] = [];
export function cleanUp(): void {
	afterEach(() => {
		for (const ed of opened.splice(0)) ed.destroy();
		document.body.replaceChildren();
	});
}

export async function open(lang = "zh"): Promise<{ ed: EditorInstance; root: HTMLDivElement }> {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const ed = await mount(root, { deck: structuredClone(deck), lang, idPrefix: "t", zoom: 1 });
	opened.push(ed);
	return { ed, root };
}

/** Selects an element with the mouse, as a click on the slide does. */
export async function pick(root: Element, id: string): Promise<void> {
	const box = Array.from(root.querySelectorAll<HTMLElement>(".el[data-id]")).find((n) => n.dataset.id === id);
	if (!box) throw new Error(`no element ${id}`);
	for (const type of ["pointerdown", "pointerup"]) box.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: 10, clientY: 10, pointerId: 1 }));
	await tick();
}

/** Types into a field and enters it. */
export async function enter(root: Element, r: string, value: string): Promise<void> {
	const f = role<HTMLInputElement>(root, r);
	if (!f) throw new Error(`the panel has no ${r}`);
	f.value = value;
	f.dispatchEvent(new Event("change", { bubbles: true }));
	await tick();
}

/** Moves a slider the way a drag does: press, input, release. */
export async function slide(root: Element, r: string, value: number, steps: number[] = []): Promise<void> {
	const f = role<HTMLInputElement>(root, r);
	if (!f) throw new Error(`the panel has no ${r}`);
	f.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
	for (const v of [...steps, value]) {
		f.value = String(v);
		f.dispatchEvent(new Event("input", { bubbles: true }));
	}
	f.dispatchEvent(new Event("change", { bubbles: true }));
	f.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
	await tick();
}

export const value = (root: Element, r: string): string => role<HTMLInputElement>(root, r)?.value ?? "(none)";
type Rec = Record<string, unknown>;
export const el = (ed: EditorInstance, id: string): Rec => ed.elements().find((e) => e.id === id) as unknown as Rec;
export const order = (ed: EditorInstance): string[] => ed.elements().map((e) => e.id);
