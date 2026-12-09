/* Shared by the C01 editor tests: the chart deck of the C02 tests with two maps in it, a shell that
 * records what the editor tells and asks (messages, map-name questions) and hands out map files, and
 * ways to work the option JSON page of the chart window the way a person does. */
import { afterEach } from "vitest";
import { isCssColor } from "../../src/core/model/css-color";
import { mount, type EditorInstance } from "../../src/editor/index";
import { installFakeCanvas } from "../core/render-dom";
import { chartDeck, click, role, type Rec } from "./chart-helpers";

installFakeCanvas();

export { click, role };
export type { Rec };

const square = (name: string) => ({ type: "Feature", properties: { name }, geometry: { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] } });
export const GEO = { type: "FeatureCollection", features: [square("North"), square("South")] };

export interface JsonHarness {
	ed: EditorInstance;
	root: HTMLDivElement;
	notices: string[];
	/** The questions of `prompt`, as asked. */
	prompts: { message: string; def: string }[];
	/** Answers to the map-name question, first in first out; an empty queue cancels. */
	answers: (string | null)[];
	/** What the file picker hands out, first in first out. */
	files: (File | null)[];
}

const opened: EditorInstance[] = [];
export function cleanUp(): void {
	afterEach(() => {
		for (const ed of opened.splice(0)) ed.destroy();
		document.body.replaceChildren();
	});
}

export async function open(o: { maps?: boolean; option?: Rec } = {}): Promise<JsonHarness> {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const h: JsonHarness = { ed: undefined as unknown as EditorInstance, root, notices: [], prompts: [], answers: [], files: [] };
	const services = {
		notify: (m: string) => void h.notices.push(m),
		prompt: (message: string, def: string) => (h.prompts.push({ message, def }), Promise.resolve(h.answers.length ? (h.answers.shift() ?? null) : null)),
		pickFile: () => Promise.resolve(h.files.shift() ?? null),
	};
	const deck: Rec = chartDeck();
	if (o.maps !== false) deck.maps = { demo: GEO, tiny: GEO };
	/* A chart that came in with the deck, as a foreign file brings one: c1 starts with this option. */
	if (o.option) ((deck.pages as { elements: Rec[] }[])[0]?.elements.find((e) => e.id === "c1") as Rec).option = o.option;
	h.ed = await mount(root, { deck, lang: "zh", idPrefix: "t", zoom: 1, services });
	opened.push(h.ed);
	/* happy-dom's CSS.supports says yes to anything; a browser says no to a bare hex code and to "zzz". */
	Object.defineProperty(h.ed.win, "CSS", { value: { supports: (_property: string, value: string) => isCssColor(value) }, configurable: true });
	return h;
}

export const tab = (h: JsonHarness, t: "vis" | "json"): void => void click(role(h.root, "chart-tab", ["data-tab", t]));
export const area = (h: JsonHarness): HTMLTextAreaElement => role<HTMLTextAreaElement>(h.root, "chart-area") as HTMLTextAreaElement;
export const typeText = (h: JsonHarness, text: string): void => {
	area(h).value = text;
	area(h).dispatchEvent(new Event("input", { bubbles: true }));
};
const tickOf = async (h: JsonHarness): Promise<void> => {
	await new Promise((r) => setTimeout(r, 0));
	await h.ed.render();
};

/** Selects the chart (on its page) and presses "edit chart" on the content tab, as a person does. */
export async function openChart(h: JsonHarness, id: string): Promise<void> {
	const page = h.ed.deck.pages.find((p) => p.elements.some((e) => e.id === id))?.id ?? "";
	if (h.ed.pageId !== page) h.ed.openPage(page);
	h.ed.setSelection([id]);
	click(role(h.root, "prop-tab", ["data-tab", "content"]));
	await tickOf(h);
	click(role(h.root, "chart-edit"));
	await tickOf(h);
}
export async function apply(h: JsonHarness): Promise<void> {
	click(role(h.root, "chart-apply"));
	await tickOf(h);
}
export async function confirm(h: JsonHarness): Promise<void> {
	click(role(h.root, "chart-ok"));
	await tickOf(h);
}
export async function importMap(h: JsonHarness, file: File | null, ...answers: (string | null)[]): Promise<void> {
	h.files.push(file);
	h.answers.push(...answers);
	click(role(h.root, "chart-map-import"));
	await tickOf(h);
}
export const mapFile = (obj: unknown, name = "region.json"): File => new File([JSON.stringify(obj)], name, { type: "application/json" });
export const mapList = (h: JsonHarness): string => role(h.root, "chart-map-list")?.textContent ?? "";
export const optionOf = (h: JsonHarness, id: string): Rec => {
	const el = h.ed.deck.pages.flatMap((p) => p.elements).find((e) => e.id === id);
	return (el as unknown as { option: Rec }).option;
};
export const isOpen = (h: JsonHarness): boolean => !!role(h.root, "chart-modal") && !role(h.root, "chart-modal")?.hidden;
export const mapsOf = (h: JsonHarness): Rec => h.ed.deck.maps ?? {};
