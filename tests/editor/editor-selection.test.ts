// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";
import { translator, uiLang } from "../../src/editor/i18n";

const deck = {
	format: "deckjson",
	version: 1,
	lang: "zh-TW",
	pages: [
		{
			id: "p1",
			elements: [
				{ id: "t1", type: "text", x: 100, y: 80, w: 300, h: 60, paras: [{ runs: [{ text: "A" }] }] },
				{ id: "s1", type: "shape", shape: "rect", x: 560, y: 90, w: 200, h: 120 },
				{ id: "s2", type: "shape", shape: "rect", x: 800, y: 300, w: 100, h: 50, rot: 30 },
				{ id: "l1", type: "shape", shape: "line", x: 560, y: 300, w: 240, h: 0 },
				{ id: "im1", type: "image", x: 900, y: 380, w: 160, h: 80, natW: 1, natH: 1, dataUrl: "data:image/png;base64,iVBORw0KGgo=" },
			],
		},
		{ id: "p2", elements: [] },
	],
};

const opened: EditorInstance[] = [];
afterEach(() => {
	for (const ed of opened.splice(0)) ed.destroy();
	document.body.replaceChildren();
});

async function open(lang = "zh"): Promise<{ ed: EditorInstance; root: HTMLDivElement }> {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const ed = await mount(root, { deck, lang, idPrefix: "t", zoom: 1 });
	opened.push(ed);
	return { ed, root };
}

const boxOf = (root: Element, id: string) => Array.from(root.querySelectorAll<HTMLElement>(".el[data-id]")).find((n) => n.dataset.id === id) as HTMLElement;
const slideOf = (root: Element) => root.querySelector('[data-role="slide"]') as HTMLElement;

/** Fires a press (and release) on `target`; happy-dom has no layout, so client coordinates are slide coordinates. */
function press(target: Element, x: number, y: number, mods: { shiftKey?: boolean; metaKey?: boolean } = {}): void {
	target.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, ...mods }));
	target.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, ...mods }));
}

function dragOn(target: Element, from: [number, number], to: [number, number], mods: { shiftKey?: boolean } = {}): void {
	const ev = (type: string, [x, y]: [number, number]) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, ...mods });
	target.dispatchEvent(ev("pointerdown", from));
	target.dispatchEvent(ev("pointermove", [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2]));
	target.dispatchEvent(ev("pointermove", to));
	target.dispatchEvent(ev("pointerup", to));
}

const handles = (root: Element) => Array.from(root.querySelectorAll<HTMLElement>('[data-role="selection-box"] [data-role="handle"]'));

describe("editor selection", () => {
	it("K06 mounting draws the first page under a slide node and selects nothing", async () => {
		const { ed, root } = await open();
		expect(root.classList.contains("deckjson-root")).toBe(true);
		expect(slideOf(root).querySelectorAll(".el[data-id]").length).toBe(5);
		expect(ed.debugState()).toMatchObject({ page: "p1", selection: [], editing: null, textSel: null, masterEdit: false });
		expect(root.querySelector('[data-role="selection-box"]')).toBeNull();
	});

	it("K06 clicking an element selects it and draws a box with eight handles at its position", async () => {
		const { ed, root } = await open();
		press(boxOf(root, "t1"), 150, 100);
		expect(ed.debugState().selection).toEqual(["t1"]);
		const box = root.querySelector<HTMLElement>('[data-role="selection-box"]') as HTMLElement;
		expect([box.style.left, box.style.top, box.style.width, box.style.height]).toEqual(["100px", "80px", "300px", "60px"]);
		expect(handles(root).map((n) => n.dataset.dir)).toEqual(["nw", "n", "ne", "e", "se", "s", "sw", "w"]);
	});

	it("K06 a rotated element's box turns with it; a line gets two end handles; an image four corners", async () => {
		const { root } = await open();
		press(boxOf(root, "s2"), 850, 325);
		expect((root.querySelector('[data-role="selection-box"]') as HTMLElement).style.transform).toBe("rotate(30deg)");
		press(boxOf(root, "l1"), 600, 300);
		expect(handles(root).map((n) => [n.dataset.end, n.style.left, n.style.top])).toEqual([["1", "0px", "0px"], ["2", "240px", "0px"]]);
		press(boxOf(root, "im1"), 950, 400);
		expect(handles(root).map((n) => n.dataset.dir)).toEqual(["nw", "ne", "se", "sw"]);
	});

	it("K06 shift-click and cmd-click add and remove; a multi-selection shows one group box with four corners", async () => {
		const { ed, root } = await open();
		press(boxOf(root, "t1"), 150, 100);
		press(boxOf(root, "s1"), 600, 100, { shiftKey: true });
		press(boxOf(root, "im1"), 950, 400, { metaKey: true });
		expect(new Set(ed.debugState().selection)).toEqual(new Set(["t1", "s1", "im1"]));
		const box = root.querySelector<HTMLElement>('[data-role="selection-box"]') as HTMLElement;
		expect([box.style.left, box.style.top, box.style.width, box.style.height]).toEqual(["100px", "80px", "960px", "380px"]);
		expect(handles(root).map((n) => n.dataset.dir)).toEqual(["nw", "ne", "se", "sw"]);
		press(boxOf(root, "s1"), 600, 100, { shiftKey: true });
		expect(ed.debugState().selection).toEqual(["t1", "im1"]);
	});

	it("K06 dragging on blank space selects what the rectangle touches and removes the marquee", async () => {
		const { ed, root } = await open();
		dragOn(slideOf(root), [50, 50], [580, 120]);
		expect(new Set(ed.debugState().selection)).toEqual(new Set(["t1", "s1"]));
		expect(root.querySelector(".dje-marquee")).toBeNull();
	});

	it("K06 clicking blank space clears the selection; a shift marquee adds to it", async () => {
		const { ed, root } = await open();
		press(boxOf(root, "im1"), 950, 400);
		dragOn(slideOf(root), [540, 280], [620, 320], { shiftKey: true });
		expect(new Set(ed.debugState().selection)).toEqual(new Set(["im1", "l1"]));
		press(slideOf(root), 1200, 650);
		expect(ed.debugState().selection).toEqual([]);
	});

	it("K06 arrow keys from the shell nudge the selection; Escape clears it; keys in a field are left alone", async () => {
		const { ed, root } = await open();
		press(boxOf(root, "t1"), 150, 100);
		const right = new KeyboardEvent("keydown", { key: "ArrowRight", cancelable: true });
		expect(ed.handleKey(right)).toBe(true);
		expect(right.defaultPrevented).toBe(true);
		expect(boxOf(root, "t1").style.left).toBe("101px");
		const input = document.createElement("input");
		document.body.appendChild(input);
		input.focus();
		expect(ed.handleKey(new KeyboardEvent("keydown", { key: "ArrowRight" }))).toBe(false);
		input.blur();
		expect(ed.handleKey(new KeyboardEvent("keydown", { key: "Escape" }))).toBe(true);
		expect(ed.debugState().selection).toEqual([]);
		const pages = ed.debugState().deck as { pages: { elements: { id: string; x: number }[] }[] };
		expect(pages.pages[0]?.elements.find((e) => e.id === "t1")?.x).toBe(101);
	});

	it("K06 debugState is a snapshot: changing it does not change the editor", async () => {
		const { ed } = await open();
		const s = ed.debugState() as { deck: { pages: unknown[] }; selection: string[] };
		s.deck.pages.length = 0;
		s.selection.push("t1");
		expect(ed.debugState().selection).toEqual([]);
		expect((ed.debugState().deck as { pages: unknown[] }).pages.length).toBe(2);
	});

	it("K06 two editors keep separate selections and never listen on the document or window", async () => {
		const docSpy = vi.spyOn(document, "addEventListener");
		const winSpy = vi.spyOn(window, "addEventListener");
		const a = await open();
		const b = await open();
		press(boxOf(a.root, "t1"), 150, 100);
		press(boxOf(b.root, "s1"), 600, 100);
		expect(a.ed.debugState().selection).toEqual(["t1"]);
		expect(b.ed.debugState().selection).toEqual(["s1"]);
		expect(docSpy).not.toHaveBeenCalled();
		expect(winSpy).not.toHaveBeenCalled();
		docSpy.mockRestore();
		winSpy.mockRestore();
	});

	it("K06 destroy removes the editor's listeners and content", async () => {
		const { ed, root } = await open();
		const slide = slideOf(root);
		const t1 = boxOf(root, "t1");
		const removed = vi.spyOn(slide, "removeEventListener");
		ed.destroy();
		/* The slide keeps no listener of any kind: the pointer ones of K06, K07 and K08, and the key,
		   input, paste and focus ones of the text editor (K13). */
		expect(removed.mock.calls.map((c) => c[0])).toEqual(expect.arrayContaining(["pointerdown", "pointermove", "pointerup", "pointercancel", "keydown", "input", "paste", "compositionstart", "compositionend", "focusout"]));
		expect(root.childElementCount).toBe(0);
		press(t1, 150, 100);
		slide.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: 1, clientY: 1, pointerId: 1 }));
		expect(ed.debugState().selection).toEqual([]);
	});

	it("K06 interface words come from the language pack of the instance's language", async () => {
		expect(uiLang("zh-TW")).toBe("zh");
		expect(uiLang("en-GB")).toBe("en");
		expect(uiLang(undefined)).toBe("en");
		expect(translator("en")("頁面清單")).toBe("Pages");
		expect(translator("zh")("頁面清單")).toBe("頁面清單");
		expect(translator("en")("沒有翻譯的字 {0}", 3)).toBe("沒有翻譯的字 3");
		const zh = await open("zh");
		const en = await open("en");
		const label = (root: Element) => root.querySelector('[data-role="page-panel"]')?.getAttribute("aria-label");
		expect(label(zh.root)).toBe("頁面清單");
		expect(label(en.root)).toBe("Pages");
	});

	it("K06 a deck without a language takes the environment language the shell passed, not the pack code", async () => {
		const root = document.createElement("div");
		document.body.appendChild(root);
		const { lang: _lang, ...noLang } = deck;
		const ed = await mount(root, { deck: noLang, lang: "en-GB", idPrefix: "t" });
		opened.push(ed);
		expect((ed.debugState().deck as { lang: string }).lang).toBe("en-GB");
	});
});
