/* Shared by the K30 editor tests (zoom, fitting, grid): opening an editor with the settings and
 * services the shell would give, a stand-in for the browser's ResizeObserver that a test fires by
 * hand, a scroll area of a size the test chooses (the test DOM has no layout), and ways to work the
 * floating bar the way a person does. */
import { afterEach } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";
import type { EditorServices } from "../../src/editor/types";
import { installFakeCanvas } from "../core/render-dom";
import { role, tick } from "./format-helpers";

installFakeCanvas();

export { role, tick };

export const deck = {
	format: "deckjson",
	version: 1,
	lang: "zh-TW",
	zones: [{ name: "footer", x: 0, y: 660, w: 1280, h: 60 }],
	pages: [
		{
			id: "p1",
			elements: [
				{ id: "t1", type: "text", x: 100, y: 80, w: 300, h: 60, paras: [{ runs: [{ text: "A", sizePt: 20 }] }] },
				{ id: "t2", type: "text", x: 100, y: 200, w: 360, h: 110, paras: [{ runs: [{ text: "B" }] }] },
				{ id: "s1", type: "shape", shape: "rect", x: 560, y: 90, w: 200, h: 120 },
				{ id: "g1", type: "shape", shape: "rect", x: 100, y: 400, w: 80, h: 40, groupId: "G" },
				{ id: "g2", type: "shape", shape: "rect", x: 200, y: 420, w: 80, h: 40, groupId: "G" },
			],
		},
		{ id: "p2", elements: [] },
	],
};

/** What stands in for ResizeObserver: nothing happens until a test calls fireResize(). */
class FakeObserver {
	static all: FakeObserver[] = [];
	gone = false;
	target: Element | null = null;
	constructor(readonly callback: (entries: { target: Element }[]) => void) {
		FakeObserver.all.push(this);
	}
	observe(t: Element): void {
		this.target = t;
	}
	unobserve(): void {
		this.target = null;
	}
	disconnect(): void {
		this.gone = true;
	}
}
export const observers = (): FakeObserver[] => FakeObserver.all;
/** Tells every live observer that its element changed size. */
export function fireResize(): void {
	for (const o of FakeObserver.all) if (!o.gone && o.target) o.callback([{ target: o.target }]);
}

const realObserver = (window as unknown as Record<string, unknown>).ResizeObserver;
const opened: EditorInstance[] = [];
export function cleanUp(): void {
	afterEach(() => {
		for (const ed of opened.splice(0)) ed.destroy();
		document.body.replaceChildren();
		FakeObserver.all = [];
		(window as unknown as Record<string, unknown>).ResizeObserver = realObserver;
	});
}

export interface OpenOptions {
	zoom?: number;
	settings?: Record<string, unknown>;
	services?: EditorServices;
	lang?: string;
}

export async function open(o: OpenOptions = {}): Promise<{ ed: EditorInstance; root: HTMLDivElement }> {
	(window as unknown as Record<string, unknown>).ResizeObserver = FakeObserver;
	const root = document.createElement("div");
	document.body.appendChild(root);
	const ed = await mount(root, { deck: structuredClone(deck), lang: o.lang ?? "zh", idPrefix: "t", zoom: o.zoom ?? 1, settings: o.settings ?? {}, services: o.services ?? {} });
	opened.push(ed);
	return { ed, root };
}

/** The size the scroll area has: what the browser would report as clientWidth and clientHeight. The
 *  height may be a function, for a scroll bar that appears when the slide is wider than the area. */
export interface Area {
	w: number;
	h: number | (() => number);
}
export function sizeArea(ed: EditorInstance, area: Area): void {
	const sc = ed.layout.scroll;
	Object.defineProperty(sc, "clientWidth", { configurable: true, get: () => area.w });
	Object.defineProperty(sc, "clientHeight", { configurable: true, get: () => (typeof area.h === "function" ? area.h() : area.h) });
}

export const zoomInput = (root: Element): HTMLInputElement => role<HTMLInputElement>(root, "zoom-input") as HTMLInputElement;
export const press = async (root: Element, r: string): Promise<void> => {
	(role(root, r) as HTMLElement).click();
	await tick();
};
/** Types into a field and enters it. */
export async function enter(root: Element, r: string, value: string): Promise<void> {
	const f = role<HTMLInputElement | HTMLSelectElement>(root, r);
	if (!f) throw new Error(`no ${r}`);
	f.value = value;
	f.dispatchEvent(new Event("change", { bubbles: true }));
	await tick();
}
export const slideOf = (root: Element): HTMLElement => role(root, "slide") as HTMLElement;
export const outerOf = (ed: EditorInstance): HTMLElement => ed.layout.outer;
export const px = (s: string): number => Number.parseFloat(s);
