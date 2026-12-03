/* Shared by the K23 editor tests: a stand-in for page layout (happy-dom measures nothing), the table
 * html that spreadsheets, documents and web pages put on the clipboard, and a paste that waits for the
 * table to arrive (it is measured asynchronously). */
import { afterEach, beforeEach } from "vitest";
import { clipEvent, els, type Harness, type Rec } from "./clipboard-helpers";

export const PNG_A = "data:image/png;base64,iVBORw0KGgo=";
export const PNG_B = "data:image/png;base64,iVBORw0KGgp=";
export const IMG_A = `<img src="${PNG_A}" width="48" height="32">`;
export const IMG_B = `<img src="${PNG_B}" width="32" height="32">`;

/* The stand-in layout: a cell is as wide as 8 px per character plus its 6 px of padding, and 20 px
   high; a picture is as big as its width and height attributes, and sits 2 px below the top of its
   cell. Only what the paste reads is faked. */
const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
const saved: Record<string, PropertyDescriptor | undefined> = {};
const px = (n: HTMLElement, a: string): number => Number(n.getAttribute(a) ?? 0);
const widthOf = (n: HTMLElement): number => {
	if (n.tagName === "IMG") return px(n, "width");
	if (n.tagName !== "TD" && n.tagName !== "TH") return 0;
	const attr = n.getAttribute("width") ?? "";
	if (attr.includes("%")) return 777; // a share of a box that was widened: a recognisable wrong answer
	if (Number(attr)) return Number(attr);
	const pics = Array.from(n.querySelectorAll("img")).map((i) => px(i, "width"));
	return Math.max(8 * (n.textContent ?? "").length + 6, ...pics);
};
const heightOf = (n: HTMLElement): number => {
	if (n.tagName === "IMG") return px(n, "height");
	if (n.tagName !== "TD" && n.tagName !== "TH") return 0;
	const pics = Array.from(n.querySelectorAll("img")).reduce((a, i) => a + px(i, "height") + 4, 0);
	return 20 + pics;
};

export function useFakeLayout(): void {
	beforeEach(() => {
		for (const key of ["offsetWidth", "offsetHeight", "getBoundingClientRect"]) saved[key] = Object.getOwnPropertyDescriptor(proto, key);
		Object.defineProperty(proto, "offsetWidth", { configurable: true, get(this: HTMLElement) { return widthOf(this); } });
		Object.defineProperty(proto, "offsetHeight", { configurable: true, get(this: HTMLElement) { return heightOf(this); } });
		Object.defineProperty(proto, "getBoundingClientRect", {
			configurable: true,
			value(this: HTMLElement) {
				const top = this.tagName === "IMG" ? 2 : 0;
				return { top, left: 0, width: widthOf(this), height: heightOf(this), right: widthOf(this), bottom: top + heightOf(this), x: 0, y: top };
			},
		});
	});
	afterEach(() => {
		for (const [key, d] of Object.entries(saved)) {
			if (d) Object.defineProperty(proto, key, d);
			else delete proto[key];
		}
	});
}

export const page = (body: string): string => `<meta charset="utf-8">${body}`;
export const td = (text: string, attr = ""): string => `<td ${attr}>${text}</td>`;
export const table = (rows: string[][], attr = ""): string => page(`<table ${attr}><tbody>${rows.map((r) => `<tr>${r.join("")}</tr>`).join("")}</tbody></table>`);

export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Pastes `data` on the editor's root and waits for the element count to change (or `settle` ms). */
export async function pasteTable(h: Harness, data: Record<string, string>, settle = 1000): Promise<{ e: Event; added: Rec[] }> {
	const before = els(h.ed).length;
	const e = clipEvent("paste", data);
	h.root.dispatchEvent(e);
	const start = Date.now();
	while (els(h.ed).length === before && Date.now() - start < settle) await sleep(5);
	await sleep(5);
	return { e, added: els(h.ed).slice(before) };
}

export const htmlOf = (html: string): Record<string, string> => ({ "text/html": html });

export const tableOf = (added: Rec[]): Rec => added.find((e) => e.type === "table") as Rec;
export const cellsOf = (t: Rec): Rec[][] => t.cells as Rec[][];
