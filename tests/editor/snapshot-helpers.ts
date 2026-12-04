/* Shared by the K40 editor tests: an editor on a three-page deck whose shell hands out `saveFile`
 * and `notify` that write down what they are given, and the snapshot dialog worked the way a person
 * works it. The pixel step is faked in the test files (snapshot-fake.ts). */
import { afterEach, beforeEach } from "vitest";
import JSZip from "jszip";
import { mount, type EditorInstance, type EditorServices } from "../../src/editor/index";
import { installFakeCanvas } from "../core/render-dom";
import { resetFake } from "./snapshot-fake";
import { click, role, tick } from "./format-helpers";

installFakeCanvas();
export { click, role, tick };
export const wait = (ms = 60) => new Promise((r) => setTimeout(r, ms));

const opened: EditorInstance[] = [];
export function cleanUp(): void {
	beforeEach(resetFake);
	afterEach(() => {
		for (const ed of opened.splice(0)) ed.destroy();
		document.body.replaceChildren();
	});
}

export const text = (id: string, s = id, extra: object = {}) => ({ id, type: "text", x: 100, y: 80, w: 300, h: 60, paras: [{ runs: [{ text: s }] }], ...extra });

export const deck = (extra: object = {}) => ({
	format: "deckjson",
	version: 1,
	title: "mine",
	lang: "zh-TW",
	master: { on: true, elements: [text("m1", "from the master", { y: 660 })] },
	pages: [
		{ id: "p1", name: "main", bg: "E7F5FF", elements: [text("t1", "page one")] },
		{ id: "p2", name: "second", bg: "FFF3BF", skip: true, section: "Part B", elements: [text("t2", "page two")] },
		{ id: "p3", name: "third", bg: "D3F9D8", elements: [] },
	],
	...extra,
});

export interface Saved {
	name: string;
	blob: Blob;
}
export interface Harness {
	ed: EditorInstance;
	root: HTMLDivElement;
	saved: Saved[];
	notices: string[];
}

export async function open(options: { lang?: string; deck?: unknown; services?: (h: Harness) => EditorServices; idPrefix?: string } = {}): Promise<Harness> {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const h: Harness = { ed: undefined as unknown as EditorInstance, root, saved: [], notices: [] };
	const services: EditorServices = options.services
		? options.services(h)
		: {
				saveFile: (name: string, data: Blob) => {
					h.saved.push({ name, blob: data });
				},
				notify: (m: string) => void h.notices.push(m),
			};
	h.ed = await mount(root, { deck: options.deck ?? deck(), lang: options.lang ?? "zh", idPrefix: options.idPrefix ?? "t", zoom: 1, services });
	opened.push(h.ed);
	return h;
}

export async function press(h: Harness, r: string): Promise<void> {
	click(role(h.root, r));
	await wait();
}
export const modal = (h: Harness): HTMLElement | null => role(h.root, "snap-modal");
export const modalOpen = (h: Harness): boolean => {
	const m = modal(h);
	return !!m && !m.hidden;
};
export const format = async (h: Harness, f: "png" | "jpeg"): Promise<void> => {
	click(role(h.root, "snap-format", ["data-format", f]));
	await wait(0);
};
export const scaleTo = (h: Harness, v: number): void => {
	const s = role<HTMLSelectElement>(h.root, "snap-scale");
	if (!s) throw new Error("no resolution list");
	s.value = String(v);
	s.dispatchEvent(new Event("change", { bubbles: true }));
};
export const chosen = (h: Harness): { format: string | undefined; scale: string | undefined } => ({
	format: Array.from(h.root.querySelectorAll<HTMLInputElement>('[data-role="snap-format"]')).find((n) => n.checked)?.dataset.format,
	scale: role<HTMLSelectElement>(h.root, "snap-scale")?.value,
});
export const scales = (h: Harness): string[] => Array.from(role<HTMLSelectElement>(h.root, "snap-scale")?.options ?? []).map((o) => o.value);
export const esc = (h: Harness): boolean => h.ed.handleKey(new KeyboardEvent("keydown", { key: "Escape", cancelable: true }));
export const openPage = async (h: Harness, i: number): Promise<void> => {
	click(h.root.querySelectorAll<HTMLElement>('[data-role="page-item"]')[i] ?? null);
	await wait();
};
export const text0 = async (blob: Blob): Promise<string> => new TextDecoder().decode(await blob.arrayBuffer());
export const zipNames = async (blob: Blob): Promise<string[]> => Object.keys((await JSZip.loadAsync(await blob.arrayBuffer())).files);
export const zipText = async (blob: Blob, name: string): Promise<string> => (await (await JSZip.loadAsync(await blob.arrayBuffer())).file(name)?.async("string")) ?? "";
