/* Shared by the K39 editor tests: a three-page deck with a master, the page panel's two buttons
 * (templates and merge) pressed the way a person does, and files to hand to the file picker. */
import { afterEach } from "vitest";
import { deckToBytes } from "../../src/core/io/container";
import { mount, type EditorInstance } from "../../src/editor/index";
import { installFakeCanvas } from "../core/render-dom";
import { click, role, tick } from "./format-helpers";

installFakeCanvas();

export { click, role, tick };
export const wait = (ms = 80) => new Promise((r) => setTimeout(r, ms));

const opened: EditorInstance[] = [];
export function cleanUp(): void {
	afterEach(() => {
		for (const ed of opened.splice(0)) ed.destroy();
		document.body.replaceChildren();
	});
}

export const text = (id: string, extra: object = {}) => ({ id, type: "text", x: 100, y: 80, w: 300, h: 60, paras: [{ runs: [{ text: id }] }], ...extra });

export const deck = () => ({
	format: "deckjson",
	version: 1,
	title: "mine",
	lang: "zh-TW",
	master: { on: true, elements: [text("m1", { y: 660 })] },
	pages: [
		{ id: "p1", name: "main", elements: [text("t1")] },
		{ id: "p2", name: "second", section: "Part B", elements: [text("t2")] },
		{ id: "p3", name: "third", skip: true, elements: [] },
	],
});

/** A deck to merge in: two pages whose ids and one element id are the same as in `deck()`. */
export const other = (extra: object = {}) => ({
	format: "deckjson",
	version: 1,
	title: "theirs",
	lang: "zh-TW",
	master: { on: true, elements: [text("mm1")] },
	pages: [
		{ id: "p1", name: "in-one", bg: "E7F5FF", notes: "remember", section: "Merged A", elements: [text("t1"), text("dup"), text("dup")] },
		{ id: "p2", name: "in-two", bg: "FFF3BF", skip: true, noMaster: true, transition: { type: "push" }, elements: [text("t1")] },
	],
	...extra,
});

export const jsonFile = (value: unknown, name = "other.json"): File => new File([typeof value === "string" ? value : JSON.stringify(value)], name, { type: "application/json" });

export async function deckFile(value: unknown, name = "other.deck"): Promise<File> {
	const bytes = await deckToBytes(value as object);
	return new File([bytes as BlobPart], name);
}

export interface Harness {
	ed: EditorInstance;
	root: HTMLDivElement;
	notices: string[];
	files: (File | null)[];
	asked: string[];
}

export async function open(options: { lang?: string; deck?: unknown } = {}): Promise<Harness> {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const h: Harness = { ed: undefined as unknown as EditorInstance, root, notices: [], files: [], asked: [] };
	const services = {
		pickFile: (accept: string) => {
			h.asked.push(accept);
			return Promise.resolve(h.files.shift() ?? null);
		},
		notify: (m: string) => void h.notices.push(m),
	};
	h.ed = await mount(root, { deck: options.deck ?? deck(), lang: options.lang ?? "zh", idPrefix: "t", zoom: 1, services });
	opened.push(h.ed);
	return h;
}

export async function press(h: Harness, r: string): Promise<void> {
	click(role(h.root, r));
	await wait();
}
export const merge = async (h: Harness, file: File | null): Promise<void> => {
	h.files.push(file);
	await press(h, "merge-deck");
};
export const modal = (h: Harness): HTMLElement | null => role(h.root, "template-modal");
export const modalOpen = (h: Harness): boolean => {
	const m = modal(h);
	return !!m && !m.hidden;
};
export const options = (h: Harness): string[] => Array.from(h.root.querySelectorAll<HTMLElement>('[data-role="template-option"]')).map((n) => n.textContent.trim());
export async function choose(h: Harness, name: string): Promise<void> {
	click(role(h.root, "template-option", ["data-name", name]));
	await wait();
}
export async function openPage(h: Harness, i: number): Promise<void> {
	click(h.root.querySelectorAll<HTMLElement>('[data-role="page-item"]')[i] ?? null);
	await wait();
}
export const pages = (h: Harness): Record<string, unknown>[] => h.ed.deck.pages as unknown as Record<string, unknown>[];
export const ids = (h: Harness): string[] => h.ed.deck.pages.map((p) => p.id);
export const elIds = (h: Harness, i: number): string[] => (h.ed.deck.pages[i]?.elements ?? []).map((e) => e.id);
export const undo = async (h: Harness): Promise<void> => {
	h.ed.undo();
	await wait();
};
export const redo = async (h: Harness): Promise<void> => {
	h.ed.redo();
	await wait();
};
export const esc = (h: Harness): boolean => h.ed.handleKey(new KeyboardEvent("keydown", { key: "Escape", cancelable: true }));
