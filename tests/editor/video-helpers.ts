/* Shared by the K36 editor tests: stand-ins for opening a video and drawing a frame of it (happy-dom
 * does neither), a deck with a connected and a local video, and a shell whose file picker answers from
 * a queue. A "video file" is chosen by its name: `wide.mp4` is a lit 320x180 video of 2.4 s, `box.mp4`
 * a 240x180 one of 3.6 s, `big.mp4` a 3000x1000 one, `black.mp4` draws nothing, `broken.mp4` cannot be
 * opened and `mute.mp4` opens but reports no size. */
import { afterEach, beforeEach } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";
import { installFakeCanvas } from "../core/render-dom";

installFakeCanvas();

interface Spec {
	duration: number;
	w: number;
	h: number;
	lit: boolean;
}
const SPECS: Record<string, Spec | null> = {
	"wide.mp4": { duration: 2.4, w: 320, h: 180, lit: true },
	"box.mp4": { duration: 3.6, w: 240, h: 180, lit: true },
	"big.mp4": { duration: 100, w: 3000, h: 1000, lit: true },
	"black.mp4": { duration: 1, w: 160, h: 90, lit: false },
	"mute.mp4": { duration: 5, w: 0, h: 0, lit: false },
	"broken.mp4": null,
};

/** Every seek that was asked for, in order, and every frame that was encoded as `[type, quality, w, h]`. */
export const seeks: number[] = [];
export const encoded: [string, number | undefined, number, number][] = [];
/** How many object URLs were made and given back. */
export const urls = { made: 0, revoked: 0 };

const byUrl = new Map<string, Spec | null>();

class FakeVideo {
	preload = "";
	muted = false;
	playsInline = false;
	duration = Number.NaN;
	videoWidth = 0;
	videoHeight = 0;
	spec: Spec | null = null;
	onerror: (() => void) | null = null;
	onloadedmetadata: (() => void) | null = null;
	onseeked: (() => void) | null = null;
	set src(u: string) {
		this.spec = byUrl.get(u) ?? null;
		setTimeout(() => {
			if (!this.spec) return void this.onerror?.();
			this.duration = this.spec.duration;
			this.videoWidth = this.spec.w;
			this.videoHeight = this.spec.h;
			this.onloadedmetadata?.();
		}, 0);
	}
	set currentTime(t: number) {
		seeks.push(t);
		setTimeout(() => this.onseeked?.(), 0);
	}
	removeAttribute(): void {
		/* nothing: the address is left as it is */
	}
}

type Canvas = HTMLCanvasElement & { lit?: boolean };
const proto = HTMLCanvasElement.prototype as unknown as { getContext: unknown; toDataURL: unknown };
const realGet = proto.getContext;
const realUrl = proto.toDataURL;
type Create = (this: Document, tag: string, o?: ElementCreationOptions) => HTMLElement;
const realCreate: Create = Reflect.get<Record<string, unknown>, string>(document as unknown as Record<string, unknown>, "createElement") as Create;
const NOOPS = ["fillRect", "beginPath", "moveTo", "lineTo", "closePath", "fill", "fillText"];

function fakeContext(canvas: Canvas) {
	const base = (realGet as (this: Canvas, kind: string) => object).call(canvas, "2d");
	const ctx = Object.create(base) as Record<string, unknown>;
	for (const n of NOOPS) ctx[n] = () => undefined;
	ctx.drawImage = (src: { spec?: Spec | null }) => {
		canvas.lit = !!src.spec?.lit;
	};
	ctx.getImageData = (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4).fill(canvas.lit ? 200 : 0) });
	return ctx;
}

/** Call once per test file: swaps the video element, the canvas and object URLs for the stand-ins, puts them back after each test. */
export function useFakeVideo(): void {
	beforeEach(() => {
		seeks.length = 0;
		encoded.length = 0;
		urls.made = 0;
		urls.revoked = 0;
		byUrl.clear();
		proto.getContext = function (this: Canvas) {
			return fakeContext(this);
		};
		proto.toDataURL = function (this: Canvas, type = "image/png", quality?: number) {
			encoded.push([type, quality, this.width, this.height]);
			return `data:${type};base64,${btoa(`${String(this.width)}x${String(this.height)}${this.lit === false ? "-black" : ""}`)}`;
		};
		Reflect.set(document, "createElement", (tag: string, o?: ElementCreationOptions) => (tag === "video" ? (new FakeVideo() as unknown as HTMLElement) : realCreate.call(document, tag, o)));
		let n = 0;
		Object.assign(URL, {
			createObjectURL: (f: File) => {
				const u = `blob:fake-${String(++n)}`;
				byUrl.set(u, f.name in SPECS ? (SPECS[f.name] ?? null) : null);
				urls.made++;
				return u;
			},
			revokeObjectURL: () => void urls.revoked++,
		});
	});
	afterEach(() => {
		proto.getContext = realGet;
		proto.toDataURL = realUrl;
		Reflect.deleteProperty(document, "createElement");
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
				{ id: "v1", type: "video", mode: "online", embed: "https://www.youtube.com/embed/aqz-KE-bpKQ", x: 100, y: 200, w: 480, h: 270, cover: "data:image/png;base64,AAAA" },
				{ id: "v2", type: "video", mode: "local", src: { name: "old-clip.mp4", durationSec: 75, natW: 640, natH: 480 }, x: 700, y: 200, w: 400, h: 300, cover: "data:image/png;base64,BBBB" },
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
	/** What the file picker hands out, first in first out; an empty queue is a cancelled picker. */
	queue: (File | null)[];
}

export async function open(options: { lang?: string; picker?: boolean } = {}): Promise<Harness> {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const h: Harness = { ed: undefined as unknown as EditorInstance, root, asked: [], notices: [], queue: [] };
	const services = {
		...(options.picker === false ? {} : { pickFile: (accept: string) => (h.asked.push(accept), Promise.resolve(h.queue.shift() ?? null)) }),
		notify: (m: string) => void h.notices.push(m),
	};
	h.ed = await mount(root, { deck: structuredClone(deck), lang: options.lang ?? "zh", idPrefix: "t", zoom: 1, services });
	opened.push(h.ed);
	return h;
}

export const video = (name: string) => new File(["x"], name, { type: "video/mp4" });
export const picture = (name: string, type: string) => new File([name], name, { type });
export const role = <T extends HTMLElement = HTMLElement>(root: Element, r: string): T => root.querySelector<T>(`[data-role="${r}"]`) as T;
export const has = (root: Element, r: string): boolean => root.querySelector(`[data-role="${r}"]`) !== null;
export const click = (n: Element | null) => (n as HTMLElement).dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
export const wait = (ms = 40) => new Promise((r) => setTimeout(r, ms));
export type Rec = Record<string, unknown>;
export const els = (ed: EditorInstance) => ed.elements() as unknown as Rec[];
export const byId = (ed: EditorInstance, id: string) => els(ed).find((e) => e.id === id) as Rec;
export const last = (ed: EditorInstance) => els(ed).at(-1) as Rec;
export const type = (input: HTMLInputElement, value: string): void => {
	input.value = value;
};
export const change = (input: HTMLInputElement, value: string): void => {
	input.value = value;
	input.dispatchEvent(new Event("change", { bubbles: true }));
};
export const tab = (root: Element, name: string): void => void click(root.querySelector(`[data-role="prop-tab"][data-tab="${name}"]`));
export const isOpen = (root: Element): boolean => {
	const m = root.querySelector<HTMLElement>('[data-role="video-modal"]');
	return !!m && !m.hidden;
};
export const key = (ed: EditorInstance, k: string, mods: KeyboardEventInit = {}): KeyboardEvent => {
	const e = new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...mods });
	ed.handleKey(e);
	return e;
};
