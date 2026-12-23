// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { mount, setUnsaved, type EditorInstance, type EditorServices } from "../../src/editor/index";
import { HAN } from "./i18n-helpers";

/* K47: undo, redo and save at the left of the toolbar. A press does what the shortcut does: with
 * nothing being edited that is the deck's history, while text is edited it is the browser's own undo
 * of the block (which happy-dom does not have, so the call is what is checked). */

const deck = {
	format: "deckjson",
	version: 1,
	lang: "zh-TW",
	pages: [
		{
			id: "p1",
			elements: [
				{ id: "t1", type: "text", x: 100, y: 80, w: 360, h: 80, text: "Region A" },
				{ id: "tb", type: "table", x: 100, y: 300, colW: [200], rowH: [40], cells: [[{ text: "Item 1" }]] },
			],
		},
	],
};

const opened: EditorInstance[] = [];
afterEach(() => {
	for (const ed of opened.splice(0)) ed.destroy();
	document.body.replaceChildren();
	Reflect.deleteProperty(document, "execCommand");
});

const tick = () => new Promise((r) => setTimeout(r, 0));

async function open(services: EditorServices = {}, lang = "zh-TW") {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const ed = await mount(root, { deck, lang, idPrefix: "t", zoom: 1, services });
	opened.push(ed);
	const role = <T extends HTMLElement = HTMLButtonElement>(r: string) => root.querySelector<T>(`[data-role="${r}"]`) as T;
	const off = () => ["tb-undo", "tb-redo", "tb-save"].map((r) => role(r)?.disabled);
	/** What a mouse does to a button: pointerdown, pointerup, click. Returns the pointerdown, which a
	 *  browser moves the focus after unless it was prevented. */
	const press = async (r: string) => {
		const b = role(r);
		const down = new PointerEvent("pointerdown", { bubbles: true, cancelable: true });
		b.dispatchEvent(down);
		b.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true }));
		b.click();
		await tick();
		return down;
	};
	const key = async (k: string, init: KeyboardEventInit = {}) => {
		const e = new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...init });
		const used = ed.handleKey(e);
		await tick();
		return used;
	};
	const xOf = (id: string) => Number((ed.elements().find((e) => e.id === id) as { x?: number } | undefined)?.x);
	/** Moves t1 one pixel: one step of the deck's history. */
	const nudge = async () => {
		ed.setSelection(["t1"]);
		await key("ArrowRight");
	};
	const dblclick = async (target: Element) => {
		for (let i = 0; i < 2; i++) for (const type of ["pointerdown", "pointerup"]) target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: 150, clientY: 100, pointerId: 1 }));
		await tick();
		return root.querySelector<HTMLElement>("[contenteditable]") as HTMLElement;
	};
	const editText = () => dblclick(root.querySelector('.el[data-id="t1"] .txt') as Element);
	const editCell = () => dblclick(root.querySelector('.el[data-id="tb"] td') as Element);
	const native = vi.fn(() => true);
	Object.defineProperty(document, "execCommand", { value: native, configurable: true });
	const input = async (area: HTMLElement, inputType: string) => {
		area.dispatchEvent(new InputEvent("input", { bubbles: true, inputType }));
		await tick();
	};
	return { ed, root, role, off, press, key, xOf, nudge, editText, editCell, native, input };
}

describe("K47 the buttons", () => {
	it("K47 undo, redo and save lead the toolbar, named with their keys", async () => {
		const { role } = await open({ save: () => undefined });
		const bar = role<HTMLElement>("toolbar");
		expect(Array.from(bar.children).slice(0, 3).map((b) => (b as HTMLElement).dataset.role)).toEqual(["tb-undo", "tb-redo", "tb-save"]);
		expect([role("tb-undo").textContent, role("tb-redo").textContent, role("tb-save").textContent]).toEqual(["復原", "重做", "存檔"]);
		expect([role("tb-undo").title, role("tb-redo").title, role("tb-save").title]).toEqual(["復原（Cmd/Ctrl+Z）", "重做（Cmd/Ctrl+Shift+Z）", "存檔（Cmd/Ctrl+S）"]);
	});

	it("K47 the English interface names them in English", async () => {
		const { role } = await open({ save: () => undefined }, "en");
		const said = ["tb-undo", "tb-redo", "tb-save"].flatMap((r) => [role(r).textContent ?? "", role(r).title]);
		expect(said).toEqual(["Undo", "Undo (Cmd/Ctrl+Z)", "Redo", "Redo (Cmd/Ctrl+Shift+Z)", "Save", "Save (Cmd/Ctrl+S)"]);
		expect(said.filter((s) => HAN.test(s))).toEqual([]);
	});

	it("K47 without a way to save there is no save button", async () => {
		const { root } = await open();
		expect(root.querySelector('[data-role="tb-save"]')).toBeNull();
		expect(root.querySelector('[data-role="tb-undo"]')).not.toBeNull();
	});

	it("K47 a press takes no focus, on a grey button neither", async () => {
		const { press, nudge } = await open({ save: () => undefined });
		await nudge();
		expect((await press("tb-undo")).defaultPrevented).toBe(true);
		for (const r of ["tb-redo", "tb-save"]) expect((await press(r)).defaultPrevented, r).toBe(true);
	});
});

describe("K47 undo and redo of the deck", () => {
	it("K47 they are grey until there is a step, and each does what its key does", async () => {
		const { off, press, nudge, xOf } = await open();
		expect(off()).toEqual([true, true, undefined]);
		await nudge();
		expect(off()).toEqual([false, true, undefined]);
		await press("tb-undo");
		expect(xOf("t1")).toBe(100);
		expect(off()).toEqual([true, false, undefined]);
		await press("tb-redo");
		expect(xOf("t1")).toBe(101);
		expect(off()).toEqual([false, true, undefined]);
	});

	it("K47 the keys change the greying as the buttons do", async () => {
		const { off, key, nudge } = await open();
		await nudge();
		await key("z", { metaKey: true });
		expect(off().slice(0, 2)).toEqual([true, false]);
		await key("z", { metaKey: true, shiftKey: true });
		expect(off().slice(0, 2)).toEqual([false, true]);
		await key("z", { ctrlKey: true });
		await nudge();
		expect(off().slice(0, 2)).toEqual([false, true]);
	});

	it("K47 after a value typed in the panel the button undoes it", async () => {
		const { ed, role, press, off, xOf } = await open();
		ed.setSelection(["t1"]);
		(role<HTMLElement>("props").querySelector('[data-tab="layout"]') as HTMLElement).click();
		const x = role<HTMLInputElement>("pos-x");
		x.focus();
		x.value = "5";
		x.dispatchEvent(new Event("change", { bubbles: true }));
		await tick();
		expect(xOf("t1")).not.toBe(100);
		expect(off()[0]).toBe(false);
		await press("tb-undo");
		expect(xOf("t1")).toBe(100);
	});
});

describe("K47 while text is edited", () => {
	for (const [what, enter] of [["a text box", "editText"], ["a table cell", "editCell"]] as const) {
		it(`K47 in ${what} the buttons drive the browser's undo of the block and the edit goes on`, async () => {
			const h = await open();
			await h.nudge(); // a step of the deck's history, which the keys do not touch while text is edited
			const area = await h[enter]();
			expect(document.activeElement).toBe(area);
			expect(h.off().slice(0, 2)).toEqual([true, true]); // nothing typed: the keys would do nothing
			await h.input(area, "insertText");
			expect(h.off().slice(0, 2)).toEqual([false, true]);
			await h.press("tb-undo");
			expect(h.native).toHaveBeenLastCalledWith("undo");
			expect(h.ed.editing).not.toBeNull();
			expect(document.activeElement).toBe(area);
			expect(h.xOf("t1")).toBe(101);
			await h.input(area, "historyUndo");
			expect(h.off()[1]).toBe(false);
			await h.press("tb-redo");
			expect(h.native).toHaveBeenLastCalledWith("redo");
			await h.input(area, "historyRedo");
			expect(h.off()[1]).toBe(true);
		});
	}

	it("K47 typing after an undo ends the redo side", async () => {
		const h = await open();
		const area = await h.editText();
		await h.input(area, "insertText");
		await h.input(area, "historyUndo");
		await h.input(area, "insertText");
		expect(h.off()[1]).toBe(true);
	});

	it("K47 during an input method composition a press changes nothing", async () => {
		const h = await open();
		const area = await h.editText();
		await h.input(area, "insertText");
		area.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
		h.role("tb-undo").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true }));
		area.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true })); // the press may end it
		h.role("tb-undo").click();
		expect(h.native).not.toHaveBeenCalled();
		await h.press("tb-undo"); // the next press, after the composition, works again
		expect(h.native).toHaveBeenLastCalledWith("undo");
	});

	it("K47 a composition whose block went away without ending it does not leave the buttons dead", async () => {
		const h = await open();
		await h.nudge();
		h.role<HTMLElement>("slide").dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
		h.role<HTMLElement>("slide").dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
		await h.press("tb-undo");
		expect(h.xOf("t1")).toBe(100);
	});

	it("K47 save during a composition saves what is on screen and leaves the edit alone", async () => {
		const saved: string[] = [];
		const h = await open({ save: () => void saved.push(JSON.stringify(h.ed.currentDeck())) });
		const area = await h.editText();
		area.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
		(area.querySelector("[data-r]") as HTMLElement).textContent = "Region ㄅ";
		setUnsaved(h.ed, true);
		await h.press("tb-save");
		expect(saved).toHaveLength(1);
		expect(saved[0]).toContain("Region ㄅ");
		expect(h.ed.editing).toBe("t1");
		expect(document.activeElement).toBe(area);
	});
});

describe("K47 save", () => {
	it("K47 is grey without unsaved changes, and stays pressable until the shell says they are saved", async () => {
		const save = vi.fn();
		const { ed, off, press } = await open({ save });
		expect(off()[2]).toBe(true);
		await press("tb-save");
		expect(save).not.toHaveBeenCalled();
		setUnsaved(ed, true);
		expect(off()[2]).toBe(false);
		await press("tb-save");
		expect(save).toHaveBeenCalledTimes(1);
		expect(off()[2]).toBe(false);
		setUnsaved(ed, false);
		expect(off()[2]).toBe(true);
	});
});

describe("K47 the shape editor", () => {
	it("K47 while it is open the buttons follow and drive its own steps, like the keys", async () => {
		const { ed, root, off, press } = await open();
		(root.querySelector('[data-role="add-shape"]') as HTMLElement).click();
		(root.querySelector('[data-role="shape-option"][data-shape="custGeom"]') as HTMLElement).click();
		await tick();
		const steps = () => ed.debugState().geom as unknown as { undo: number; redo: number };
		expect(off().slice(0, 2)).toEqual([true, true]); // the slide has a step (the new shape), the shape editor none
		const svg = root.querySelector("svg.dje-geom-canvas") as SVGElement;
		svg.getBoundingClientRect = () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) });
		for (const type of ["pointerdown", "pointerup"]) svg.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 60, clientY: 60 }));
		expect(steps().undo).toBe(1);
		expect(off().slice(0, 2)).toEqual([false, true]);
		await press("tb-undo");
		expect(steps()).toMatchObject({ undo: 0, redo: 1 });
		expect(off().slice(0, 2)).toEqual([true, false]);
	});
});
