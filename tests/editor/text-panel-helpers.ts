/* Shared by the K15 editor tests: a deck with a few text boxes, a shape and a picture, and ways to
 * operate the text panel the way a person does. */
import { afterEach } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";
import { click, role, tick } from "./format-helpers";

export { caret, click, dbl, role, runs, select, tick } from "./format-helpers";

export const deck = {
	format: "deckjson",
	version: 1,
	lang: "zh-TW",
	pages: [
		{
			id: "p1",
			elements: [
				{ id: "t1", type: "text", x: 100, y: 80, w: 300, h: 60, paras: [{ align: "left", runs: [{ text: "Hello world", sizePt: 18 }] }] },
				{ id: "t2", type: "text", x: 100, y: 200, w: 360, h: 110, paras: [{ align: "left", runs: [{ text: "First", sizePt: 20 }] }, { align: "left", runs: [{ text: "Second", sizePt: 16 }] }] },
				{ id: "v1", type: "text", x: 500, y: 80, w: 160, h: 260, vert: "eaVert", paras: [{ align: "left", runs: [{ text: "Vertical", sizePt: 18 }] }] },
				{ id: "s1", type: "shape", shape: "rect", x: 560, y: 400, w: 200, h: 100, paras: [{ align: "center", runs: [{ text: "abcdef", sizePt: 14, color: "FFFFFF" }] }] },
			],
		},
	],
};

const opened: EditorInstance[] = [];
export function cleanUp(): void {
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

/** Presses a button of the panel: one with `data-role` and, for a group, the attribute value. */
export async function press(root: Element, r: string, attr?: [string, string]): Promise<void> {
	const node = role(root, r, attr);
	if (!node) throw new Error(`the panel has no ${r}`);
	click(node);
	await tick();
}

/** Types into a field of the panel and enters it. */
export async function enter(root: Element, r: string, value: string): Promise<void> {
	const f = role<HTMLInputElement | HTMLSelectElement>(root, r);
	if (!f) throw new Error(`the panel has no ${r}`);
	f.value = value;
	f.dispatchEvent(new Event("change", { bubbles: true }));
	await tick();
}

/** Switches a checkbox of the panel. */
export async function check(root: Element, r: string, on: boolean): Promise<void> {
	const f = role<HTMLInputElement>(root, r);
	if (!f) throw new Error(`the panel has no ${r}`);
	f.checked = on;
	f.dispatchEvent(new Event("change", { bubbles: true }));
	await tick();
}

export const tab = (root: Element, name: string): Promise<void> => press(root, "prop-tab", ["data-tab", name]);

interface Box {
	[key: string]: unknown;
}
export const el = (ed: EditorInstance, id: string): Box => ed.elements().find((e) => e.id === id) as unknown as Box;
export const para = (ed: EditorInstance, id: string, i = 0): Box => (el(ed, id).paras as Box[])[i] as Box;
export const run = (ed: EditorInstance, id: string, p = 0, r = 0): Box => ((para(ed, id, p).runs as Box[])[r]) as Box;
