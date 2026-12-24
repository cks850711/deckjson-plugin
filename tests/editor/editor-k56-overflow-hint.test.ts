// @vitest-environment happy-dom
/* The hint under the canvas for text that does not fit its box: it counts the red frames (K15) on the
 * page being shown, and a press goes to the next one. */
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";
import { installFakeCanvas } from "../core/render-dom";
import { dbl, role, tick } from "./format-helpers";

installFakeCanvas();

const text = (id: string, s = "Item 1") => ({ id, type: "text", x: 40, y: 40, w: 300, h: 60, paras: [{ runs: [{ text: s }] }] });
const deck = {
	format: "deckjson",
	version: 1,
	lang: "zh-TW",
	master: { on: true, flatten: false, elements: [text("m1", "Region A")] },
	pages: [
		{ id: "p1", elements: [text("t1"), text("t2"), text("t3")] },
		{ id: "p2", elements: [text("t4")] },
		{ id: "p3", elements: [text("t5")] },
	],
};

/* The test DOM does no layout: the elements named in `tall` report a text block higher than their box. */
const tall = new Set<string>();
const realHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollHeight");
Object.defineProperty(HTMLElement.prototype, "scrollHeight", {
	configurable: true,
	get(this: HTMLElement) {
		return this.classList.contains("txt") && tall.has(this.closest<HTMLElement>("[data-id]")?.dataset.id ?? "") ? 200 : 0;
	},
});

const opened: EditorInstance[] = [];
afterEach(() => {
	for (const ed of opened.splice(0)) ed.destroy();
	document.body.replaceChildren();
	tall.clear();
});
afterAll(() => {
	if (realHeight) Object.defineProperty(HTMLElement.prototype, "scrollHeight", realHeight);
	else Reflect.deleteProperty(HTMLElement.prototype, "scrollHeight");
});

async function open(overflowing: string[], lang = "zh"): Promise<{ ed: EditorInstance; root: HTMLDivElement }> {
	for (const id of overflowing) tall.add(id);
	const root = document.createElement("div");
	document.body.appendChild(root);
	const ed = await mount(root, { deck: structuredClone(deck), lang, idPrefix: "t", zoom: 1 });
	opened.push(ed);
	await settle();
	return { ed, root };
}

/** Past the pause the hint takes after the last change. */
const settle = () => new Promise((r) => setTimeout(r, 350));
const hint = (root: Element) => role<HTMLElement>(root, "overflow-hint") as HTMLElement;
const press = async (root: Element) => {
	hint(root).click();
	await tick();
};

describe("K56 the hint for text that does not fit", () => {
	it("K56 says how many boxes of this page overflow, under the canvas, and says in its tooltip that it is this page", async () => {
		const { root } = await open(["t1", "t3", "t4"]);
		expect(hint(root).hidden).toBe(false);
		expect(hint(root).textContent).toBe("ℹ 本頁 2 處文字超出外框");
		expect(hint(root).tagName).toBe("BUTTON");
		expect(hint(root).title).toContain("這一頁");
		expect(role(root, "view-bar")?.contains(hint(root))).toBe(true);
	});

	it("K56 is not there when nothing overflows", async () => {
		const { root } = await open([]);
		expect(hint(root).hidden).toBe(true);
		expect(hint(root).textContent).toBe("");
	});

	it("K56 a press goes to the next such box and round again, with no undo step and no change to the deck", async () => {
		const { ed, root } = await open(["t1", "t3"]);
		const before = JSON.stringify(ed.debugState().deck);
		const went: string[][] = [];
		for (let i = 0; i < 3; i++) {
			await press(root);
			went.push(ed.debugState().selection);
		}
		expect(went).toEqual([["t1"], ["t3"], ["t1"]]);
		expect(ed.history.canUndo()).toBe(false);
		expect(JSON.stringify(ed.debugState().deck)).toBe(before);
	});

	it("K56 follows the page that is shown", async () => {
		const { ed, root } = await open(["t1", "t2", "t4"]);
		ed.openPage("p2");
		await settle();
		expect(hint(root).textContent).toBe("ℹ 本頁 1 處文字超出外框");
		ed.openPage("p3");
		await settle();
		expect(hint(root).hidden).toBe(true);
	});

	it("K56 while the master is edited it counts and visits the master's boxes; on a page they are not counted", async () => {
		const { ed, root } = await open(["m1"]);
		expect(hint(root).hidden).toBe(true);
		ed.setMasterEdit(true);
		await settle();
		expect(hint(root).textContent).toBe("ℹ 母版 1 處文字超出外框");
		await press(root);
		expect(ed.debugState().selection).toEqual(["m1"]);
		expect(ed.debugState().masterEdit).toBe(true);
	});

	it("K56 comes while the text is typed, and a press then ends the typing and goes on to the box", async () => {
		const { ed, root } = await open(["t3"]);
		const block = await dbl(root, "t1");
		tall.add("t1");
		block.textContent = "Item 1 and a lot more";
		block.dispatchEvent(new Event("input", { bubbles: true }));
		await settle();
		expect(hint(root).textContent).toBe("ℹ 本頁 2 處文字超出外框");
		expect(ed.debugState().editing).toBe("t1");
		await press(root); // the one after the box being typed in
		expect(ed.debugState().editing).toBeNull();
		expect(ed.debugState().selection).toEqual(["t3"]);
		ed.undo();
		await tick();
		expect(ed.history.canUndo()).toBe(false); // the typing was the only step
	});

	it("K56 the press leaves the keyboard focus where it was", async () => {
		const { root } = await open(["t1"]);
		const down = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
		hint(root).dispatchEvent(down);
		expect(down.defaultPrevented).toBe(true);
	});

	it("K56 the English interface says it in English", async () => {
		const { ed, root } = await open(["t1", "m1"], "en");
		expect(hint(root).textContent).toBe("ℹ Overflowing text on this slide: 1");
		expect(hint(root).title).toContain("this slide");
		ed.setMasterEdit(true);
		await settle();
		expect(hint(root).textContent).toBe("ℹ Overflowing text on the master: 1");
	});
});
