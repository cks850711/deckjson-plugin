// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";

const deck = {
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
				{ id: "l1", type: "shape", shape: "line", x: 560, y: 300, w: 240, h: 0, lineColor: "333333", linePt: 2 },
				{ id: "m1", type: "text", x: 100, y: 500, w: 300, h: 60, paras: [{ math: "x^2", runs: [{ text: "x^2", sizePt: 24 }] }] },
			],
		},
		{ id: "p2", elements: [] },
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
const pdown = (target: Element, x = 150, y = 100, extra: PointerEventInit = {}) => {
	const e = new PointerEvent("pointerdown", { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, ...extra });
	target.dispatchEvent(e);
	target.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1 }));
	return e;
};
/** Two presses on the element's text block, as a double-click; waits for the editor to take over. */
async function dbl(ed: EditorInstance, root: Element, id: string): Promise<HTMLElement> {
	const target = boxOf(root, id).querySelector(".txt") ?? boxOf(root, id);
	pdown(target);
	pdown(target);
	await tick();
	return editRoot(root);
}
const editRoot = (root: Element) => root.querySelector<HTMLElement>('[contenteditable="true"]') as HTMLElement;
const paras = (ed: EditorInstance, id: string) => (ed.elements().find((e) => e.id === id) as unknown as { paras: { runs: Rec[]; align?: string; math?: boolean }[] }).paras;
const texts = (ed: EditorInstance, id: string) => paras(ed, id).map((p) => p.runs.map((r) => r.text));
const key = (target: Element, k: string, init: KeyboardEventInit = {}) => {
	const e = new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...init });
	target.dispatchEvent(e);
	return e;
};
/** Puts the caret (or a range) at paragraph p, character o of the edited text. */
function caret(root: HTMLElement, p0: number, o0: number, p1 = p0, o1 = o0): void {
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
const input = (root: HTMLElement, init: InputEventInit = {}) => root.dispatchEvent(new InputEvent("input", { bubbles: true, ...init }));
const paste = (root: HTMLElement, types: Record<string, string>) => {
	const dt = new DataTransfer();
	for (const [k, v] of Object.entries(types)) dt.setData(k, v);
	const e = new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true });
	root.dispatchEvent(e);
	return e;
};

describe("starting in-place editing", () => {
	it("K13 double-pressing a text box edits it with all its text selected", async () => {
		const { ed, root } = await open();
		const r = await dbl(ed, root, "t1");
		expect(r).toBeTruthy();
		expect(r.classList.contains("txt")).toBe(true);
		expect(boxOf(root, "t1").contains(r)).toBe(true);
		expect(document.activeElement).toBe(r);
		const st = ed.debugState();
		expect(st.editing).toBe("t1");
		expect(st.selection).toEqual(["t1"]);
		expect(st.textSel).toEqual({ p0: 0, o0: 0, p1: 0, o1: 11 });
	});

	it("K13 one press, or two presses far apart, does not edit", async () => {
		const { ed, root } = await open();
		const txt = boxOf(root, "t1").querySelector(".txt") as HTMLElement;
		pdown(txt);
		await tick();
		expect(ed.debugState().editing).toBeNull();
		pdown(txt, 170, 100);
		await tick();
		expect(ed.debugState().editing).toBeNull();
		pdown(txt, 170, 100, { shiftKey: true });
		pdown(txt, 170, 100, { shiftKey: true });
		await tick();
		expect(ed.debugState().editing).toBeNull();
	});

	it("K13 a shape without text gets an empty centred paragraph in white 14 pt; a line is not edited", async () => {
		const { ed, root } = await open();
		await dbl(ed, root, "s1");
		expect(ed.debugState().editing).toBe("s1");
		const s1 = ed.elements().find((e) => e.id === "s1") as unknown as Rec;
		expect(s1.valign).toBe("middle");
		expect(s1.paras).toEqual([{ align: "center", runs: [{ text: "", bold: false, italic: false, color: "FFFFFF", sizePt: 14 }] }]);
		key(editRoot(root), "Escape");
		const line = boxOf(root, "l1");
		pdown(line);
		pdown(line);
		await tick();
		expect(ed.debugState().editing).toBeNull();
	});

	it("K13 an equation paragraph shows its source while edited and folds back when editing ends", async () => {
		const { ed, root } = await open();
		const r = await dbl(ed, root, "m1");
		expect(r.textContent).toBe("$$x^2$$");
		key(r, "Escape");
		await tick();
		expect(paras(ed, "m1")[0]).toMatchObject({ math: true, runs: [{ text: "x^2", sizePt: 24 }] });
	});
});

describe("typing and ending", () => {
	it("K13 input writes the text back at once and the whole edit is one undo step", async () => {
		const { ed, root } = await open();
		const r = await dbl(ed, root, "t2");
		const bold = r.querySelector('[data-r="1:1"]')?.firstChild as Text;
		bold.data = "boXld";
		input(r);
		bold.data = "boXYld";
		input(r);
		expect(texts(ed, "t2")[1]).toEqual(["Second ", "boXYld", " tail"]);
		expect(paras(ed, "t2")[1]?.runs[1]).toEqual({ text: "boXYld", bold: true, italic: false, color: "1A1A1A", sizePt: 16 });
		key(r, "Escape");
		await tick();
		ed.undo();
		await tick();
		expect(texts(ed, "t2")[1]).toEqual(["Second ", "bold", " tail"]);
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K13 opening and closing without a change leaves no undo step", async () => {
		const { ed, root } = await open();
		key(await dbl(ed, root, "t1"), "Escape");
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K13 Escape ends editing and then reaches the shell's handler like any key", async () => {
		const { ed, root } = await open();
		const r = await dbl(ed, root, "t1");
		const e = key(r, "Escape");
		expect(e.defaultPrevented).toBe(true);
		expect(ed.debugState().editing).toBeNull();
		expect(ed.debugState().textSel).toBeNull();
		expect(ed.handleKey(e)).toBe(true);
		expect(ed.debugState().selection).toEqual([]);
	});

	it("K13 while editing, handleKey leaves Delete, arrows and Cmd+Z to the text", async () => {
		const { ed, root } = await open();
		await dbl(ed, root, "t1");
		for (const [k, init] of [["Delete", {}], ["Backspace", {}], ["ArrowLeft", {}], ["z", { metaKey: true }], ["d", { metaKey: true }]] as const) {
			const e = new KeyboardEvent("keydown", { key: k, cancelable: true, ...init });
			expect(ed.handleKey(e)).toBe(false);
			expect(e.defaultPrevented).toBe(false);
		}
		expect(ed.elements().map((e) => e.id)).toContain("t1");
	});

	it("K13 focus leaving for blank space ends editing and keeps the change; focus in the property panel does not", async () => {
		const { ed, root } = await open();
		let r = await dbl(ed, root, "t1");
		const field = document.createElement("input");
		root.querySelector('[data-role="props"]')?.appendChild(field);
		field.focus();
		await tick();
		expect(ed.debugState().editing).toBe("t1");
		r.focus();
		(r.querySelector("[data-r]")?.firstChild as Text).data = "Say Hello world";
		input(r);
		r.blur();
		await tick();
		expect(ed.debugState().editing).toBeNull();
		expect(ed.debugState().selection).toEqual(["t1"]);
		expect(texts(ed, "t1")).toEqual([["Say Hello world"]]);
		r = editRoot(root);
		expect(r).toBeNull();
	});

	it("K13 handleSelectionChange keeps the text selection for debugState", async () => {
		const { ed, root } = await open();
		const r = await dbl(ed, root, "t2");
		caret(r, 0, 2, 1, 9);
		ed.handleSelectionChange();
		expect(ed.debugState().textSel).toEqual({ p0: 0, o0: 2, p1: 1, o1: 9 });
	});
});

describe("Enter, paste and no-break characters", () => {
	it("K13 Enter splits the paragraph at the caret and keeps editing at the start of the new one", async () => {
		const { ed, root } = await open();
		const r = await dbl(ed, root, "t2");
		caret(r, 1, 9);
		const e = key(r, "Enter");
		expect(e.defaultPrevented).toBe(true);
		await tick();
		expect(texts(ed, "t2")).toEqual([["First paragraph"], ["Second ", "bo"], ["ld", " tail"]]);
		expect(ed.debugState().editing).toBe("t2");
		expect(ed.debugState().textSel).toEqual({ p0: 2, o0: 0, p1: 2, o1: 0 });
		expect(document.activeElement).toBe(editRoot(root));
		expect(editRoot(root).querySelectorAll("[data-p]")).toHaveLength(3);
	});

	it("K13 Enter over a selection removes it first", async () => {
		const { ed, root } = await open();
		const r = await dbl(ed, root, "t2");
		caret(r, 0, 6, 1, 3);
		key(r, "Enter");
		await tick();
		expect(texts(ed, "t2")).toEqual([["First "], ["ond ", "bold", " tail"]]);
	});

	it("K13 Enter right after an input method commit only confirms the choice", async () => {
		const { ed, root } = await open();
		const r = await dbl(ed, root, "t1");
		r.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
		r.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "中" }));
		const e = key(r, "Enter");
		expect(e.defaultPrevented).toBe(false);
		await tick();
		expect(paras(ed, "t1")).toHaveLength(1);
	});

	it("K13 keys and input during composition are left to the input method", async () => {
		const { ed, root } = await open();
		const r = await dbl(ed, root, "t1");
		r.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
		const span = r.querySelector("[data-r]")?.firstChild as Text;
		span.data = "Hello worldㄓ";
		input(r, { isComposing: true });
		expect(texts(ed, "t1")).toEqual([["Hello world"]]);
		expect(key(r, "Escape", { isComposing: true }).defaultPrevented).toBe(false);
		expect(ed.debugState().editing).toBe("t1");
		span.data = "Hello world中";
		r.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "中" }));
		expect(texts(ed, "t1")).toEqual([["Hello world中"]]);
	});

	it("K13 pasting inserts only the plain text, a line per paragraph, replacing the selection", async () => {
		const { ed, root } = await open();
		const r = await dbl(ed, root, "t1");
		caret(r, 0, 6, 0, 11);
		const e = paste(r, { "text/plain": "plain", "text/html": '<b style="color:red">rich</b>' });
		expect(e.defaultPrevented).toBe(true);
		await tick();
		expect(texts(ed, "t1")).toEqual([["Hello plain"]]);
		expect(editRoot(root).querySelector("b")).toBeNull();
		caret(editRoot(root), 0, 11);
		paste(editRoot(root), { "text/plain": " one\r\ntwo\nthree" });
		await tick();
		expect(texts(ed, "t1")).toEqual([["Hello plain one"], ["two"], ["three"]]);
		expect(ed.debugState().textSel).toEqual({ p0: 2, o0: 5, p1: 2, o1: 5 });
	});

	it("K13 Cmd+Shift+Space types a no-break space and Ctrl+Shift+Minus a no-break hyphen at the caret", async () => {
		const { ed, root } = await open();
		const r = await dbl(ed, root, "t1");
		caret(r, 0, 5);
		expect(key(r, " ", { code: "Space", metaKey: true, shiftKey: true }).defaultPrevented).toBe(true);
		await tick();
		caret(editRoot(root), 0, 6);
		key(editRoot(root), "_", { code: "Minus", ctrlKey: true, shiftKey: true });
		await tick();
		expect(texts(ed, "t1")).toEqual([["Hello ‑ world"]]);
		expect(ed.debugState().textSel).toEqual({ p0: 0, o0: 7, p1: 0, o1: 7 });
	});
});

describe("isolation", () => {
	it("K13 editing never listens on the document or the window", async () => {
		const docSpy = vi.spyOn(document, "addEventListener");
		const winSpy = vi.spyOn(window, "addEventListener");
		const { ed, root } = await open();
		const r = await dbl(ed, root, "t1");
		input(r);
		key(r, "Enter");
		await tick();
		key(editRoot(root), "Escape");
		expect(docSpy).not.toHaveBeenCalled();
		expect(winSpy).not.toHaveBeenCalled();
		docSpy.mockRestore();
		winSpy.mockRestore();
	});
});
