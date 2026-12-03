/* Shared by the S03 editor tests: foreign HTML as a clipboard or a drag carries it, and what to
 * count to see that none of it reached the page. Importing this file also installs the S04 probes
 * (spy flag, image src and fetch and window.open recorders) around every test of the importing file. */
import { expect } from "vitest";
import { clipEvent, els } from "./clipboard-helpers";
import type { Harness } from "./clipboard-helpers";
import { SPY, WEB, attributeProblems, hits, json, provoke, requests } from "./clipboard-safe-helpers";

export { WEB, attributeProblems, hits, json, provoke, requests };

/** One hostile piece per kind of node or attribute that can run code or load something. */
export const PIECES = {
	script: `<script>${SPY}.push('script')</script>`,
	img: `<img src=x onerror="${SPY}.push('img')">`,
	svg: `<svg onload="${SPY}.push('svg')"></svg>`,
	iframe: `<iframe src="javascript:${SPY}.push('iframe')"></iframe>`,
	anchor: `<a href="javascript:${SPY}.push('anchor')">open</a>`,
	style: `<style>@import url(${WEB}/a.css);p{background:url(${WEB}/b.png)}</style>`,
	link: `<link rel="stylesheet" href="${WEB}/c.css">`,
	meta: `<meta http-equiv="refresh" content="0;url=javascript:${SPY}.push('meta')">`,
	object: `<object data="${WEB}/d.swf"></object>`,
	embed: `<embed src="${WEB}/e.swf">`,
	external: `<img src="${WEB}/f.png" width="1" height="1">`,
	handlers: `<div onclick="${SPY}.push('click')" onmouseover="${SPY}.push('hover')" onfocus="${SPY}.push('focus')" tabindex="0">text</div>`,
};

/** The page a browser puts on the clipboard when something is copied from a web page. */
export const HTML = `<html><body><!--StartFragment-->${Object.values(PIECES).join("")}<!--EndFragment--></body></html>`;

/** A table out of a spreadsheet or a web page, carrying the hostile pieces in its cells. */
export const HTML_TABLE = `<table><tr><td>${PIECES.img}</td><td>${PIECES.script}${PIECES.anchor}</td></tr></table>`;

/** A clipboard whose plain text is markup, as some programs put it. */
export const PLAIN_MARKUP = `${PIECES.img}${PIECES.script}${PIECES.svg}`;

export const DANGER = "script, iframe, object, embed, link, meta, style, base, form, [onerror], [onload], [onclick], [onmouseover], [onfocus], a[href], img[src], source, video[src]";

/** What counts as dangerous on the page, as a list of strings: compare before and after. */
export function danger(): string[] {
	// A picture of the deck is drawn from its own data: URL, which is not a way out.
	const own = (n: Element): boolean => /^data:image\//.test(n.getAttribute("src") ?? "");
	return Array.from(document.querySelectorAll(DANGER)).filter((n) => !own(n)).map((n) => `${n.tagName}${n.getAttribute("src") ? ` src=${String(n.getAttribute("src")).slice(0, 30)}` : ""}${n.getAttribute("href") ? ` href=${String(n.getAttribute("href"))}` : ""}`);
}

/** A paste carrying `data` (a type to text map) dispatched on `target`. */
export function paste(target: Element, data: Record<string, string>): Event {
	const e = clipEvent("paste", data);
	target.dispatchEvent(e);
	return e;
}

/** A drop carrying `data`, as a drag from a web page or another program leaves it. */
export function drop(data: Record<string, string>, type: "dragover" | "drop" = "drop"): Event {
	const e = new Event(type, { bubbles: true, cancelable: true });
	const dt = { files: [] as never[], items: [] as never[], types: Object.keys(data), getData: (t: string) => data[t] ?? "" };
	return Object.assign(e, { dataTransfer: dt, clientX: 150, clientY: 100 });
}

export const tickMs = (ms = 30): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Waits until the deck's page holds `count` elements, or `settle` ms: a pasted table (K23) is measured
 *  asynchronously before it is inserted. */
export async function untilCount(h: Harness, count: number, settle = 1000): Promise<void> {
	const start = Date.now();
	while (els(h.ed).length !== count && Date.now() - start < settle) await tickMs(5);
}

/** Everything that must hold after a foreign HTML went by: nothing ran, nothing was asked for, no
 *  node or attribute that can run or load was added, and no event attribute exists anywhere. */
export async function expectNothingRan(before: string[], provoking = true): Promise<void> {
	// A picture of the deck is not a way out and its stand-in data cannot be decoded: it is not provoked.
	if (provoking) await provoke(document.body);
	expect(hits).toEqual([]);
	expect(requests.filter((r) => !r.startsWith("img:data:image/"))).toEqual([]);
	expect(danger()).toEqual(before);
	expect(attributeProblems(document.body)).toEqual([]);
}

/** The deck and the undo history are as they were, and no element came or went. */
export function expectDeckAsBefore(h: Harness, before: string, count: number): void {
	expect(json(h)).toBe(before);
	expect(els(h.ed)).toHaveLength(count);
	expect(h.ed.history.canUndo()).toBe(false);
}
