/* Shared by the K37 editor tests: a two-page deck with two reserved zones, a shell that records what the
 * editor asks of it (messages, questions, saved files, the remembered profile), and ways to operate the
 * whole-deck settings dialog the way a person does. */
import { afterEach } from "vitest";
import type { Profile } from "../../src/core/model/profile";
import { mount, type EditorInstance } from "../../src/editor/index";
import { installFakeCanvas } from "../core/render-dom";
import { click, role, tick } from "./format-helpers";

installFakeCanvas();

export { click, role, tick };
export type Rec = Record<string, unknown>;

export const baseDeck = () => ({
	format: "deckjson",
	version: 1,
	title: "settings",
	lang: "zh-TW",
	stage: { w: 1280, h: 720 },
	zones: [
		{ name: "Logo", x: 960, y: 20, w: 280, h: 90 },
		{ name: "footer", x: 0, y: 660, w: 1280, h: 60 },
	],
	pages: [
		{ id: "d1", elements: [{ id: "t1", type: "text", x: 100, y: 80, w: 300, h: 60, paras: [{ runs: [{ text: "Hello" }] }] }] },
		{ id: "d2", elements: [] },
	],
});

const opened: EditorInstance[] = [];
/** Call once per test file. */
export function cleanUp(): void {
	afterEach(() => {
		for (const ed of opened.splice(0)) ed.destroy();
		document.body.replaceChildren();
	});
}

export interface Harness {
	ed: EditorInstance;
	root: HTMLDivElement;
	notices: string[];
	asked: string[];
	/** Answers to the questions, first in first out; an empty queue answers no. */
	answers: boolean[];
	saved: { name: string; blob: Blob }[];
	/** Every call of `rememberProfile`, in order. */
	remembered: (Profile | null)[];
	/** What the file picker hands out, first in first out. */
	files: (File | null)[];
	/** What `rememberProfile` returns. */
	canRemember: boolean;
}

interface Options {
	deck?: Rec;
	lang?: string;
	settings?: Rec;
	/** Leave `rememberProfile` out of the services. */
	noRemember?: boolean;
}

export async function open(o: Options = {}): Promise<Harness> {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const h: Harness = { ed: undefined as unknown as EditorInstance, root, notices: [], asked: [], answers: [], saved: [], remembered: [], files: [], canRemember: true };
	const services = {
		notify: (m: string) => void h.notices.push(m),
		confirm: (m: string) => (h.asked.push(m), Promise.resolve(h.answers.shift() ?? false)),
		pickFile: () => Promise.resolve(h.files.shift() ?? null),
		saveFile: (name: string, blob: Blob) => void h.saved.push({ name, blob }),
		...(o.noRemember ? {} : { rememberProfile: (p: Profile | null) => (h.remembered.push(p), h.canRemember) }),
	};
	h.ed = await mount(root, { deck: o.deck ?? baseDeck(), lang: o.lang ?? "zh", idPrefix: "t", zoom: 1, services, ...(o.settings ? { settings: o.settings } : {}) });
	opened.push(h.ed);
	return h;
}

export const openDialog = async (h: Harness): Promise<void> => {
	click(role(h.root, "deck-open"));
	await tick();
};
export const isOpen = (h: Harness): boolean => {
	const m = role(h.root, "deck-modal");
	return !!m && !m.hidden;
};
export const deckOf = (h: Harness) => h.ed.deck as unknown as Rec;

/** Presses a button of the dialog, or flips a checkbox (the change a click on it makes). */
export async function press(h: Harness, r: string, attr?: [string, string]): Promise<void> {
	const node = role(h.root, r, attr);
	if (!node) throw new Error(`the dialog has no ${r}`);
	if (node instanceof HTMLInputElement && node.type === "checkbox") {
		node.checked = !node.checked;
		node.dispatchEvent(new Event("change", { bubbles: true }));
	} else click(node);
	await tick();
}

/** Types into a box and enters it. */
export async function enter(h: Harness, r: string, value: string, attr?: [string, string]): Promise<void> {
	const f = role<HTMLInputElement | HTMLSelectElement>(h.root, r, attr);
	if (!f) throw new Error(`the dialog has no ${r}`);
	f.value = value;
	f.dispatchEvent(new Event("change", { bubbles: true }));
	await tick();
}

export const valueOf = (h: Harness, r: string, attr?: [string, string]): string => (role<HTMLInputElement>(h.root, r, attr) as HTMLInputElement).value;
export const checkedOf = (h: Harness, r: string, attr?: [string, string]): boolean => (role<HTMLInputElement>(h.root, r, attr) as HTMLInputElement).checked;
export const hf = (k: string): [string, string] => ["data-hf", k];
export const zoneField = (k: string): [string, string] => ["data-zone-field", k];
export async function swatch(h: Harness, hex: string): Promise<void> {
	click(role(h.root, "palette-swatch", ["data-color", hex]));
	await tick();
}
export const undo = async (h: Harness): Promise<void> => {
	h.ed.undo();
	await tick();
};
export const zonesDrawn = (h: Harness) => Array.from(h.root.querySelectorAll<HTMLElement>('[data-role="safe-zone"]'));
export const sizeOf = (h: Harness): { w: number; h: number } => ({ ...(deckOf(h).stage as { w: number; h: number }) });
