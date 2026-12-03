/* Shared by the K21 editor tests: the K20 tables plus one with styled, mixed and empty cells, a
 * double-click on a cell, a selection of characters inside the edited cell, and a stand-in for what
 * the browser does when a character is typed (happy-dom has no editing and no layout). */
import { expect } from "vitest";
import type { EditorInstance } from "../../src/editor/index";
import { cellPoint, cleanUp, deck as base, open as openWith, role, slideOf, tab, table, tick } from "./table-cell-helpers";
import { click, key } from "./format-helpers";

export { cellPoint, cleanUp, click, key, role, tab, table, tick };

const RED = "C00000";
export { RED };

/** `tr` is 3 rows x 2 columns at (600, 300), each cell 200 x 40:
 *  (0,0) "Hello world" plain, (0,1) "Styled" 20 pt dark red bold,
 *  (1,0) "Fe3O4" with the 3 and the 4 as subscripts, (1,1) empty with 20 pt red,
 *  (2,0) "line one\nline two", (2,1) "Big small" with a 24 pt red first run. */
const tr = {
	id: "tr",
	type: "table",
	x: 600,
	y: 300,
	colW: [200, 200],
	rowH: [40, 40, 40],
	cells: [
		[{ text: "Hello world" }, { text: "Styled", sizePt: 20, color: RED, bold: true }],
		[{ text: "Fe3O4", runs: [{ text: "Fe" }, { text: "3", sub: true }, { text: "O" }, { text: "4", sub: true }] }, { text: "", sizePt: 20, color: RED }],
		[{ text: "line one\nline two" }, { text: "Big small", runs: [{ text: "Big", sizePt: 24, color: RED }, { text: " small" }] }],
	],
};

const page = base.pages[0] as (typeof base.pages)[number];
export const deck = { ...base, pages: [{ ...page, elements: [...page.elements, tr] }] };

export async function open(): Promise<{ ed: EditorInstance; root: HTMLDivElement }> {
	return openWith(deck);
}

const ptr = (type: string, [x, y]: [number, number]) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1 });

/** Two quick presses on a cell, as a double-click. The first one selects an unselected table. */
export async function dblCell(root: Element, ed: EditorInstance, id: string, r: number, c: number): Promise<void> {
	const p = cellPoint(ed, id, r, c);
	const doc = ed.doc as unknown as { elementsFromPoint: (x: number, y: number) => Element[] };
	const target = doc.elementsFromPoint(p[0], p[1])[0];
	if (!target) throw new Error(`no cell ${String(r)},${String(c)}`);
	ed.lastPress = { id: null, t: 0, x: 0, y: 0 };
	for (let i = 0; i < 2; i++) {
		target.dispatchEvent(ptr("pointerdown", p));
		slideOf(root).dispatchEvent(ptr("pointerup", p));
	}
	await tick();
}

/** The contenteditable block inside the table, or null when no cell is being edited. */
export const editRoot = (root: Element): HTMLElement | null => root.querySelector<HTMLElement>(".el td [contenteditable]");

export function cellOf(ed: EditorInstance, id: string, r: number, c: number): Record<string, unknown> {
	const cell = table(ed, id).cells[r]?.[c];
	if (!cell) throw new Error(`no cell ${String(r)},${String(c)}`);
	return cell;
}

/** The `cellEdit` of the debug state: the cell being edited and the selection inside it. */
export const cellEdit = (ed: EditorInstance) => (ed.debugState() as unknown as { cellEdit: { r: number; c: number; sel: { o0: number; o1: number } | null } | null }).cellEdit;

/** The text nodes that count as characters (not the placeholder after a final line break). */
function textNodes(root: HTMLElement): Text[] {
	const out: Text[] = [];
	const walk = (n: Node): void => {
		for (const k of Array.from(n.childNodes)) {
			if (k.nodeType === 3) out.push(k as Text);
			else if (k.nodeType === 1 && (k as HTMLElement).dataset.mk === undefined) walk(k);
		}
	};
	walk(root);
	return out;
}

/** Selects characters o0 to o1 of the edited cell and tells the editor, as the shell does on selectionchange. */
export function select(ed: EditorInstance, edit: HTMLElement, o0: number, o1: number = o0): void {
	const at = (o: number): [Node, number] => {
		let acc = 0;
		for (const t of textNodes(edit)) {
			if (o <= acc + t.data.length) return [t, o - acc];
			acc += t.data.length;
		}
		return [edit, edit.childNodes.length];
	};
	const r = document.createRange();
	r.setStart(...at(o0));
	r.setEnd(...at(o1));
	const s = document.getSelection() as Selection;
	s.removeAllRanges();
	s.addRange(r);
	ed.handleSelectionChange();
}

/** What the browser does when a character is typed at the caret: the selected text goes, a text node
 *  goes in at the caret (into a text node's data, or as a new child of the element the caret is in).
 *  Returns the text node holding the character. */
export function typeAtCaret(ch: string): Text {
	const s = document.getSelection() as Selection;
	if (!s.rangeCount) throw new Error("no caret");
	const range = s.getRangeAt(0);
	if (!range.collapsed) range.deleteContents();
	const n = range.startContainer;
	const o = range.startOffset;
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
	const r = document.createRange();
	r.setStart(t, at);
	r.collapse(true);
	s.removeAllRanges();
	s.addRange(r);
	return t;
}

export const input = (target: Element, init: InputEventInit = {}) => target.dispatchEvent(new InputEvent("input", { bubbles: true, ...init }));

/** The font size (px), colour and boldness a node inherits inside the drawn element: inline styles
 *  and the `isB` class, up to the element box. */
export function effective(n: Node): { px: number; color: string; bold: boolean } {
	let px = NaN;
	let color = "";
	let bold = false;
	for (let e: Node | null = n; e; e = e.parentNode) {
		if (e.nodeType !== 1) continue;
		const h = e as HTMLElement;
		if (h.classList.contains("el")) break;
		if (Number.isNaN(px) && h.style.fontSize) px = parseFloat(h.style.fontSize);
		if (!color && h.style.color) color = h.style.color;
		if (!bold && h.classList.contains("isB")) bold = true;
	}
	return { px, color, bold };
}

export const px = (pt: number): number => (pt * 96) / 72;
const rgb = (hex: string): string => `rgb(${String(parseInt(hex.slice(0, 2), 16))}, ${String(parseInt(hex.slice(2, 4), 16))}, ${String(parseInt(hex.slice(4), 16))})`;
/** happy-dom may give a colour back as rgb(); either way is the same colour. */
export const sameColor = (got: string, hex: string): void => expect([`#${hex.toLowerCase()}`, rgb(hex)]).toContain(got.toLowerCase());

/** The text of the edited block as the person sees it: placeholders left out. */
export const shownText = (edit: HTMLElement): string => textNodes(edit).map((t) => t.data).join("");
