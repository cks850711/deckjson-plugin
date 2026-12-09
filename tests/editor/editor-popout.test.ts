// @vitest-environment happy-dom
import { Window } from "happy-dom";
import { describe, expect, it } from "vitest";
import { boxOf, cleanUpEditors, dbl, key, open, role, runs, tick } from "./format-helpers";

// T01: a deck tab dragged out into a pop-out window. Obsidian moves the tab's DOM into the new
// window's document (adoptNode); the editor was mounted in the old document. Whatever the editor
// reads from "the document" (the text selection, the focused field) must be the one it is shown in.

cleanUpEditors();

/** What Obsidian does to a tab dragged out: the root's DOM now belongs to another window's document. */
function moveToPopout(root: HTMLElement): { doc: Document; win: Window } {
	const win = new Window();
	const doc = win.document as unknown as Document;
	doc.body.appendChild(doc.adoptNode(root));
	return { doc, win };
}

/* In Chromium the classes of the window the editor was mounted in match only the nodes made there; the
   nodes the pop-out window's document makes afterwards (the renderer draws with the document its host is
   in) are of that window's classes. happy-dom's windows share their classes, so this stands in for the
   mismatch: the editor's `win` answers "no" to every node-class check, as the old window does for a
   node of the new one. */
function oldWindowCannotRecognise(ed: { win: unknown }): void {
	const classes = /^(Node|Element|HTML\w*Element)$/;
	const win = ed.win as Record<string, unknown>;
	const foreign = new Proxy(win, {
		get: (t, k) => {
			if (typeof k === "string" && classes.test(k)) return class Foreign {};
			const v = t[k as string];
			return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(t) : v;
		},
	});
	Object.defineProperty(ed, "win", { value: foreign });
}

function selectIn(doc: Document, root: HTMLElement, start: number, end: number): void {
	const text = root.querySelector('[data-p="0"] [data-r]')?.firstChild as Text;
	(doc.getSelection() as Selection).setBaseAndExtent(text, start, text, end);
}

describe("T01 an editor whose tab moved to a pop-out window", () => {
	it("T01 reads the text selection from the window it is shown in", async () => {
		const { ed, root } = await open();
		const block = await dbl(root, "t1");
		const { doc } = moveToPopout(root);
		selectIn(doc, block, 0, 5);
		ed.handleSelectionChange();
		expect(ed.debugState().textSel).toEqual({ p0: 0, o0: 0, p1: 0, o1: 5 });
	});

	it("T01 Mod+B after the move bolds only the characters selected in the new window", async () => {
		const { ed, root } = await open();
		const block = await dbl(root, "t1");
		const { doc } = moveToPopout(root);
		selectIn(doc, block, 0, 5);
		ed.handleSelectionChange();
		const e = key(block, "b", { ctrlKey: true });
		await tick();
		expect(e.defaultPrevented).toBe(true);
		expect(runs(ed, "t1")[0]?.map((r) => [r.text, r.bold === true])).toEqual([["Hello", true], [" world", false]]);
	});

	it("T01 a field focused in the new window keeps Delete for itself", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t1"]);
		const { doc } = moveToPopout(root);
		const field = role<HTMLInputElement>(root, "font-size") ?? root.querySelector<HTMLInputElement>("input");
		expect(field).not.toBeNull();
		field?.focus();
		expect(doc.activeElement).toBe(field);
		const e = new KeyboardEvent("keydown", { key: "Delete", bubbles: true, cancelable: true });
		expect(ed.handleKey(e)).toBe(false);
		expect(ed.elements().some((x) => x.id === "t1")).toBe(true);
		expect(boxOf(root, "t1")).toBeTruthy();
	});

	it("T01 Escape ends the editing of a text block drawn after the move", async () => {
		const { ed, root } = await open();
		await dbl(root, "t1");
		const { doc } = moveToPopout(root);
		oldWindowCannotRecognise(ed);
		/* Leaving the edit and starting it again draws the block afresh, now by the new window's document. */
		key(root.querySelector('[contenteditable="true"]') as HTMLElement, "Escape");
		await tick();
		expect(ed.debugState().editing).toBeNull();
		const block = await dbl(root, "t1");
		expect(block.ownerDocument).toBe(doc);
		expect(ed.debugState().editing).toBe("t1");
		key(block, "Escape");
		await tick();
		expect(ed.debugState().editing).toBeNull();
	});

	it("T01 a click on an element drawn after the move selects it", async () => {
		const { ed, root } = await open();
		moveToPopout(root);
		oldWindowCannotRecognise(ed);
		await ed.render();
		const target = boxOf(root, "s1");
		for (const type of ["pointerdown", "pointerup"]) target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: 600, clientY: 100, pointerId: 1 }));
		await tick();
		expect(ed.debugState().selection).toEqual(["s1"]);
	});
});
