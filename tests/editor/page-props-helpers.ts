/* Shared by the K25 editor tests: a five-page deck with a master (page 4 has its own colour picture,
 * is skipped and has the master off), and ways to operate the page panel (what the panel shows when
 * nothing is selected) the way a person does. */
import { afterEach, beforeEach } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";
import { installFakeCanvas } from "../core/render-dom";
import { click, role, tick } from "./format-helpers";

installFakeCanvas();

export { click, role, tick };
export const wait = (ms = 100) => new Promise((r) => setTimeout(r, ms));

/* happy-dom does not decode pictures: a stand-in Image reads the size from the file's text ("400x200"). */
class FakeImage {
	naturalWidth = 0;
	naturalHeight = 0;
	onload: (() => void) | null = null;
	onerror: (() => void) | null = null;
	set src(url: string) {
		const m = /^(\d+)x(\d+)$/.exec(atob(url.slice(url.indexOf(",") + 1)));
		setTimeout(() => {
			if (!m) {
				this.onerror?.();
				return;
			}
			this.naturalWidth = Number(m[1]);
			this.naturalHeight = Number(m[2]);
			this.onload?.();
		}, 0);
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

export const deck = (master = true) => ({
	format: "deckjson",
	version: 1,
	lang: "zh-TW",
	...(master ? { master: { on: true, elements: [{ id: "m1", type: "text", x: 40, y: 660, w: 300, h: 30, paras: [{ runs: [{ text: "footer" }] }] }] } } : {}),
	pages: [
		{ id: "p1", name: "cover", elements: [{ id: "c1", type: "text", x: 100, y: 80, w: 300, h: 60, paras: [{ runs: [{ text: "Title" }] }] }] },
		{ id: "p2", name: "intro", section: "Intro", elements: [] },
		{ id: "p3", name: "body", bg: "F1F3F5", notes: "talk about X", elements: [] },
		{ id: "p4", name: "end", bgImage: "data:image/png;base64,AAAA", noMaster: true, skip: true, section: "Wrap up", notes: "last page", elements: [] },
		{ id: "p5", name: "", elements: [] },
	],
});

export interface Harness {
	ed: EditorInstance;
	root: HTMLDivElement;
	notices: string[];
	files: (File | null)[];
}

export async function open(options: { master?: boolean; lang?: string } = {}): Promise<Harness> {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const h: Harness = { ed: undefined as unknown as EditorInstance, root, notices: [], files: [] };
	const services = { pickFile: () => Promise.resolve(h.files.shift() ?? null), notify: (m: string) => void h.notices.push(m) };
	h.ed = await mount(root, { deck: deck(options.master ?? true), lang: options.lang ?? "zh", idPrefix: "t", zoom: 1, services });
	opened.push(h.ed);
	return h;
}

export const pageOf = (ed: EditorInstance, i: number) => ed.deck.pages[i] as unknown as Record<string, unknown>;

export async function openPage(h: Harness, i: number): Promise<void> {
	const item = h.root.querySelectorAll<HTMLElement>('[data-role="page-item"]')[i];
	click(item ?? null);
	await tick();
}

/** Presses a button of the page panel, or flips a checkbox (the change a click on it makes). */
export async function press(h: Harness, r: string): Promise<void> {
	const node = role(h.root, r);
	if (node instanceof HTMLInputElement && node.type === "checkbox") {
		node.checked = !node.checked;
		node.dispatchEvent(new Event("change", { bubbles: true }));
	} else click(node);
	await tick();
}

export async function enter(h: Harness, r: string, value: string): Promise<void> {
	const f = role<HTMLInputElement | HTMLTextAreaElement>(h.root, r);
	if (!f) throw new Error(`the panel has no ${r}`);
	f.value = value;
	f.dispatchEvent(new Event("change", { bubbles: true }));
	await tick();
}

export async function swatch(h: Harness, hex: string): Promise<void> {
	click(role(h.root, "palette-swatch", ["data-color", hex]));
	await tick();
}

export const value = (h: Harness, r: string): string => (role<HTMLInputElement>(h.root, r) as HTMLInputElement).value;
export const checked = (h: Harness, r: string): boolean => (role<HTMLInputElement>(h.root, r) as HTMLInputElement).checked;
export const file = (size: string, name = "a.png", type = "image/png") => new File([size], name, { type });
export const undo = async (h: Harness): Promise<void> => {
	h.ed.undo();
	await tick();
};
