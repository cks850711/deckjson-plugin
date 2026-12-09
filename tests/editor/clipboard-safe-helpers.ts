/* Shared by the S04 editor tests: the spy and request probes, a paste that reports every error it
 * causes, and a clipboard of hostile elements. Importing this file installs the probes around every
 * test of the importing file. */
import { afterEach, beforeEach, expect, vi } from "vitest";
import { els, pasteIn, tick, wrap } from "./clipboard-helpers";
import type { Harness, Rec } from "./clipboard-helpers";

export { wrap };

export const SPY = "__djHits";
export const PAYLOADS = {
	img: `<img src=x onerror="${SPY}.push('img')">`,
	script: `<script>${SPY}.push('script')</script>`,
	svg: `"><svg onload="${SPY}.push('svg')">`,
	js: `javascript:${SPY}.push('js')`,
};
const EVENTS = ["error", "load", "click", "mouseover", "mouseenter", "focus", "input", "animationstart"];
export const WEB = "https://tracker.example.invalid/p.png";

export const hits: string[] = [];
export const requests: string[] = [];
const SRC = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src");
beforeEach(() => {
	hits.length = 0;
	requests.length = 0;
	(window as unknown as Record<string, unknown>)[SPY] = hits;
	// Every src set on an <img> is recorded; only data: values are passed on.
	Object.defineProperty(HTMLImageElement.prototype, "src", {
		configurable: true,
		get(this: HTMLImageElement): unknown {
			return SRC?.get?.call(this);
		},
		set(this: HTMLImageElement, v: unknown) {
			requests.push(`img:${typeof v === "string" ? v.slice(0, 40) : typeof v}`);
			if (String(v).startsWith("data:image/")) SRC?.set?.call(this, v);
		},
	});
	vi.spyOn(window, "fetch").mockImplementation((u) => {
		requests.push(`fetch:${typeof u === "string" ? u : "request"}`);
		return Promise.reject(new Error("blocked by the test"));
	});
	vi.spyOn(window, "open").mockImplementation((u) => {
		requests.push(`open:${typeof u === "string" ? u : "url"}`);
		return null;
	});
});
afterEach(() => {
	if (SRC) Object.defineProperty(HTMLImageElement.prototype, "src", SRC);
	vi.restoreAllMocks();
});

/** Fires what the payloads listen for on every node under `root` and clicks every link. `skip` is a
 *  selector of nodes to leave alone: the editor's own buttons do things when they are clicked (the
 *  toolbar adds elements), which has nothing to do with what a foreign deck brings. */
export async function provoke(root: Element, skip = ""): Promise<void> {
	for (const n of Array.from(root.querySelectorAll("*"))) {
		if (skip && n.matches(skip)) continue;
		for (const type of EVENTS) n.dispatchEvent(new Event(type));
		if (n instanceof HTMLAnchorElement) n.click();
	}
	await new Promise((resolve) => setTimeout(resolve, 50));
}

/** Everything that went wrong without being caught: a throw out of the dispatch, an error event on
 *  the window, a console.error. */
export async function quietPaste(h: Harness, text: string): Promise<{ e: Event | null; errors: string[] }> {
	const errors: string[] = [];
	const onError = (ev: Event): void => void errors.push(`error event: ${(ev as ErrorEvent).message}`);
	window.addEventListener("error", onError);
	const spy = vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void errors.push(`console.error: ${a.map(String).join(" ")}`));
	let e: Event | null = null;
	try {
		e = await pasteIn(h.root, text);
	} catch (err) {
		errors.push(`thrown: ${String(err)}`);
	}
	await tick();
	window.removeEventListener("error", onError);
	spy.mockRestore();
	return { e, errors };
}

export function attributeProblems(root: Element): string[] {
	const bad: string[] = [];
	for (const n of [root, ...Array.from(root.querySelectorAll("*"))]) {
		for (const a of Array.from(n.attributes)) {
			if (/^on/i.test(a.name)) bad.push(`${n.tagName}[${a.name}]`);
			if (a.name !== "title" && !/^(value|placeholder|aria-label|alt)$/.test(a.name) && /javascript:/i.test(a.value)) bad.push(`${n.tagName}[${a.name}=${a.value}]`);
		}
	}
	return bad;
}

export const json = (h: Harness): string => JSON.stringify(h.ed.debugState().deck);

/** What a successful paste leaves on the page: the element count and an undo step. */
export const untouched = (h: Harness, before: string, count: number): void => {
	expect(json(h)).toBe(before);
	expect(els(h.ed)).toHaveLength(count);
	expect(h.ed.history.canUndo()).toBe(false);
};

export function hostileList(): Rec[] {
	const { img, script, svg, js } = PAYLOADS;
	return [
		{ id: svg, type: "text", x: 10, y: 600, w: 400, h: 40, groupId: img, alt: img, paras: [{ runs: [{ text: img }, { text: script }, { text: svg }, { text: "go", link: { url: js } }] }], link: { url: js, tooltip: img } },
		{ id: img, type: "shape", shape: "rect", x: 10, y: 650, w: 200, h: 60, paras: [{ runs: [{ text: svg }, { text: img }] }], link: { url: js, tooltip: script }, alt: script },
		{ id: js, type: "table", x: 10, y: 720, colW: [150, 150], rowH: [30], cells: [[{ text: img }, { runs: [{ text: script, link: { url: js } }] }]] },
		{ id: "m1", type: "text", x: 300, y: 650, w: 300, h: 40, paras: [{ md: `[a](${js}) ${img}` }] },
	];
}
