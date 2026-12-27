/* Shared by the K75, K76 and K77 tests: an editor on one text box, one shape and one table, and the parts of a
 * browser's text editing that happy-dom does not have. What they do to the page is what Chrome does (measured December 2026). */
import { afterEach } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";
import { boxOf, key, tick, type Rec } from "./format-helpers";
import { input, typeAtCaret } from "./cell-edit-helpers";

export { boxOf, input, key, tick, typeAtCaret, type Rec };

export const para = (text: string, extra: Rec = {}, run: Rec = {}): Rec => ({ align: "left", runs: text === "" ? [{ text, sizePt: 18, ...run }] : [{ text, sizePt: 18, ...run }], ...extra });
export const bullet = (text: string, extra: Rec = {}, run: Rec = {}): Rec => para(text, { bullet: { type: "bullet" }, ...extra }, run);

const opened: EditorInstance[] = [];
export function cleanUpBlocks(): void {
	afterEach(() => {
		for (const ed of opened.splice(0)) ed.destroy();
		document.body.replaceChildren();
	});
}

/** Presses `target` `n` times quickly, at one place. Returns the pointerdown events. */
export function presses(target: Element, n: number): PointerEvent[] {
	return Array.from({ length: n }, () => {
		const down = new PointerEvent("pointerdown", { bubbles: true, cancelable: true, clientX: 150, clientY: 100, pointerId: 1 });
		target.dispatchEvent(down);
		target.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true, clientX: 150, clientY: 100, pointerId: 1 }));
		return down;
	});
}

export function setRange(a: Node, ao: number, b: Node = a, bo: number = ao): void {
	(document.getSelection() as Selection).setBaseAndExtent(a, ao, b, bo);
}

/** An editor with the paragraphs `paras` in the text box `t1`, being edited. */
export async function editing(paras: readonly Rec[], id = "t1") {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const deck = {
		format: "deckjson",
		version: 1,
		lang: "zh-TW",
		pages: [{ id: "p1", elements: [
			{ id: "t1", type: "text", x: 100, y: 80, w: 360, h: 300, paras },
			{ id: "s1", type: "shape", shape: "rect", x: 500, y: 80, w: 360, h: 300, paras },
		] }],
	};
	const ed = await mount(root, { deck: JSON.parse(JSON.stringify(deck)) as typeof deck, lang: "zh", idPrefix: "t", zoom: 1 });
	opened.push(ed);
	presses(boxOf(root, id).querySelector(".txt") as Element, 2);
	await tick();
	const area = () => root.querySelector<HTMLElement>('.txt[contenteditable="true"]') as HTMLElement;
	const lines = () => Array.from(area().querySelectorAll<HTMLElement>("[data-p]"));
	const elParas = () => (ed.elements().find((e) => e.id === id) as unknown as { paras: (Rec & { runs: Rec[] })[] }).paras;
	const texts = () => elParas().map((p) => p.runs.map((r) => String(r.text)).join(""));
	/** The first text node of a paragraph, for the caret. */
	const textOf = (p: number): Text => {
		const walk = document.createTreeWalker(lines()[p] as HTMLElement, 4);
		for (let n = walk.nextNode(); n; n = walk.nextNode()) if (!(n.parentElement as HTMLElement).dataset.mk) return n as Text;
		throw new Error("no text there");
	};
	const caret = (p: number, o: number) => {
		if (texts()[p] === "") setRange(lines()[p] as HTMLElement, 0);
		else setRange(textOf(p), o);
		ed.handleSelectionChange();
	};
	/** Asks the editor as the browser does before it deletes; true when the browser is to do it. */
	const deletes = (inputType: string): boolean => area().dispatchEvent(new InputEvent("beforeinput", { bubbles: true, cancelable: true, inputType }));
	const type = (s: string) => {
		for (const ch of s) {
			typeAtCaret(ch);
			input(area(), { inputType: "insertText", data: ch });
			ed.handleSelectionChange();
		}
	};
	const enter = async (init: KeyboardEventInit = {}) => {
		key(area(), "Enter", init);
		await tick();
	};
	return { ed, root, area, lines, elParas, texts, textOf, caret, deletes, type, enter };
}
