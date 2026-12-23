// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { enterTyped, mount, typedWaiting, type EditorInstance } from "../../src/editor/index";

/* K47: saving enters what is typed in a field that has not been left. The field keeps the focus, the caret
 * and an input method's composition, and typing, saving and leaving are one undo step. */

const deck = {
	format: "deckjson",
	version: 1,
	lang: "zh-TW",
	pages: [
		{
			id: "p1",
			elements: [
				{ id: "t1", type: "text", x: 100, y: 80, w: 360, h: 80, text: "Region A" },
				{ id: "t2", type: "text", x: 100, y: 200, w: 360, h: 80, text: "Item 1" },
				{ id: "s1", type: "shape", shape: "rect", x: 500, y: 80, w: 100, h: 60 },
			],
		},
	],
};

type Field = HTMLInputElement & HTMLTextAreaElement;
type Probe = { x: number; rot?: number; w: number; link?: { url: string }; paras: { runs: { sizePt?: number }[] }[] };

const opened: EditorInstance[] = [];
afterEach(() => {
	for (const ed of opened.splice(0)) ed.destroy();
	document.body.replaceChildren();
});

const tick = () => new Promise((r) => setTimeout(r, 0));

async function open(select: string[] = [], tab?: string) {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const ed = await mount(root, { deck, lang: "zh-TW", idPrefix: "t", zoom: 1 });
	opened.push(ed);
	const find = <T extends HTMLElement = Field>(r: string) => root.querySelector<T>(`[data-role="${r}"]`) as T;
	const settle = async () => {
		await ed.render();
		await tick();
	};
	ed.setSelection(select);
	if (tab) root.querySelector<HTMLElement>(`[data-role="prop-tab"][data-tab="${tab}"]`)?.click();
	/** The field gets the focus and then holds `value`, as after typing: `input`, no `change`. */
	const type = (n: Field, value: string) => {
		n.focus();
		n.value = value;
		n.dispatchEvent(new InputEvent("input", { bubbles: true }));
	};
	const save = async () => {
		enterTyped(ed);
		await settle();
	};
	/** Leaving a field that was typed into: the browser sends `change`, then the focus goes. */
	const leave = async (n: Field) => {
		n.dispatchEvent(new Event("change", { bubbles: true }));
		n.blur();
		await settle();
	};
	const el = (id = "t1") => ed.elements().find((e) => e.id === id) as unknown as Probe;
	const notes = () => ed.page().notes ?? "";
	/** How many undo steps there are; takes them all back. */
	const steps = () => {
		let n = 0;
		for (; ed.history.canUndo(); n++) ed.undo();
		return n;
	};
	const key = (k: string) => ed.handleKey(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
	return { ed, root, find, type, save, leave, settle, el, notes, steps, key };
}

describe("K47 the focus stays in the field", () => {
	it("K47 the notes keep the focus and the selection", async () => {
		const o = await open();
		const n = o.find("page-notes");
		o.type(n, "Region A");
		n.setSelectionRange(2, 5);
		await o.save();
		expect(o.notes()).toBe("Region A");
		expect(document.activeElement).toBe(n);
		expect([n.selectionStart, n.selectionEnd]).toEqual([2, 5]);
		expect(typedWaiting(o.ed)).toBe(false);
	});

	it("K47 Backspace after the save is the field's, not the selected element's", async () => {
		const o = await open(["t1"], "layout");
		const x = o.find("pos-x");
		o.type(x, "200");
		await o.save();
		expect(o.el().x).toBe(200);
		expect(document.activeElement).toBe(x);
		expect(o.key("Backspace")).toBe(false);
		expect(o.ed.elements()).toHaveLength(3);
	});

	it("K47 a field whose entry changes the rows of the panel is not replaced", async () => {
		const o = await open(["s1"], "effects");
		const link = o.find("object-link");
		o.type(link, "https://example.com/a");
		await o.save();
		expect(o.el("s1").link?.url).toBe("https://example.com/a");
		expect(o.find("object-link")).toBe(link);
		expect(document.activeElement).toBe(link);
		expect(o.find("object-link-tip")).toBeNull();
		await o.leave(link);
		/* Left: the panel now has the row the link brings. */
		expect(o.find("object-link-tip")).not.toBeNull();
		expect(o.steps()).toBe(1);
		expect(o.el("s1").link).toBeUndefined();
	});

	it("K47 while the text of a box is edited, its draw does not take the focus from the field", async () => {
		const o = await open(["t1"], "content");
		const block = o.root.querySelector('.el[data-id="t1"] .txt') as Element;
		for (let i = 0; i < 2; i++) for (const type of ["pointerdown", "pointerup"]) block.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: 150, clientY: 100, pointerId: 1 }));
		await o.settle();
		expect(o.ed.editing).toBe("t1");
		const size = o.find("font-size");
		o.type(size, "28");
		await o.save();
		expect(o.el().paras[0]?.runs[0]?.sizePt).toBe(28);
		expect(document.activeElement).toBe(size);
		expect(o.ed.editing).toBe("t1");
	});

	/* The shell reads the deck in the same task to ask about unsaved edits and to keep the working copy. */
	it("K47 a size entered while the text is edited is in the deck read at once, and stays", async () => {
		const o = await open(["t1"], "content");
		const block = o.root.querySelector('.el[data-id="t1"] .txt') as Element;
		for (let i = 0; i < 2; i++) for (const type of ["pointerdown", "pointerup"]) block.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: 150, clientY: 100, pointerId: 1 }));
		await o.settle();
		const size = o.find("font-size");
		const read = () => (o.ed.currentDeck().pages[0]?.elements[0] as unknown as Probe).paras[0]?.runs[0]?.sizePt;
		o.type(size, "28");
		enterTyped(o.ed);
		expect(read()).toBe(28);
		await o.settle();
		expect([read(), o.el().paras[0]?.runs[0]?.sizePt, o.ed.editing]).toEqual([28, 28, "t1"]);
	});

	it("K47 the whole-deck dialog keeps the field that was saved", async () => {
		const o = await open();
		o.find<HTMLButtonElement>("deck-open").click();
		await o.settle();
		const font = o.find("deck-font");
		o.type(font, "Arial Narrow");
		font.setSelectionRange(3, 3);
		await o.save();
		expect(Object.values(o.ed.deck.fonts)).toContain("Arial Narrow");
		expect(document.activeElement).toBe(font);
		expect(font.isConnected).toBe(true);
		expect(font.selectionStart).toBe(3);
		await o.leave(font);
		expect(o.steps()).toBe(1);
	});
});

describe("K47 an input method composing in the field", () => {
	it("K47 saves what is confirmed and leaves the composition alone", async () => {
		const o = await open();
		const n = o.find("page-notes");
		o.type(n, "Region ");
		n.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
		o.type(n, "Region ㄊㄞ");
		await o.save();
		expect(o.notes()).toBe("Region ");
		expect(n.value).toBe("Region ㄊㄞ");
		expect(document.activeElement).toBe(n);
		/* Nothing confirmed since: saving again has nothing to enter. */
		expect(typedWaiting(o.ed)).toBe(false);
		o.type(n, "Region 台");
		n.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true }));
		await o.save();
		expect(o.notes()).toBe("Region 台");
		await o.leave(n);
		expect(o.steps()).toBe(1);
		expect(o.notes()).toBe("");
	});
});

describe("K47 undo steps", () => {
	it("K47 typing, saving and leaving are one step", async () => {
		const o = await open();
		const n = o.find("page-notes");
		o.type(n, "Region A");
		await o.save();
		await o.leave(n);
		expect(o.steps()).toBe(1);
		expect(o.notes()).toBe("");
	});

	it("K47 typing on after a save and saving again is still one step, and redo gives it all back", async () => {
		const o = await open();
		const n = o.find("page-notes");
		for (const text of ["Region", "Region A", "Region AB"]) {
			o.type(n, text);
			await o.save();
		}
		o.type(n, "Region ABC");
		await o.leave(n);
		o.ed.undo();
		await o.settle();
		expect([o.notes(), o.ed.history.canUndo()]).toEqual(["", false]);
		o.ed.redo();
		await o.settle();
		expect(o.notes()).toBe("Region ABC");
	});

	it("K47 a later visit of the same field is a step of its own", async () => {
		const o = await open();
		const n = o.find("page-notes");
		o.type(n, "Region A");
		await o.save();
		await o.leave(n);
		o.type(n, "Region B");
		await o.leave(n);
		expect(o.steps()).toBe(2);
	});

	it("K47 saving with a focused field nobody typed into records nothing", async () => {
		const o = await open(["t1"], "layout");
		o.find("pos-x").focus();
		await o.save();
		expect(o.ed.history.canUndo()).toBe(false);
	});

	it("K47 a relative scale is applied once", async () => {
		const o = await open(["t1", "t2"]);
		const scale = o.find("group-scale");
		o.type(scale, "200");
		await o.save();
		expect(o.el().w).toBe(720);
		expect(scale.value).toBe("100");
		await o.leave(scale);
		expect(o.el().w).toBe(720);
		expect(o.steps()).toBe(1);
	});

	it("K47 a relative scale is not applied twice when the field is left before the draw", async () => {
		const o = await open(["t1", "t2"]);
		const scale = o.find("group-scale");
		o.type(scale, "200");
		enterTyped(o.ed);
		await o.leave(scale);
		expect([o.el().w, scale.value]).toEqual([720, "100"]);
	});

	it("K47 leaving a saved field does not put its value over what was done since", async () => {
		const o = await open(["t1"], "layout");
		const x = o.find("pos-x");
		o.type(x, "7");
		await o.save();
		o.find<HTMLButtonElement>("align-page-h").click();
		await o.settle();
		const centred = o.el().x;
		expect(centred).not.toBe(7);
		await o.leave(x);
		expect(o.el().x).toBe(centred);
		expect(o.steps()).toBe(2);
	});
});

describe("K47 values that are not entered", () => {
	it("K47 an emptied number box is half typed and stays as it is", async () => {
		const o = await open(["t1"], "layout");
		const x = o.find("pos-x");
		o.type(x, "");
		expect(typedWaiting(o.ed)).toBe(false);
		await o.save();
		expect([o.el().x, x.value, o.ed.history.canUndo()]).toEqual([100, "", false]);
	});

	it("K47 a refused value stays in the field, records nothing and is refused again on leaving", async () => {
		const o = await open(["s1"], "effects");
		const link = o.find("object-link");
		o.type(link, "javascript:x");
		await o.save();
		expect([o.el("s1").link, link.value, o.ed.history.canUndo()]).toEqual([undefined, "javascript:x", false]);
		expect(document.activeElement).toBe(link);
		await o.leave(link);
		expect(link.value).toBe("");
	});
});
