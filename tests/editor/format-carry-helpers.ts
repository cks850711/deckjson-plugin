/* Shared by the K42 editor tests: typing the way a browser does, and reading the flags back. */
import type { EditorInstance } from "../../src/editor/index";
import { pick, role, runs, tick } from "./format-helpers";

export const editRoot = (root: Element) => root.querySelector<HTMLElement>('[contenteditable="true"]') as HTMLElement;

export function typeAt(ed: EditorInstance, root: Element, ch: string, selectionFirst = false): void {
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
	const r = document.createRange();
	r.setStart(t, at);
	r.collapse(true);
	s.removeAllRanges();
	s.addRange(r);
	/* The order of selectionchange and input differs between browsers; both are possible. */
	if (selectionFirst) ed.handleSelectionChange();
	editRoot(root).dispatchEvent(new InputEvent("input", { bubbles: true, data: ch }));
	if (!selectionFirst) ed.handleSelectionChange();
}

export const typed = async (ed: EditorInstance, root: Element, text: string, selectionFirst = false) => {
	for (const ch of text) {
		typeAt(ed, root, ch, selectionFirst);
		await tick();
	}
};
export const MOD = [{ metaKey: true }, { ctrlKey: true }] as const;
export const flag = (ed: EditorInstance, id: string, k: string) => pick(runs(ed, id), k)[0]?.map((r) => [r.text, r[k]]);
/* A flag that is not on: an editing session reads the text back, and that writes `false` for it. */
export const fb = (ed: EditorInstance, id: string, k: string) => pick(runs(ed, id), k)[0]?.map((r) => [r.text, r[k] === true]);
export const on = (root: Element, r: string) => role(root, r)?.classList.contains("dje-on");

