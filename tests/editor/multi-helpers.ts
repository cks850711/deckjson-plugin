/* Shared by the K17 editor tests: a page with loose elements and one group, and ways to operate the
 * panel of a selection of several elements the way a person does. */
import { afterEach } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";
import { installFakeCanvas } from "../core/render-dom";
import { role, tick } from "./format-helpers";

installFakeCanvas();

export { check, enter, pick, press, value, slide } from "./layout-helpers";
export { dbl } from "./format-helpers";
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
				{ id: "a1", type: "shape", shape: "rect", x: 100, y: 100, w: 100, h: 60 },
				{ id: "a2", type: "shape", shape: "ellipse", x: 300, y: 220, w: 160, h: 90 },
				{ id: "a3", type: "shape", shape: "rect", x: 620, y: 140, w: 80, h: 120 },
				{ id: "a4", type: "shape", shape: "rect", x: 900, y: 260, w: 120, h: 50 },
				{ id: "a6", type: "shape", shape: "rect", x: 510, y: 380, w: 101, h: 61 },
				{ id: "t1", type: "text", x: 150, y: 380, w: 200, h: 40, paras: [{ align: "left", runs: [{ text: "Hello", sizePt: 18 }] }] },
				{ id: "tb1", type: "table", x: 820, y: 420, colW: [60, 60], rowH: [24, 24], cells: [0, 1].map((r) => [0, 1].map((c) => cell(`${String(r)}${String(c)}`))) },
				{ id: "gm1", type: "text", x: 100, y: 560, w: 150, h: 40, groupId: "grp1", paras: [{ align: "left", runs: [{ text: "One", sizePt: 14 }] }] },
				{ id: "gm2", type: "shape", shape: "rect", x: 300, y: 560, w: 100, h: 60, groupId: "grp1" },
				{ id: "gm3", type: "text", x: 450, y: 560, w: 150, h: 40, groupId: "grp1", paras: [{ align: "left", runs: [{ text: "Three", sizePt: 14 }] }] },
				{ id: "lo1", type: "shape", shape: "ellipse", x: 700, y: 560, w: 80, h: 60 },
				{ id: "s2", type: "shape", shape: "roundRect", x: 400, y: 400, w: 220, h: 110, rot: 30 },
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

export async function open(lang = "zh"): Promise<{ ed: EditorInstance; root: HTMLDivElement }> {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const ed = await mount(root, { deck: structuredClone(deck), lang, idPrefix: "t", zoom: 1 });
	opened.push(ed);
	return { ed, root };
}

type Rec = Record<string, unknown>;
export const el = (ed: EditorInstance, id: string): Rec => ed.elements().find((e) => e.id === id) as unknown as Rec;
export const pos = (ed: EditorInstance, ...ids: string[]): Record<string, [number, number]> => Object.fromEntries(ids.map((id) => [id, [Number(el(ed, id).x), Number(el(ed, id).y)] as [number, number]]));
export const dims = (root: Element): string[] => ["pos-x", "pos-y", "size-w", "size-h"].map((r) => role<HTMLInputElement>(root, r)?.value ?? "(none)");
