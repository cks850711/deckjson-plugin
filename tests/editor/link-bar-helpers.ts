/* Shared by the S09 editor tests: decks carrying links of each kind, an editor opened on one with a
   notice list, and ways to read and press the reminder bar. */
import { afterEach } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";
import { installFakeCanvas } from "../core/render-dom";
import { role, tick } from "./format-helpers";

installFakeCanvas();
export { role, tick };

export const NETWORK = "\\\\server\\share\\a.pdf";
export const FILE_HOST = "file://server/share/b.pdf";
export const UNUSUAL = "ftp://files.example/c";

const run = (text: string, url?: string) => ({ text, ...(url ? { link: { url } } : {}) });
const shape = (id: string, y: number, link?: unknown) => ({ id, type: "shape", shape: "rect", x: 10, y, w: 50, h: 30, fill: "E63946", ...(link ? { link } : {}) });

/** Page 1: a text with a protocol link in a run, a shape with a network link, a shape with a web link. Page 2: a script link and a plain one. The master holds a network link. */
export const linkDeck = (extra: Record<string, unknown> = {}) => ({
	format: "deckjson",
	version: 1,
	lang: "zh-TW",
	master: { on: true, elements: [shape("m1", 300, { url: NETWORK })] },
	pages: [
		{ id: "p1", elements: [{ id: "t1", type: "text", x: 50, y: 400, w: 300, h: 40, paras: [{ runs: [run("hello", UNUSUAL)] }] }, shape("s1", 60, { url: FILE_HOST }), shape("s2", 120, { url: "https://ok.example/x" })] },
		{ id: "p2", elements: [shape("s3", 60, { url: "javascript:alert(1)" }), shape("s4", 120, { url: "資料/報告.pdf" })] },
	],
	...extra,
});

export const plainDeck = () => ({
	format: "deckjson",
	version: 1,
	lang: "zh-TW",
	pages: [{ id: "p1", elements: [shape("a", 0, { url: "https://a.example" }), shape("b", 40, { url: "mailto:a@b.example" }), shape("c", 80, { url: "tel:+886123" }), shape("d", 120, { slide: 2 }), shape("e", 160, { url: "C:\\Files\\a.pdf" }), shape("f", 200, { url: "../附件.xlsx" })] }, { id: "p2", elements: [] }],
});

const opened: EditorInstance[] = [];
export function cleanUp(): void {
	afterEach(() => {
		for (const ed of opened.splice(0)) ed.destroy();
		document.body.replaceChildren();
	});
}

export interface Opened {
	ed: EditorInstance;
	root: HTMLDivElement;
	notices: string[];
}

export async function open(deck: unknown = linkDeck(), lang = "zh"): Promise<Opened> {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const notices: string[] = [];
	const ed = await mount(root, { deck: structuredClone(deck), lang, idPrefix: "t", zoom: 1, services: { notify: (m) => notices.push(m) } });
	opened.push(ed);
	return { ed, root, notices };
}

export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Waits past the pause the status bar takes after the last change before it counts again. */
export const settle = () => wait(350);
export const barNode = (root: Element) => role<HTMLElement>(root, "link-bar") as HTMLElement;
export const barText = (root: Element) => role<HTMLElement>(root, "link-bar-text")?.textContent ?? "";
export const press = (n: Element | null) => (n as HTMLElement).dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
export const rows = (root: Element) => Array.from(root.querySelectorAll<HTMLElement>('[data-role="link-row"]'));
/** The parts of a list row (page, address, button or mark), one space apart. */
export const rowText = (n: Element) => Array.from(n.children).map((c) => c.textContent ?? "").join(" ");
/** The link of an element of the editor's deck, wherever the element is. */
export function linkOf(ed: EditorInstance, id: string): unknown {
	const els = [...(ed.deck.master?.elements ?? []), ...ed.deck.pages.flatMap((p) => p.elements)];
	return (els.find((e) => e.id === id) as { link?: unknown } | undefined)?.link;
}
