/* Shared by the K22 editor tests: a deck with three pages, an editor opened on it, and stand-ins for
 * the clipboard events a browser sends on Mod+C, Mod+X and Mod+V. */
import { afterEach } from "vitest";
import { mount, type EditorInstance, type EditorServices } from "../../src/editor/index";
import { installFakeCanvas } from "../core/render-dom";
import { pick, role, tick } from "./layout-helpers";

installFakeCanvas();

export { pick, role, tick };
export type Rec = Record<string, unknown>;

const cell = (text: string) => ({ text });
export const deck = {
	format: "deckjson",
	version: 1,
	lang: "zh-TW",
	pages: [
		{
			id: "p1",
			elements: [
				{ id: "t1", type: "text", x: 100, y: 80, w: 300, h: 60, paras: [{ align: "left", runs: [{ text: "Hello", sizePt: 18 }] }] },
				{ id: "s1", type: "shape", shape: "rect", x: 560, y: 90, w: 200, h: 120, fill: "E63946" },
				{ id: "s2", type: "shape", shape: "roundRect", x: 860, y: 100, w: 200, h: 100, rot: 30, paras: [{ align: "center", runs: [{ text: "abc", sizePt: 14 }] }] },
				{ id: "l1", type: "shape", shape: "line", x: 560, y: 300, w: 240, h: 0, lineColor: "333333", linePt: 2 },
				{ id: "tb1", type: "table", x: 100, y: 400, colW: [60, 60], rowH: [24, 24], cells: [0, 1].map((r) => [0, 1].map((c) => cell(`${String(r)}${String(c)}`))) },
				{ id: "gm1", type: "text", x: 100, y: 240, w: 150, h: 40, groupId: "grp1", paras: [{ align: "left", runs: [{ text: "One", sizePt: 14 }] }] },
				{ id: "gm2", type: "shape", shape: "rect", x: 280, y: 240, w: 100, h: 60, groupId: "grp1" },
			],
		},
		{ id: "p2", elements: [{ id: "x1", type: "text", x: 100, y: 80, w: 300, h: 60, paras: [{ align: "left", runs: [{ text: "Same" }] }] }, { id: "x2", type: "table", x: 560, y: 90, colW: [60], rowH: [24], cells: [[cell("a")]] }] },
		{ id: "p3", elements: [] },
	],
};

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
	notices: string[];
}

export async function open(): Promise<Harness> {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const notices: string[] = [];
	const services: EditorServices = { notify: (m) => notices.push(m) };
	const ed = await mount(root, { deck: structuredClone(deck), lang: "zh", idPrefix: "t", zoom: 1, services });
	opened.push(ed);
	return { ed, root, notices };
}

export const els = (ed: EditorInstance): Rec[] => ed.elements() as unknown as Rec[];
export const ids = (ed: EditorInstance): string[] => els(ed).map((e) => String(e.id));
export const el = (ed: EditorInstance, id: string): Rec => els(ed).find((e) => e.id === id) as Rec;
export const last = (ed: EditorInstance): Rec => els(ed).at(-1) as Rec;
export const at = (e: Rec): [number, number] => [Number(e.x), Number(e.y)];

/** A clipboard event the way the browser builds it: `data` is what a paste carries, a copy or cut
 *  writes into it with setData(). */
export function clipEvent(type: "copy" | "cut" | "paste", data: Record<string, string> = {}): Event & { clipboardData: { setData(t: string, v: string): void; getData(t: string): string; types: string[]; items: never[]; files: never[] } } {
	const e = new Event(type, { bubbles: true, cancelable: true });
	const store: Record<string, string> = { ...data };
	const cd = {
		setData: (t: string, v: string) => void (store[t] = v),
		getData: (t: string) => store[t] ?? "",
		get types() {
			return Object.keys(store);
		},
		items: [] as never[],
		files: [] as never[],
	};
	return Object.assign(e, { clipboardData: cd });
}

/** Copy (or cut) on the editor and returns what it wrote to the clipboard, plus the event. */
export function copyOut(root: Element, type: "copy" | "cut" = "copy"): { text: string; e: Event } {
	const e = clipEvent(type);
	root.dispatchEvent(e);
	return { text: e.clipboardData.getData("text/plain"), e };
}

/** Pastes `text` as text/plain; returns the event. */
export async function pasteIn(root: Element, text: string, target: Element = root): Promise<Event> {
	const e = clipEvent("paste", { "text/plain": text });
	target.dispatchEvent(e);
	await tick();
	return e;
}

export const wrap = (list: Rec[]): string => JSON.stringify({ format: "deckjson-elements", elements: list });
export const ELLIPSE: Rec = { id: "foreign-1", type: "shape", shape: "ellipse", x: 300, y: 520, w: 120, h: 80, fill: "E63946", lineColor: null, linePt: 1, paras: null, valign: "middle" };
