// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";

/* K43: after Enter (or after everything in a paragraph is deleted), what the person types next
 * must have the box's size and color from its first character. The browser puts typed text
 * straight into the paragraph div when there is no span there, and nothing is drawn again until
 * the text is read back, so the div itself has to carry the style. happy-dom has no layout:
 * `effective()` walks up from a node and returns the first inline font-size, color and bold that
 * the drawn DOM gives it, which is what the browser would inherit. */

const RED = "C00000";
const deck = {
	format: "deckjson",
	version: 1,
	lang: "zh-TW",
	pages: [
		{
			id: "p1",
			elements: [
				{
					id: "t1",
					type: "text",
					x: 100,
					y: 80,
					w: 360,
					h: 140,
					paras: [
						{ align: "left", runs: [{ text: "Title line", sizePt: 20, color: RED, bold: true }] },
						{ align: "left", runs: [{ text: "Plain ", sizePt: 12, color: "336699" }, { text: "tail", sizePt: 12, color: "336699", italic: true }] },
					],
				},
				{ id: "t2", type: "text", x: 100, y: 300, w: 300, h: 60, paras: [{ align: "left", runs: [{ text: "", sizePt: 32, color: "00AA55" }] }] },
				{ id: "s1", type: "shape", shape: "rect", x: 560, y: 90, w: 200, h: 120 },
			],
		},
	],
};

type Rec = Record<string, unknown>;
const opened: EditorInstance[] = [];
afterEach(() => {
	for (const ed of opened.splice(0)) ed.destroy();
	document.body.replaceChildren();
});

async function open(): Promise<{ ed: EditorInstance; root: HTMLDivElement }> {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const ed = await mount(root, { deck, lang: "zh", idPrefix: "t", zoom: 1 });
	opened.push(ed);
	return { ed, root };
}

const tick = () => new Promise((r) => setTimeout(r, 0));
const boxOf = (root: Element, id: string) => Array.from(root.querySelectorAll<HTMLElement>(".el[data-id]")).find((n) => n.dataset.id === id) as HTMLElement;
const pdown = (target: Element) => {
	target.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, clientX: 150, clientY: 100, pointerId: 1 }));
	target.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true, clientX: 150, clientY: 100, pointerId: 1 }));
};
const editRoot = (root: Element) => root.querySelector<HTMLElement>('[contenteditable="true"]') as HTMLElement;
async function dbl(root: Element, id: string): Promise<HTMLElement> {
	const target = boxOf(root, id).querySelector(".txt") ?? boxOf(root, id);
	pdown(target);
	pdown(target);
	await tick();
	return editRoot(root);
}
const paras = (ed: EditorInstance, id: string) => (ed.elements().find((e) => e.id === id) as unknown as { paras: { runs: Rec[] }[] }).paras;
const key = (target: Element, k: string, init: KeyboardEventInit = {}) => target.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...init }));
const input = (root: HTMLElement, init: InputEventInit = {}) => root.dispatchEvent(new InputEvent("input", { bubbles: true, ...init }));

/** Puts the caret at the end of paragraph p's last run (or in the empty paragraph). */
function caretAtEnd(root: HTMLElement, p: number): void {
	const div = root.querySelector(`[data-p="${String(p)}"]`) as HTMLElement;
	const spans = Array.from(div.querySelectorAll("[data-r]"));
	const last = spans[spans.length - 1]?.firstChild as Text | undefined;
	const r = document.createRange();
	if (last) r.setStart(last, last.data.length);
	else r.setStart(div, div.childNodes.length);
	r.collapse(true);
	const s = document.getSelection() as Selection;
	s.removeAllRanges();
	s.addRange(r);
}

/** What the browser does when a character is typed at the caret: a text node goes in at the caret
 *  (into a text node's data, or as a new child of the element the caret is in). Returns the text
 *  node holding the character. */
function typeAtCaret(ch: string): Text {
	const s = document.getSelection() as Selection;
	const { anchorNode: n, anchorOffset: o } = s;
	if (!n) throw new Error("no caret");
	let t: Text;
	let at: number;
	if (n.nodeType === 3) {
		t = n as Text;
		t.data = t.data.slice(0, o) + ch + t.data.slice(o);
		at = o + ch.length;
	} else {
		t = document.createTextNode(ch);
		n.insertBefore(t, n.childNodes[o] ?? null);
		at = ch.length;
	}
	/* The caret moves on after the character, as the browser's does. */
	const r = document.createRange();
	r.setStart(t, at);
	r.collapse(true);
	s.removeAllRanges();
	s.addRange(r);
	return t;
}

/** The font-size (px), color and bold that `n` inherits from the drawn text block, from inline
 *  styles and the span classes. */
function effective(n: Node, boundary: HTMLElement): { px: number; color: string; bold: boolean } {
	let px = NaN;
	let color = "";
	let bold = false;
	let boldSet = false;
	for (let e: Node | null = n; e && e !== boundary; e = e.parentNode) {
		if (e.nodeType !== 1) continue;
		const h = e as HTMLElement;
		if (Number.isNaN(px) && h.style.fontSize) px = parseFloat(h.style.fontSize);
		if (!color && h.style.color) color = h.style.color;
		if (!boldSet && (h.classList.contains("isB") || h.style.fontWeight)) {
			bold = h.classList.contains("isB") || h.style.fontWeight === "700" || h.style.fontWeight === "bold";
			boldSet = true;
		}
	}
	return { px, color, bold };
}
const px = (pt: number) => (pt * 96) / 72;
/** happy-dom may give the color back as rgb(); compare as rgb either way. */
const rgb = (hex: string) => `rgb(${String(parseInt(hex.slice(0, 2), 16))}, ${String(parseInt(hex.slice(2, 4), 16))}, ${String(parseInt(hex.slice(4), 16))})`;
const sameColor = (got: string, hex: string) => expect([`#${hex.toLowerCase()}`, rgb(hex)]).toContain(got.toLowerCase());

describe("typing right after a line break", () => {
	it("K43 the first character typed after Enter already has the size, color and boldness of the text before it", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		caretAtEnd(r, 0);
		ed.handleSelectionChange();
		key(r, "Enter");
		await tick();
		const e = editRoot(root);
		expect(e.querySelectorAll("[data-p]")).toHaveLength(3);
		const t = typeAtCaret("x");
		const got = effective(t, e);
		expect(got.px).toBeCloseTo(px(20), 3);
		sameColor(got.color, RED);
		expect(got.bold).toBe(true);
	});

	it("K43 the same while an input method is composing: nothing is read back yet, the style is already there", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		caretAtEnd(r, 0);
		ed.handleSelectionChange();
		key(r, "Enter");
		await tick();
		const e = editRoot(root);
		e.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
		const t = typeAtCaret("ㄓ");
		input(e, { isComposing: true });
		expect(paras(ed, "t1")[1]?.runs.map((x) => x.text)).toEqual([""]); // composing text is not in the model yet
		const got = effective(t, e);
		expect(got.px).toBeCloseTo(px(20), 3);
		sameColor(got.color, RED);
		expect(got.bold).toBe(true);
		t.data = "中";
		e.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "中" }));
		expect(paras(ed, "t1")[1]?.runs[0]).toMatchObject({ text: "中", sizePt: 20, color: RED, bold: true });
	});

	it("K43 Enter in the middle of a line: the new empty line after a split at the end of a run takes that run's style", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		caretAtEnd(r, 1); // after the italic "tail"
		ed.handleSelectionChange();
		key(r, "Enter");
		await tick();
		const e = editRoot(root);
		const t = typeAtCaret("y");
		const got = effective(t, e);
		expect(got.px).toBeCloseTo(px(12), 3);
		sameColor(got.color, "336699");
	});

	it("K43 typing, then reading back, then Enter again keeps the style for the next empty line", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		caretAtEnd(r, 0);
		ed.handleSelectionChange();
		key(r, "Enter");
		await tick();
		typeAtCaret("a");
		input(editRoot(root));
		key(editRoot(root), "Enter");
		await tick();
		const e = editRoot(root);
		const t = typeAtCaret("b");
		const got = effective(t, e);
		expect(got.px).toBeCloseTo(px(20), 3);
		sameColor(got.color, RED);
	});
});

describe("typing in a paragraph that has no text", () => {
	it("K43 after everything in a paragraph is deleted the next character keeps the paragraph's own style", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		/* What Chrome leaves after the last character of a paragraph is deleted: no span, a bare <br>. */
		const div = r.querySelector('[data-p="0"]') as HTMLElement;
		div.replaceChildren(document.createElement("br"));
		const s = document.getSelection() as Selection;
		const range = document.createRange();
		range.setStart(div, 0);
		range.collapse(true);
		s.removeAllRanges();
		s.addRange(range);
		input(r, { inputType: "deleteContentBackward" });
		const t = typeAtCaret("z");
		const got = effective(t, r);
		expect(got.px).toBeCloseTo(px(20), 3);
		sameColor(got.color, RED);
		expect(got.bold).toBe(true);
		input(r, { inputType: "insertText" });
		expect(paras(ed, "t1")[0]?.runs[0]).toMatchObject({ text: "z", sizePt: 20, color: RED, bold: true });
	});

	it("K43 a text box that has no text opens with its caret in a paragraph that already has the box's size and color", async () => {
		const { root } = await open();
		const r = await dbl(root, "t2");
		const div = r.querySelector('[data-p="0"]') as HTMLElement;
		const s = document.getSelection() as Selection;
		const range = document.createRange();
		range.setStart(div, div.childNodes.length);
		range.collapse(true);
		s.removeAllRanges();
		s.addRange(range);
		const t = typeAtCaret("q");
		const got = effective(t, r);
		expect(got.px).toBeCloseTo(px(32), 3);
		sameColor(got.color, "00AA55");
	});

	it("K43 a shape that had no text opens with the white 14 pt of a new shape", async () => {
		const { root } = await open();
		const r = await dbl(root, "s1");
		const div = r.querySelector('[data-p="0"]') as HTMLElement;
		const t = document.createTextNode("w");
		div.appendChild(t);
		const got = effective(t, r);
		expect(got.px).toBeCloseTo(px(14), 3);
		sameColor(got.color, "FFFFFF");
	});
});

describe("the styled empty paragraph stays an editing aid", () => {
	it("K43 a paragraph that has text is not styled; an empty one is styled only while it is edited", async () => {
		const { root } = await open();
		const r = await dbl(root, "t1");
		for (const d of Array.from(r.querySelectorAll<HTMLElement>("[data-p]"))) expect(d.style.fontSize).toBe("");
		key(r, "Escape");
		await tick();
		const e = await dbl(root, "t2");
		const editing = e.querySelector('[data-p="0"]') as HTMLElement;
		expect(editing.style.fontSize).not.toBe("");
		key(e, "Escape");
		await tick();
		const resting = boxOf(root, "t2").querySelector('[data-p="0"]') as HTMLElement;
		expect(resting.style.fontSize).toBe("");
		expect(resting.style.color).toBe("");
	});
});
