/* Shared by the K18 editor tests: a deck with the kinds of shapes and lines the shape panel is for,
 * and a way to open the editor on one of them with its content tab showing. */
import { afterEach } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";
import { installFakeCanvas } from "../core/render-dom";
import { pick, tab } from "./layout-helpers";

installFakeCanvas();

export { enter, press, slide, tab, value } from "./layout-helpers";
export { check } from "./text-panel-helpers";
export { role, tick } from "./format-helpers";

const stops = (...pos: number[]): unknown[] => pos.map((p, i) => ({ pos: p, color: ["1F3A5F", "E63946", "F4A261", "2D6A4F", "95D5B2", "FFFFFF"][i] }));
export const deck = {
	format: "deckjson",
	version: 1,
	lang: "zh-TW",
	pages: [
		{
			id: "p1",
			elements: [
				{ id: "sp1", type: "shape", shape: "rect", x: 20, y: 20, w: 160, h: 100, fill: "4D9DE0" },
				{ id: "sp2", type: "shape", shape: "ellipse", x: 220, y: 20, w: 160, h: 100, fill: "E76F51", lineColor: "333333", linePt: 2 },
				{ id: "sp3", type: "shape", shape: "roundRect", x: 420, y: 20, w: 160, h: 100, fill: "2D6A4F" },
				{ id: "sp4", type: "shape", shape: "rightArrow", x: 620, y: 20, w: 200, h: 100, fill: "E63946" },
				{ id: "sp5", type: "shape", shape: "star5", x: 20, y: 160, w: 120, h: 120, fill: "F4A261" },
				{ id: "sp6", type: "shape", shape: "wedgeRectCallout", x: 220, y: 160, w: 200, h: 100, fill: "95D5B2" },
				{ id: "sp7", type: "shape", shape: "rect", x: 460, y: 160, w: 160, h: 100, fill: "FFFFFF", lineColor: "1F3A5F", linePt: 3, dash: "dash" },
				{ id: "sp8", type: "shape", shape: "roundRect", x: 660, y: 160, w: 160, h: 100, fill: "F4A261", lineColor: "333333", linePt: 2, paras: [{ align: "center", runs: [{ text: "abc", sizePt: 14 }] }] },
				{ id: "tx1", type: "text", x: 20, y: 300, w: 200, h: 60, fill: "F5F7FA", paras: [{ align: "left", runs: [{ text: "Card", sizePt: 18 }] }] },
				{ id: "sg1", type: "shape", shape: "rect", x: 20, y: 400, w: 160, h: 100, grad: { type: "linear", angle: 90, stops: stops(0, 100) } },
				{ id: "sg2", type: "shape", shape: "rect", x: 220, y: 400, w: 160, h: 100, grad: { type: "radial", angle: 0, stops: stops(0, 50, 100) } },
				{ id: "sg3", type: "shape", shape: "rect", x: 420, y: 400, w: 160, h: 100, grad: { type: "linear", angle: 45, stops: stops(0, 20, 40, 60, 80, 100) } },
				{ id: "ln1", type: "shape", shape: "line", x: 20, y: 560, w: 240, h: 0, lineColor: "333333", linePt: 1.5 },
				{ id: "ar1", type: "shape", shape: "arrow", x: 320, y: 560, w: 240, h: 0, lineColor: "333333", linePt: 1.5 },
				{ id: "da1", type: "shape", shape: "doubleArrow", x: 620, y: 560, w: 240, h: 0, lineColor: "333333", linePt: 1.5 },
				{ id: "ea1", type: "shape", shape: "elbowArrow", x: 20, y: 620, w: 240, h: 60, lineColor: "333333", linePt: 1.5 },
				{ id: "ln2", type: "shape", shape: "line", x: 320, y: 620, w: 240, h: 0, lineColor: "2563EB", linePt: 3, dash: "sysDot" },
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

/** Opens an editor on the deck, selects `id` with the mouse and shows its content tab. */
export async function openOn(id: string, lang = "zh"): Promise<{ ed: EditorInstance; root: HTMLDivElement }> {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const ed = await mount(root, { deck: structuredClone(deck), lang, idPrefix: "t", zoom: 1 });
	opened.push(ed);
	await pick(root, id);
	await tab(root, "content");
	return { ed, root };
}

export type Rec = Record<string, unknown>;
export const el = (ed: EditorInstance, id: string): Rec => ed.elements().find((e) => e.id === id) as unknown as Rec;
export const grad = (ed: EditorInstance, id: string): { type: string; angle: number; stops: { pos: number; color: string }[] } => el(ed, id).grad as { type: string; angle: number; stops: { pos: number; color: string }[] };
