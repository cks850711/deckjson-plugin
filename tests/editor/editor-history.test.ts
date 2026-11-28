// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";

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
				{ id: "s2", type: "shape", shape: "rect", x: 560, y: 300, w: 200, h: 120 },
			],
		},
		{ id: "p2", elements: [{ id: "u1", type: "shape", shape: "rect", x: 10, y: 10, w: 50, h: 50 }] },
	],
};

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

const press = (key: string, mods: KeyboardEventInit = {}) => new KeyboardEvent("keydown", { key, cancelable: true, ...mods });
const MOD = { metaKey: true };
const send = (ed: EditorInstance, key: string, mods: KeyboardEventInit = {}) => {
	const e = press(key, mods);
	return { used: ed.handleKey(e), prevented: e.defaultPrevented };
};
const ids = (ed: EditorInstance) => ed.elements().map((e) => e.id);
const el = (ed: EditorInstance, id: string) => ed.elements().find((e) => e.id === id) as unknown as { x: number; y: number };
const xs = (ed: EditorInstance) => ed.elements().map((e) => (e as unknown as { x: number }).x);
const ev = (type: string, [x, y]: [number, number], pointerId = 1) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId });
const boxOf = (root: Element, id: string) => Array.from(root.querySelectorAll<HTMLElement>(".el[data-id]")).find((n) => n.dataset.id === id) as HTMLElement;
const tick = () => new Promise((r) => setTimeout(r, 0));

describe("undo and redo keys", () => {
	it("K10 Cmd+Z and Ctrl+Z undo a nudge and consume the key, Cmd+Shift+Z redoes it", async () => {
		for (const mod of [{ metaKey: true }, { ctrlKey: true }]) {
			const { ed } = await open();
			ed.setSelection(["s1"]);
			send(ed, "ArrowRight");
			expect(el(ed, "s1").x).toBe(561);
			expect(send(ed, "z", mod)).toEqual({ used: true, prevented: true });
			expect(el(ed, "s1").x).toBe(560);
			expect(send(ed, "Z", { ...mod, shiftKey: true })).toEqual({ used: true, prevented: true });
			expect(el(ed, "s1").x).toBe(561);
		}
	});

	it("K10 undo works with nothing selected and redraws the page", async () => {
		const { ed, root } = await open();
		ed.setSelection(["s1"]);
		send(ed, "ArrowDown", { shiftKey: true });
		ed.setSelection([]);
		send(ed, "z", MOD);
		await tick();
		expect(el(ed, "s1").y).toBe(90);
		expect(boxOf(root, "s1").style.top).toBe("90px");
	});

	it("K10 undo with nothing to undo is used up, not an error, and leaves the deck alone", async () => {
		const { ed } = await open();
		const before = JSON.stringify(ed.debugState());
		expect(send(ed, "z", MOD).used).toBe(true);
		expect(send(ed, "z", { ...MOD, shiftKey: true }).used).toBe(true);
		expect(JSON.stringify(ed.debugState())).toBe(before);
	});

	it("K10 undo and redo are left alone while text is edited or a field has focus", async () => {
		const { ed, root } = await open();
		ed.setSelection(["s1"]);
		send(ed, "ArrowRight");
		ed.editing = "t1";
		expect(send(ed, "z", MOD)).toEqual({ used: false, prevented: false });
		ed.editing = null;
		const input = document.createElement("input");
		root.appendChild(input);
		input.focus();
		expect(send(ed, "z", MOD)).toEqual({ used: false, prevented: false });
		expect(el(ed, "s1").x).toBe(561);
	});

	it("K10 every arrow press is one step; undo goes back one press at a time", async () => {
		const { ed } = await open();
		ed.setSelection(["s1"]);
		send(ed, "ArrowRight");
		send(ed, "ArrowRight");
		send(ed, "ArrowDown", { shiftKey: true });
		send(ed, "z", MOD);
		expect([el(ed, "s1").x, el(ed, "s1").y]).toEqual([562, 90]);
		send(ed, "z", MOD);
		send(ed, "z", MOD);
		expect([el(ed, "s1").x, el(ed, "s1").y]).toEqual([560, 90]);
	});

	it("K10 undo keeps the selection the change started from", async () => {
		const { ed } = await open();
		ed.setSelection(["s1", "s2"]);
		send(ed, "Delete");
		expect(ed.debugState().selection).toEqual([]);
		send(ed, "z", MOD);
		expect(ed.debugState().selection).toEqual(["s1", "s2"]);
		expect(ids(ed)).toEqual(["t1", "s1", "s2"]);
	});

	it("K10 at most 60 steps are kept", async () => {
		const { ed } = await open();
		ed.setSelection(["s1"]);
		for (let i = 0; i < 61; i++) send(ed, "ArrowRight");
		for (let i = 0; i < 61; i++) send(ed, "z", MOD);
		expect(el(ed, "s1").x).toBe(561);
		for (let i = 0; i < 61; i++) send(ed, "Z", { ...MOD, shiftKey: true });
		expect(el(ed, "s1").x).toBe(621);
	});

	it("K10 a new change after undo ends the redo history", async () => {
		const { ed } = await open();
		ed.setSelection(["s1"]);
		send(ed, "ArrowRight");
		send(ed, "ArrowRight");
		send(ed, "z", MOD);
		send(ed, "ArrowUp");
		send(ed, "Z", { ...MOD, shiftKey: true });
		expect([el(ed, "s1").x, el(ed, "s1").y]).toEqual([561, 89]);
	});

	it("K10 undo goes back to the page that was open when the change was made, and redo to the page it left", async () => {
		const { ed } = await open();
		ed.setSelection(["s1"]);
		send(ed, "ArrowRight");
		ed.pageId = "p2";
		send(ed, "z", MOD);
		expect(ed.pageId).toBe("p1");
		send(ed, "Z", { ...MOD, shiftKey: true });
		expect(ed.pageId).toBe("p2");
	});

	it("K10 undoing ends a drag in progress and the edited text state", async () => {
		const { ed, root } = await open();
		ed.setSelection(["s1"]);
		send(ed, "ArrowRight");
		const s1 = boxOf(root, "s1");
		s1.dispatchEvent(ev("pointerdown", [600, 100]));
		s1.dispatchEvent(ev("pointermove", [620, 100]));
		send(ed, "z", MOD);
		expect(ed.drag).toBeNull();
	});
});

describe("snapshots taken by dragging", () => {
	it("K10 one drag is one step: undo puts the element back and redo moves it again", async () => {
		const { ed, root } = await open();
		const s1 = boxOf(root, "s1");
		s1.dispatchEvent(ev("pointerdown", [600, 100]));
		s1.dispatchEvent(ev("pointermove", [637, 123]));
		s1.dispatchEvent(ev("pointermove", [650, 130]));
		s1.dispatchEvent(ev("pointerup", [650, 130]));
		await tick();
		expect([el(ed, "s1").x, el(ed, "s1").y]).toEqual([610, 120]);
		send(ed, "z", MOD);
		expect([el(ed, "s1").x, el(ed, "s1").y]).toEqual([560, 90]);
		send(ed, "z", MOD);
		expect([el(ed, "s1").x, el(ed, "s1").y]).toEqual([560, 90]);
		send(ed, "Z", { ...MOD, shiftKey: true });
		expect([el(ed, "s1").x, el(ed, "s1").y]).toEqual([610, 120]);
	});

	it("K10 the snapshot is taken before the first move changes anything, and keeps the new selection", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t1"]);
		const s1 = boxOf(root, "s1");
		s1.dispatchEvent(ev("pointerdown", [600, 100]));
		s1.dispatchEvent(ev("pointermove", [637, 123]));
		send(ed, "z", MOD);
		expect(el(ed, "s1").x).toBe(560);
		expect(ed.debugState().selection).toEqual(["s1"]);
	});

	it("K10 pressing and releasing without moving, or a marquee, adds no step", async () => {
		const { ed, root } = await open();
		ed.setSelection(["s2"]);
		send(ed, "ArrowRight");
		const s1 = boxOf(root, "s1");
		s1.dispatchEvent(ev("pointerdown", [600, 100]));
		s1.dispatchEvent(ev("pointerup", [600, 100]));
		const slide = root.querySelector('[data-role="slide"]') as HTMLElement;
		slide.dispatchEvent(ev("pointerdown", [900, 600]));
		slide.dispatchEvent(ev("pointermove", [1000, 650]));
		slide.dispatchEvent(ev("pointerup", [1000, 650]));
		send(ed, "z", MOD);
		expect(el(ed, "s2").x).toBe(560);
		send(ed, "z", MOD);
		expect(el(ed, "s2").x).toBe(560);
	});

	it("K10 resizing with a handle is one step", async () => {
		const { ed, root } = await open();
		ed.setSelection(["s1"]);
		const handle = root.querySelector('[data-role="selection-box"] [data-role="handle"][data-dir="se"]') as HTMLElement;
		handle.dispatchEvent(ev("pointerdown", [10, 10]));
		const slide = root.querySelector('[data-role="slide"]') as HTMLElement;
		slide.dispatchEvent(ev("pointermove", [50, 40]));
		slide.dispatchEvent(ev("pointermove", [60, 50]));
		slide.dispatchEvent(ev("pointerup", [60, 50]));
		await tick();
		expect((el(ed, "s1") as unknown as { w: number }).w).toBeGreaterThan(200);
		send(ed, "z", MOD);
		const back = el(ed, "s1") as unknown as { w: number; h: number };
		expect([back.w, back.h]).toEqual([200, 120]);
	});

	it("K10 a group drag is one step for the whole group", async () => {
		const { ed, root } = await open();
		ed.setSelection(["s1", "s2"]);
		boxOf(root, "s1").dispatchEvent(ev("pointerdown", [600, 100]));
		boxOf(root, "s1").dispatchEvent(ev("pointermove", [637, 123]));
		send(ed, "z", MOD);
		expect(xs(ed)).toEqual([100, 560, 560]);
	});
});

describe("Delete and duplicate", () => {
	it("K10 Delete and Backspace remove the selected elements, clear the selection and are consumed", async () => {
		for (const key of ["Delete", "Backspace"]) {
			const { ed, root } = await open();
			ed.setSelection(["t1", "s2"]);
			expect(send(ed, key)).toEqual({ used: true, prevented: true });
			expect(ids(ed)).toEqual(["s1"]);
			expect(ed.debugState().selection).toEqual([]);
			await tick();
			expect(boxOf(root, "t1")).toBeUndefined();
		}
	});

	it("K10 with nothing selected, or while text is edited, Delete is not used", async () => {
		const { ed } = await open();
		expect(send(ed, "Delete")).toEqual({ used: false, prevented: false });
		ed.setSelection(["s1"]);
		ed.editing = "s1";
		expect(send(ed, "Delete")).toEqual({ used: false, prevented: false });
		expect(ids(ed)).toEqual(["t1", "s1", "s2"]);
	});

	it("K10 deleting is one step and undo brings the elements back where they were in the stacking order", async () => {
		const { ed } = await open();
		ed.setSelection(["t1", "s1"]);
		send(ed, "Delete");
		send(ed, "z", MOD);
		expect(ids(ed)).toEqual(["t1", "s1", "s2"]);
		send(ed, "Z", { ...MOD, shiftKey: true });
		expect(ids(ed)).toEqual(["s2"]);
	});

	it("K10 Cmd+D and Ctrl+D copy the selection 16 px down and right, select the copies and consume the key", async () => {
		for (const mod of [{ metaKey: true }, { ctrlKey: true }]) {
			const { ed } = await open();
			ed.setSelection(["s1"]);
			expect(send(ed, "d", mod)).toEqual({ used: true, prevented: true });
			expect(ids(ed).slice(0, 3)).toEqual(["t1", "s1", "s2"]);
			const copy = ed.elements()[3];
			expect(copy).toMatchObject({ type: "shape", shape: "rect", x: 576, y: 106, w: 200, h: 120 });
			expect(copy?.id).not.toBe("s1");
			expect(ed.debugState().selection).toEqual([copy?.id]);
		}
	});

	it("K10 duplicating several elements keeps their order and selects all the copies; the copy has its own data", async () => {
		const { ed } = await open();
		ed.setSelection(["t1", "s2"]);
		send(ed, "d", MOD);
		const added = ed.elements().slice(3);
		expect(added.map((e) => [(e as unknown as { x: number }).x, (e as unknown as { y: number }).y])).toEqual([[116, 96], [576, 316]]);
		expect(ed.debugState().selection).toEqual(added.map((e) => e.id));
		expect(new Set(ed.elements().map((e) => e.id)).size).toBe(5);
		const orig = ed.elements()[0] as unknown as { paras: object };
		expect((added[0] as unknown as { paras: object }).paras).not.toBe(orig.paras);
	});

	it("K10 duplicating twice offsets each copy from the last, and undo removes a copy", async () => {
		const { ed } = await open();
		ed.setSelection(["s1"]);
		send(ed, "d", MOD);
		send(ed, "d", MOD);
		expect(ed.elements().slice(3).map((e) => (e as unknown as { x: number }).x)).toEqual([576, 592]);
		send(ed, "z", MOD);
		expect(ed.elements()).toHaveLength(4);
	});

	it("K10 Cmd+D with nothing selected or in a field is not used", async () => {
		const { ed } = await open();
		expect(send(ed, "d", MOD)).toEqual({ used: false, prevented: false });
		ed.setSelection(["s1"]);
		ed.editing = "s1";
		expect(send(ed, "d", MOD)).toEqual({ used: false, prevented: false });
		expect(ed.elements()).toHaveLength(3);
	});
});
