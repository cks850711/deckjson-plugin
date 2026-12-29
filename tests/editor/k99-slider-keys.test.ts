// @vitest-environment happy-dom
/* K99: a slider of the panel keeps the focus after it was dragged. The Cmd/Ctrl shortcuts act on the deck there, its
 * bare keys stay its own, and what happens in the middle of a drag leaves every step undoable. */
import { describe, expect, it } from "vitest";
import type { EditorInstance } from "../../src/editor/index";
import { cleanUp, el, open, press, role, tick } from "./multi-helpers";

cleanUp();

const three = ["a1", "a2", "a3"];
const fire = (o: HTMLElement, t: string): void => void o.dispatchEvent(t.startsWith("pointer") ? new PointerEvent(t, { bubbles: true }) : new Event(t, { bubbles: true }));
function slider(root: Element, r: string): HTMLInputElement {
	const o = role<HTMLInputElement>(root, r);
	if (!o) throw new Error(`no ${r}`);
	return o;
}
function put(root: Element, r: string, v: string): void {
	const o = slider(root, r);
	o.value = v;
	fire(o, "input");
}
/** Presses the slider as a mouse does, which gives it the focus, and moves it. */
function hold(root: Element, r: string, ...values: string[]): void {
	fire(slider(root, r), "pointerdown");
	slider(root, r).focus();
	for (const v of values) put(root, r, v);
}
function release(root: Element, r: string): void {
	fire(slider(root, r), "pointerup");
	fire(slider(root, r), "change");
}
const key = (ed: EditorInstance, k: string, mods: KeyboardEventInit = {}): boolean => ed.handleKey(new KeyboardEvent("keydown", { key: k, cancelable: true, ...mods }));
const json = (ed: EditorInstance): string => JSON.stringify(ed.deck);

async function start(ids: readonly string[], tab = "layout"): Promise<{ ed: EditorInstance; root: HTMLDivElement }> {
	const { ed, root } = await open();
	ed.setSelection([...ids]);
	if (ids.length === 1) await press(root, "prop-tab", ["data-tab", tab]);
	await tick();
	return { ed, root };
}

/** Every slider of the panel: its role, the selection and the tab it is found with, a value to drag it to. */
const SLIDERS = [
	["opacity of several", "opacity", three, "layout", "40"],
	["opacity of one", "opacity", ["a1"], "layout", "40"],
	["scale", "scale-slider", ["a1"], "layout", "1.4"],
	["yellow dot", "adj-slider", ["s2"], "content", "30000"],
] as const;

describe.each(SLIDERS)("K99 keys on a slider: %s", (_n, r, ids, tab, v) => {
	it.each(["metaKey", "ctrlKey"] as const)("K99 undo and redo act right after the drag (%s)", async (mod) => {
		const { ed, root } = await start(ids, tab);
		const before = json(ed);
		hold(root, r, v);
		release(root, r);
		await tick();
		const after = json(ed);
		expect(after).not.toBe(before);
		slider(root, r).focus();
		expect(key(ed, "z", { [mod]: true })).toBe(true);
		await tick();
		expect(json(ed)).toBe(before);
		slider(root, r).focus();
		expect(key(ed, "z", { [mod]: true, shiftKey: true })).toBe(true);
		await tick();
		expect(json(ed)).toBe(after);
	});

	it("K99 the bare keys are left to the slider", async () => {
		const { ed, root } = await start(ids, tab);
		const before = json(ed);
		slider(root, r).focus();
		for (const k of ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Delete", "Backspace"]) {
			expect(key(ed, k)).toBe(false);
			expect(key(ed, k, { shiftKey: true })).toBe(false);
			expect(key(ed, k, { metaKey: true })).toBe(false);
		}
		expect(json(ed)).toBe(before);
	});

	it("K99 undo in the middle of a drag takes back what was dragged, and the rest is a step of its own", async () => {
		const { ed, root } = await start(ids, tab);
		const before = json(ed);
		hold(root, r, v);
		expect(key(ed, "z", { metaKey: true })).toBe(true);
		await tick();
		expect(json(ed)).toBe(before);
		put(root, r, v);
		release(root, r);
		await tick();
		expect(json(ed)).not.toBe(before);
		ed.undo();
		expect(json(ed)).toBe(before);
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K99 a copy made in the middle of a drag is an element of its own", async () => {
		const { ed, root } = await start(ids, tab);
		const before = json(ed);
		hold(root, r, v);
		expect(key(ed, "d", { metaKey: true })).toBe(true);
		await tick();
		put(root, r, v);
		release(root, r);
		await tick();
		const all = ed.elements().map((e) => e.id);
		expect(new Set(all).size).toBe(all.length);
		while (ed.history.canUndo()) ed.undo();
		expect(json(ed)).toBe(before);
	});
});

describe("K99 other fields keep their undo keys", () => {
	it.each(["pos-x", "size-w"])("K99 Cmd+Z in %s is the field's", async (r) => {
		const { ed, root } = await start(["a1"]);
		hold(root, "opacity", "40");
		release(root, "opacity");
		await tick();
		const after = json(ed);
		slider(root, r).focus();
		expect(key(ed, "z", { metaKey: true })).toBe(false);
		expect(key(ed, "d", { metaKey: true })).toBe(false);
		expect(json(ed)).toBe(after);
	});
});

describe.each([["multi", three], ["single", ["a1"]]] as const)("K99 the opacity slider is interrupted: %s", (_n, ids) => {
	it("K99 undo in the middle of a drag, then go on: the rest can be undone", async () => {
		const { ed, root } = await start(ids);
		const before = json(ed);
		fire(slider(root, "opacity"), "pointerdown");
		put(root, "opacity", "50");
		put(root, "opacity", "40");
		ed.undo();
		await tick();
		expect(json(ed)).toBe(before);
		put(root, "opacity", "30");
		expect(el(ed, "a1").opacity).toBe(30);
		release(root, "opacity");
		await tick();
		expect(ed.history.canUndo()).toBe(true);
		ed.undo();
		expect(json(ed)).toBe(before);
	});

	it("K99 selection changed in the middle of a drag: the others get their own step", async () => {
		const { ed, root } = await start(ids);
		fire(slider(root, "opacity"), "pointerdown");
		put(root, "opacity", "50");
		const mid = json(ed);
		ed.setSelection(["a4", "a6"]);
		await tick();
		put(root, "opacity", "20");
		await tick();
		ed.undo();
		expect(json(ed)).toBe(mid);
	});
});
