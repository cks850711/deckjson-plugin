/* An editor with fields to type in (K47): typing sends `input` and nothing else, and leaving is left to the test,
 * because what these tests are about happens before the browser says that a field was left. */
import { afterEach } from "vitest";
import { enterTyped, mount, type EditorInstance } from "../../src/editor/index";

export type Field = HTMLInputElement & HTMLTextAreaElement;
export interface Probe {
	id: string;
	x: number;
	y: number;
	w: number;
	h: number;
	link?: { url: string; tooltip?: string };
	paras: { runs: { text: string; sizePt?: number }[] }[];
	cells: { text: string; sizePt?: number; runs?: { text: string; sizePt?: number }[] }[][];
}

const text = (id: string, y: number) => ({ id, type: "text", x: 100, y, w: 500, h: 100, paras: [{ runs: [{ text: "ab", sizePt: 24 }] }] });
export const DECK = {
	format: "deckjson",
	version: 1,
	lang: "zh-TW",
	pages: [
		{ id: "p1", elements: [text("t1", 40), text("t2", 300), { id: "tb", type: "table", x: 100, y: 450, colW: [100, 100], rowH: [30], cells: [[{ text: "Item 1" }, { text: "Item 2" }]] }, { id: "s1", type: "shape", shape: "rect", x: 700, y: 100, w: 100, h: 60 }] },
		{ id: "p2", elements: [text("u1", 40)] },
	],
};

const opened: EditorInstance[] = [];
afterEach(() => {
	for (const ed of opened.splice(0)) ed.destroy();
	document.body.replaceChildren();
	document.getSelection()?.removeAllRanges();
});

export const tick = () => new Promise((r) => setTimeout(r, 0));

export async function open(select: string[] = [], tab?: string) {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const ed = await mount(root, { deck: DECK, lang: "zh-TW", idPrefix: "t", zoom: 1 });
	opened.push(ed);
	const find = <T extends HTMLElement = Field>(r: string) => root.querySelector<T>(`[data-role="${r}"]`) as T;
	const settle = async () => {
		await ed.render();
		await tick();
	};
	const showTab = (t: string) => root.querySelector<HTMLElement>(`[data-role="prop-tab"][data-tab="${t}"]`)?.click();
	ed.setSelection(select);
	if (tab) showTab(tab);
	const input = (n: HTMLElement) => n.dispatchEvent(new InputEvent("input", { bubbles: true }));
	/** The field gets the focus and then holds `value`, as after typing: `input`, no `change`. */
	const type = (n: Field, value: string) => {
		n.focus();
		n.dispatchEvent(new InputEvent("beforeinput", { bubbles: true, cancelable: true }));
		n.value = value;
		input(n);
	};
	const save = async () => {
		enterTyped(ed);
		await settle();
	};
	/** Leaving a field that was typed into: the browser sends `change`, then the focus goes. */
	const leave = async (n: Field) => {
		n.dispatchEvent(new Event("change", { bubbles: true }));
		n.blur();
		await settle();
	};
	const all = () => ed.deck.pages.flatMap((p) => p.elements) as unknown as Probe[];
	const el = (id = "t1") => all().find((e) => e.id === id) as Probe;
	const words = (id = "t1") => (ed.currentDeck().pages.flatMap((p) => p.elements) as unknown as Probe[]).find((e) => e.id === id)?.paras.map((p) => p.runs.map((r) => `${r.text}@${String(r.sizePt)}`).join("|")).join("/");
	const block = () => root.querySelector<HTMLElement>('.dje-slide-host [contenteditable]:not([contenteditable="false"])') as HTMLElement;
	const press = (n: Element) => n.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, clientX: 150, clientY: 100, pointerId: 1 }));
	const release = (n: Element) => n.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true, clientX: 150, clientY: 100, pointerId: 1 }));
	const box = (id: string) => root.querySelector(`.el[data-id="${id}"]`) as Element;
	/** Double-clicks the text of `id`. */
	const edit = async (id: string, part = ".txt") => {
		const n = box(id).querySelector(part) as Element;
		for (let i = 0; i < 2; i++) {
			press(n);
			release(n);
		}
		await settle();
	};
	/** Types at the end of the last text of the block being edited, as the browser does. */
	const typeText = (s: string) => {
		const b = block();
		const walk = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
		let last: Text | null = null;
		while (walk.nextNode()) last = walk.currentNode as Text;
		last?.appendData(s);
		const sel = document.getSelection();
		if (last) sel?.collapse(last, last.data.length);
		ed.handleSelectionChange();
		input(b);
	};
	const steps = () => {
		let n = 0;
		for (; ed.history.canUndo(); n++) ed.undo();
		return n;
	};
	const key = (k: string) => ed.handleKey(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
	return { ed, root, find, type, save, leave, settle, el, all, words, block, press, release, box, edit, typeText, steps, key, showTab, input };
}

export type Opened = Awaited<ReturnType<typeof open>>;
