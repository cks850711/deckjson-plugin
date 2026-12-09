// @vitest-environment happy-dom
/* Reviewer repro (stage 3b): a foreign deck's picture whose dataUrl is a web address.
 * The renderer refuses to load it (safeSrc), but the K35 size buttons estimate by
 * decoding el.dataUrl with new Image().src, and batch compression does the same.
 * Every src set on an <img>/Image is recorded; nothing is really fetched. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";

const SRC = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src");
const requests: string[] = [];
let ed: EditorInstance | null = null;
beforeEach(() => {
	requests.length = 0;
	Object.defineProperty(HTMLImageElement.prototype, "src", {
		configurable: true,
		get(this: HTMLImageElement): unknown { return SRC?.get?.call(this); },
		set(this: HTMLImageElement, v: unknown) {
			const s = String(v);
			if (!s.startsWith("data:")) requests.push(s);
			else SRC?.set?.call(this, v);
		},
	});
});
afterEach(() => {
	if (SRC) Object.defineProperty(HTMLImageElement.prototype, "src", SRC);
	ed?.destroy();
	ed = null;
	document.body.replaceChildren();
});
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const click = (n: Element | null) => (n as HTMLElement).dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));

const URL_ = "https://tracker.invalid/pixel.png?who=reader";
const deck = (bg?: string) => ({
	format: "deckjson", version: 1, lang: "zh-TW",
	pages: [{ id: "p1", ...(bg ? { bgImage: bg } : {}), elements: [
		{ id: "i1", type: "image", x: 10, y: 10, w: 100, h: 80, natW: 4000, natH: 3200, dataUrl: URL_ },
	] }],
});

async function openDeck(d: unknown, services: Record<string, unknown> = {}) {
	const root = document.createElement("div");
	document.body.appendChild(root);
	ed = await mount(root, { deck: d, lang: "zh", idPrefix: "r", zoom: 1, services });
	return root;
}

describe("3b-B1 REVIEW web address in a picture", () => {
	it("REVIEW drawing the slide requests nothing (control: the renderer guard works)", async () => {
		await openDeck(deck());
		await wait(400);
		expect(requests).toEqual([]);
	});
	it("REVIEW selecting the picture and showing its picture tab requests the address", async () => {
		const root = await openDeck(deck());
		ed!.setSelection(["i1"]);
		await wait(0);
		click(root.querySelector('[data-role="prop-tab"][data-tab="content"]'));
		await wait(400);
		expect(requests).toEqual([]);
	});
	it("REVIEW batch compress of the page background requests the address", async () => {
		const root = await openDeck(deck(URL_), { confirm: () => Promise.resolve(false), notify: () => undefined });
		await wait(50);
		const btn = root.querySelector('[data-role="batch-recode"][data-batch^="pagebg:"]');
		expect(btn).not.toBeNull();
		click(btn);
		await wait(400);
		expect(requests).toEqual([]);
	});
});
