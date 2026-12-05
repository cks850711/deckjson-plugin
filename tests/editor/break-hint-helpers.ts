/* Shared by the K31 editor tests: opening an editor on a deck with writings a line can split, and a
   stand-in for the font check (the test canvas measures every font the same, so none is installed
   unless a test says so). */
import { afterEach } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";
import { installFakeCanvas } from "../core/render-dom";
import { role, tick } from "./format-helpers";

installFakeCanvas();
export { role, tick };

const text = (id: string, s: string, extra: Record<string, unknown> = {}) => ({ id, type: "text", x: 50, y: 50, w: 300, h: 60, paras: [{ runs: [{ text: s }] }], ...extra });

export const hintDeck = (extra: Record<string, unknown> = {}) => ({
	format: "deckjson",
	version: 1,
	lang: "zh-TW",
	pages: [
		{ id: "p1", elements: [text("a", "plain words"), text("b", "Set 2 GHz, F-42%")] },
		{ id: "p2", elements: [text("c", "when x > 5")] },
	],
	...extra,
});

const opened: EditorInstance[] = [];
const proto = HTMLCanvasElement.prototype as unknown as { getContext: (this: HTMLCanvasElement, kind: string) => unknown };
const fakeContext = proto.getContext;
export function cleanUp(): void {
	afterEach(() => {
		for (const ed of opened.splice(0)) ed.destroy();
		document.body.replaceChildren();
		proto.getContext = fakeContext;
	});
}

/** Makes the font check see these fonts as installed: text in them measures 3 wider than the fallback. */
export function installFonts(names: readonly string[]): void {
	proto.getContext = function (this: HTMLCanvasElement, kind: string) {
		const ctx = fakeContext.call(this, kind) as { font: string } | null;
		if (!ctx) return ctx;
		return new Proxy(ctx, {
			get: (t, k) => {
				if (k !== "measureText") return Reflect.get(t, k) as unknown;
				return (s: unknown) => ({ width: String(s).length * 6 + (names.some((n) => t.font.includes(`"${n}"`)) ? 3 : 0), actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 });
			},
			set: (t, k, v) => Reflect.set(t, k, v),
		});
	};
}

export async function open(deck: unknown = hintDeck(), lang = "zh"): Promise<{ ed: EditorInstance; root: HTMLDivElement }> {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const ed = await mount(root, { deck: structuredClone(deck), lang, idPrefix: "t", zoom: 1 });
	opened.push(ed);
	return { ed, root };
}

export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Waits past the pause the hint takes after the last change before it counts again. */
export const settle = () => wait(350);
export const hintNode = (root: Element) => role<HTMLElement>(root, "break-hint") as HTMLElement;
export const fontNode = (root: Element) => role<HTMLElement>(root, "font-warn") as HTMLElement;
export const hintText = (root: Element) => hintNode(root).textContent;
