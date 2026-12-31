// @vitest-environment happy-dom
/* P01: guards of the slide show that p01-present.test.ts does not reach, found by breaking them one by one in review.
 * Taking any of them out turns one of these red. */
import { afterEach, describe, expect, it } from "vitest";
import { mount, present, type EditorInstance } from "../../src/editor/index";
import { installFakeCanvas } from "../core/render-dom";

installFakeCanvas();

const deck = () => ({
	format: "deckjson", version: 1, lang: "zh-TW", stage: { w: 1280, h: 720 },
	pages: [1, 2].map((n) => ({ id: `p${String(n)}`, elements: [{ id: `t${String(n)}`, type: "text", x: 100, y: 80, w: 300, h: 60, paras: [{ runs: [{ text: `Page ${String(n)}`, sizePt: 18 }] }] }] })),
});
const opened: EditorInstance[] = [];
afterEach(() => {
	for (const ed of opened.splice(0)) ed.destroy();
	document.body.replaceChildren();
});
async function open() {
	const root = document.body.appendChild(document.createElement("div"));
	const ed = await mount(root, { deck: deck(), lang: "zh", zoom: 1 });
	opened.push(ed);
	await ed.drawsDone();
	return { ed, root };
}
const show = () => document.querySelector<HTMLElement>('[data-role="present"]');
const role = (root: Element, r: string) => root.querySelector(`[data-role="${r}"]`) as HTMLElement;
const key = (k: string, more: KeyboardEventInit = {}) => new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...more });
const press = (k: string, more: KeyboardEventInit = {}) => (document.activeElement ?? document.body).dispatchEvent(key(k, more));

describe("P01 the way in and out", () => {
	it("P01 a key that is held stops at the black page and does not leave the show", async () => {
		const { ed } = await open();
		ed.openPage("p2");
		await ed.drawsDone();
		present(ed);
		press("ArrowRight");
		press("ArrowRight", { repeat: true });
		press("ArrowRight", { repeat: true });
		expect(show()).not.toBeNull();
		expect(role(show() as HTMLElement, "present-end").hidden).toBe(false);
	});

	it("P01 the page's JSON that was typed and not applied is put away, and comes back afterwards", async () => {
		const { ed, root } = await open();
		role(root, "page-json-open").click();
		const area = role(root, "page-json-area") as HTMLTextAreaElement;
		area.value += " ";
		area.dispatchEvent(new Event("input", { bubbles: true }));
		present(ed);
		const away = ed.jsonState.panel?.hidden;
		press("Escape");
		expect([away, ed.jsonState.panel?.hidden]).toEqual([true, false]);
	});

	it("P01 started from the slide sorter, the focus is in the page list afterwards", async () => {
		const { ed, root } = await open();
		role(root, "sorter-toggle").click();
		present(ed);
		press("Escape");
		expect(document.activeElement).toBe(ed.layout.pages);
	});
});

describe("P01 nothing gets through to the editor", () => {
	it("P01 not a key that the shell gives to the editor itself", async () => {
		const { ed } = await open();
		present(ed);
		ed.setSelection(["t1"]);
		const was = JSON.stringify(ed.deck);
		expect(ed.handleKey(key("Delete"))).toBe(true);
		expect(JSON.stringify(ed.deck)).toBe(was);
	});

	it("P01 not what is dropped or pasted on the show", async () => {
		const { ed } = await open();
		present(ed);
		const types = ["drop", "dragover", "paste", "cut", "contextmenu"];
		let reached = 0;
		const count = () => void reached++;
		for (const type of types) document.addEventListener(type, count);
		const stopped = types.map((type) => !show()?.dispatchEvent(new Event(type, { bubbles: true, cancelable: true })));
		for (const type of types) document.removeEventListener(type, count);
		expect([stopped, reached]).toEqual([types.map(() => true), 0]);
	});
});
