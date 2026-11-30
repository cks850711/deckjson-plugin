/* Shared by the K12 editor tests: a stand-in for picture decoding, a small deck with one picture,
 * and ways to open an editor and to build drop and paste events. */
import { afterEach, beforeEach } from "vitest";
import { mount, type EditorInstance, type EditorServices } from "../../src/editor/index";
import { installFakeCanvas } from "../core/render-dom";

installFakeCanvas();

/* happy-dom does not decode pictures, so Image is replaced by one that reads the size from the file's
   own text ("400x200"); the text "bad" is a picture that cannot be decoded. */
class FakeImage {
	naturalWidth = 0;
	naturalHeight = 0;
	onload: (() => void) | null = null;
	onerror: (() => void) | null = null;
	set src(url: string) {
		const text = atob(url.slice(url.indexOf(",") + 1));
		const m = /^(\d+)x(\d+)$/.exec(text);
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
/** Call once per test file: swaps Image for the stand-in and puts everything back after each test. */
export function useFakeImage(): void {
	beforeEach(() => {
		Object.defineProperty(window, "Image", { value: FakeImage, configurable: true, writable: true });
	});
	afterEach(() => {
		Object.defineProperty(window, "Image", { value: realImage, configurable: true, writable: true });
		for (const ed of opened.splice(0)) ed.destroy();
		document.body.replaceChildren();
	});
}

export const deck = {
	format: "deckjson",
	version: 1,
	lang: "zh-TW",
	pages: [
		{
			id: "p1",
			elements: [
				{ id: "t1", type: "text", x: 100, y: 80, w: 300, h: 60, paras: [{ runs: [{ text: "A" }] }] },
				{ id: "im1", type: "image", x: 50, y: 300, w: 200, h: 100, natW: 400, natH: 200, dataUrl: "data:image/png;base64,AAAA" },
			],
		},
		{ id: "p2", elements: [] },
	],
};

export const opened: EditorInstance[] = [];

export interface Harness {
	ed: EditorInstance;
	root: HTMLDivElement;
	asked: string[];
	notices: string[];
	queue: (File | null)[];
}

export async function open(extra: { services?: EditorServices | null; focus?: boolean } = {}): Promise<Harness> {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const h: Harness = { ed: undefined as unknown as EditorInstance, root, asked: [], notices: [], queue: [] };
	const services: EditorServices = {
		pickFile: (accept) => {
			h.asked.push(accept);
			return Promise.resolve(h.queue.shift() ?? null);
		},
		notify: (m) => h.notices.push(m),
	};
	const ed = await mount(root, { deck, lang: "zh", idPrefix: "t", zoom: 1, services: extra.services === null ? undefined : (extra.services ?? services), ...(extra.focus === undefined ? {} : { focus: extra.focus }) });
	opened.push(ed);
	h.ed = ed;
	return h;
}

export const file = (size: string, name = "a.png", type = "image/png") => new File([size], name, { type });
export const role = (root: Element, r: string) => root.querySelector<HTMLElement>(`[data-role="${r}"]`) as HTMLElement;
export const click = (n: HTMLElement) => n.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
export const wait = (ms = 150) => new Promise((r) => setTimeout(r, ms));
export type Rec = Record<string, unknown>;
export const els = (ed: EditorInstance) => ed.elements() as unknown as Rec[];
export const last = (ed: EditorInstance) => els(ed).at(-1) as Rec;
export const pngBase64 = (text: string) => btoa(text);

export function dropEvent(type: string, files: File[], at: { x: number; y: number }): Event {
	const e = new Event(type, { bubbles: true, cancelable: true });
	const dt = { files, types: files.length ? ["Files"] : [], getData: () => "" };
	return Object.assign(e, { dataTransfer: dt, clientX: at.x, clientY: at.y });
}

export function pasteEvent(files: File[], extra: { text?: string; html?: string } = {}): Event {
	const e = new Event("paste", { bubbles: true, cancelable: true });
	const data: Record<string, string> = {};
	if (extra.text !== undefined) data["text/plain"] = extra.text;
	if (extra.html !== undefined) data["text/html"] = extra.html;
	const cd = {
		items: files.map((f) => ({ kind: "file", type: f.type, getAsFile: () => f })),
		files,
		types: [...Object.keys(data), ...(files.length ? ["Files"] : [])],
		getData: (t: string) => data[t] ?? "",
	};
	return Object.assign(e, { clipboardData: cd });
}

