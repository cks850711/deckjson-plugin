/* Shared by the K14 and K01 editor tests: a small deck, opening an editor on it, and ways to select
 * text, press panel controls and read the runs back. */
import { afterEach } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";

export const deck = {
	format: "deckjson",
	version: 1,
	lang: "zh-TW",
	pages: [
		{
			id: "p1",
			elements: [
				{ id: "t1", type: "text", x: 100, y: 80, w: 300, h: 60, paras: [{ align: "left", runs: [{ text: "Hello world", sizePt: 18 }] }] },
				{
					id: "t2",
					type: "text",
					x: 100,
					y: 200,
					w: 360,
					h: 110,
					paras: [
						{ align: "left", runs: [{ text: "First paragraph", sizePt: 20 }] },
						{ align: "left", runs: [{ text: "Second ", sizePt: 16 }, { text: "bold", sizePt: 16, bold: true }, { text: " tail", sizePt: 16 }] },
					],
				},
				{ id: "s1", type: "shape", shape: "rect", x: 560, y: 90, w: 200, h: 120 },
				{ id: "s2", type: "shape", shape: "rect", x: 560, y: 400, w: 200, h: 100, paras: [{ align: "center", runs: [{ text: "abcdef", sizePt: 14, color: "FFFFFF" }] }] },
				{ id: "l1", type: "shape", shape: "line", x: 560, y: 300, w: 240, h: 0, lineColor: "333333", linePt: 2 },
			],
		},
		{ id: "p2", elements: [] },
	],
};

export type Rec = Record<string, unknown>;
const opened: EditorInstance[] = [];
/** Call once per test file: destroys the editors a test opened. */
export function cleanUpEditors(): void {
	afterEach(() => {
		for (const ed of opened.splice(0)) ed.destroy();
		document.body.replaceChildren();
	});
}

export async function open(): Promise<{ ed: EditorInstance; root: HTMLDivElement }> {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const ed = await mount(root, { deck, lang: "zh", idPrefix: "t", zoom: 1 });
	opened.push(ed);
	return { ed, root };
}

export const tick = () => new Promise((r) => setTimeout(r, 0));
export const boxOf = (root: Element, id: string) => Array.from(root.querySelectorAll<HTMLElement>(".el[data-id]")).find((n) => n.dataset.id === id) as HTMLElement;
const pdown = (target: Element) => {
	for (const type of ["pointerdown", "pointerup"]) target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: 150, clientY: 100, pointerId: 1 }));
};
export async function dbl(root: Element, id: string): Promise<HTMLElement> {
	const target = boxOf(root, id).querySelector(".txt") ?? boxOf(root, id);
	pdown(target);
	pdown(target);
	await tick();
	return root.querySelector<HTMLElement>('[contenteditable="true"]') as HTMLElement;
}
export const role = <T extends HTMLElement = HTMLElement>(root: Element, r: string, attr?: [string, string]): T | null =>
	root.querySelector<T>(`[data-role="${r}"]${attr ? `[${attr[0]}="${attr[1]}"]` : ""}`);
export const click = (n: Element | null) => (n as HTMLElement).dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
export const runs = (ed: EditorInstance, id: string) => (ed.elements().find((e) => e.id === id) as unknown as { paras: { runs: Rec[] }[] }).paras.map((p) => p.runs);
export const pick = (rs: Rec[][], ...keys: string[]) => rs.map((p) => p.map((r) => Object.fromEntries(["text", ...keys].map((k) => [k, r[k]]))));
export function caret(root: HTMLElement, p0: number, o0: number, p1 = p0, o1 = o0): void {
	const at = (p: number, o: number): [Node, number] => {
		const div = root.querySelector(`[data-p="${String(p)}"]`) as HTMLElement;
		let acc = 0;
		for (const sp of Array.from(div.querySelectorAll("[data-r]"))) {
			const t = sp.firstChild as Text;
			if (o <= acc + t.data.length) return [t, o - acc];
			acc += t.data.length;
		}
		return [div, div.childNodes.length];
	};
	const r = document.createRange();
	r.setStart(...at(p0, o0));
	r.setEnd(...at(p1, o1));
	const s = document.getSelection() as Selection;
	s.removeAllRanges();
	s.addRange(r);
}
/** Selects text in the edited block and tells the editor, as the shell does on selectionchange. */
export function select(ed: EditorInstance, root: HTMLElement, p0: number, o0: number, p1 = p0, o1 = o0): void {
	caret(root, p0, o0, p1, o1);
	ed.handleSelectionChange();
}
export const press = (r: string, root: Element) => {
	click(role(root, r));
	return tick();
};
export const setSize = (root: Element, v: string) => {
	const f = role<HTMLInputElement>(root, "font-size") as HTMLInputElement;
	f.value = v;
	f.dispatchEvent(new Event("change", { bubbles: true }));
	return tick();
};
export const pickColor = async (root: Element, hex: string) => {
	click(role(root, "text-color"));
	click(role(root, "palette-swatch", ["data-color", hex]));
	await tick();
};

export const key = (target: Element, k: string, init: KeyboardEventInit = {}) => {
	const e = new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...init });
	target.dispatchEvent(e);
	return e;
};
