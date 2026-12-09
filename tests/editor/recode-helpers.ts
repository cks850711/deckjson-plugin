/* Shared by the K35 editor tests: stand-ins for decoding and encoding pictures (happy-dom does
 * neither), a deck with pictures of every kind the sizes treat differently, and ways to open an editor
 * on it with a shell whose questions are answered from a queue. A "picture" here is the text
 * `WxH[a][n]#padding` in base64: `a` has transparent pixels, `n` is noise that encoding cannot make
 * smaller, and the padding is what makes the original large. */
import { afterEach, beforeEach } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";
import { installFakeCanvas } from "../core/render-dom";

installFakeCanvas();

/** A data URL of a fake picture. `bytes` is how long the padding is: the original's size. */
export function pic(w: number, h: number, flags = "", type = "image/png", bytes = Math.round(w * h * 0.2)): string {
	return `data:${type};base64,${btoa(`${w}x${h}${flags}#${"x".repeat(bytes)}`)}`;
}

const SPEC = /^(\d+)x(\d+)(a?)(n?)#(x*)$/;
interface Spec {
	w: number;
	h: number;
	alpha: boolean;
	noisy: boolean;
	pad: number;
}
const specOf = (url: string): Spec | null => {
	const m = SPEC.exec(atob(url.slice(url.indexOf(",") + 1)));
	return m ? { w: Number(m[1]), h: Number(m[2]), alpha: m[3] === "a", noisy: m[4] === "n", pad: (m[5] ?? "").length } : null;
};

class FakeImage {
	naturalWidth = 0;
	naturalHeight = 0;
	spec: Spec | null = null;
	onload: (() => void) | null = null;
	onerror: (() => void) | null = null;
	set src(url: string) {
		this.spec = specOf(url);
		setTimeout(() => {
			if (!this.spec) return void this.onerror?.();
			this.naturalWidth = this.spec.w;
			this.naturalHeight = this.spec.h;
			this.onload?.();
		}, 0);
	}
}

type Canvas = HTMLCanvasElement & { origin?: Spec };
const realImage = window.Image;
const proto = HTMLCanvasElement.prototype as unknown as { getContext: unknown; toDataURL: unknown };
const realGet = proto.getContext;
const realUrl = proto.toDataURL;

/** What was encoded, in order: `[type, quality, width, height]`. */
export const encoded: [string, number | undefined, number, number][] = [];

/** The stand-in context of the render tests (it can measure text) with drawing and reading pixels added. */
function fakeContext(canvas: Canvas) {
	const base = (realGet as (this: Canvas, kind: string) => object).call(canvas, "2d");
	return Object.assign(Object.create(base) as object, {
		imageSmoothingQuality: "low",
		drawImage(src: FakeImage | Canvas) {
			canvas.origin = src instanceof FakeImage ? (src.spec ?? undefined) : src.origin;
		},
		getImageData: (_x: number, _y: number, w: number, h: number) => {
			const data = new Uint8ClampedArray(w * h * 4).fill(255);
			if (canvas.origin?.alpha) for (let i = 3; i < data.length; i += 4) data[i] = 0;
			return { data };
		},
	});
}

/** Call once per test file: swaps Image and the canvas for the stand-ins, puts them back after each test. */
export function useFakeCodec(): void {
	beforeEach(() => {
		encoded.length = 0;
		Object.defineProperty(window, "Image", { value: FakeImage, configurable: true, writable: true });
		proto.getContext = function (this: Canvas) {
			return fakeContext(this);
		};
		proto.toDataURL = function (this: Canvas, type = "image/png", quality?: number) {
			encoded.push([type, quality, this.width, this.height]);
			const o = this.origin;
			const pad = o?.noisy ? o.pad + 100 : Math.round(this.width * this.height * 0.05);
			return pic(this.width, this.height, `${o?.alpha ? "a" : ""}${o?.noisy ? "n" : ""}`, type, pad);
		};
	});
	afterEach(() => {
		Object.defineProperty(window, "Image", { value: realImage, configurable: true, writable: true });
		proto.getContext = realGet;
		proto.toDataURL = realUrl;
		for (const ed of opened.splice(0)) ed.destroy();
		document.body.replaceChildren();
	});
}

const opened: EditorInstance[] = [];

export interface Shell {
	ed: EditorInstance;
	root: HTMLDivElement;
	/** What the shell was asked, and what it was told. */
	asked: string[];
	told: string[];
	/** The answers to the questions, first in first out; an empty queue answers no. */
	answers: boolean[];
}

export async function open(deck: unknown, options: { confirm?: boolean; lang?: string } = {}): Promise<Shell> {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const s: Shell = { ed: undefined as unknown as EditorInstance, root, asked: [], told: [], answers: [] };
	const services = {
		notify: (m: string) => void s.told.push(m),
		...(options.confirm === false ? {} : { confirm: (m: string) => (s.asked.push(m), Promise.resolve(s.answers.shift() ?? false)) }),
	};
	s.ed = await mount(root, { deck: structuredClone(deck), lang: options.lang ?? "zh", idPrefix: "t", zoom: 1, services });
	opened.push(s.ed);
	return s;
}

export const wait = (ms = 20) => new Promise((r) => setTimeout(r, ms));
export const tick = () => wait(0);
export const role = <T extends HTMLElement = HTMLElement>(root: Element, r: string, attr?: [string, string]): T | null => root.querySelector<T>(`[data-role="${r}"]${attr ? `[${attr[0]}="${attr[1]}"]` : ""}`);
export const roles = (root: Element, r: string): HTMLElement[] => Array.from(root.querySelectorAll<HTMLElement>(`[data-role="${r}"]`));
export const click = (n: Element | null) => (n as HTMLElement).dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
export const dump = (ed: EditorInstance): unknown => JSON.parse(JSON.stringify(ed.debugState().deck));
export const clickTab = (root: Element, tab: string): void => void click(root.querySelector(`[data-role="prop-tab"][data-tab="${tab}"]`));
