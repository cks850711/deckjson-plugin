// @vitest-environment happy-dom
/* Tests added after the stage 3 mutation run: opening pages, undo and the draw queue of the
 * editor instance (K10, K24, K08). */
import { afterEach, describe, expect, it, vi } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";
import { installFakeCanvas } from "../core/render-dom";

installFakeCanvas();

const deck = () => ({
	format: "deckjson",
	version: 1,
	lang: "zh-TW",
	pages: [
		{ id: "p1", elements: [{ id: "t1", type: "text", x: 100, y: 80, w: 300, h: 60, paras: [{ runs: [{ text: "A" }] }] }] },
		{ id: "p2", name: "Second", section: "Part B", elements: [] },
		{ id: "p3", skip: true, elements: [] },
		{ id: "p4", section: "Part C", elements: [] },
	],
});

const opened: EditorInstance[] = [];
afterEach(() => {
	for (const ed of opened.splice(0)) ed.destroy();
	document.body.replaceChildren();
});

async function open(d: unknown = deck(), idPrefix?: string): Promise<{ ed: EditorInstance; root: HTMLDivElement }> {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const ed = await mount(root, { deck: d, lang: "zh", zoom: 1, ...(idPrefix ? { idPrefix } : {}) });
	opened.push(ed);
	return { ed, root };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe("opening pages and undo", () => {
	it("K24 opening a page ends master editing even for the page that is already open", async () => {
		const { ed } = await open();
		ed.masterEdit = true;
		ed.openPage("p1");
		expect(ed.masterEdit).toBe(false);
		ed.masterEdit = true;
		ed.openPage("p3");
		expect(ed.masterEdit).toBe(false);
	});

	it("K24 opening the page that is already open, or one that does not exist, changes nothing", async () => {
		const { ed } = await open();
		ed.setSelection(["t1"]);
		const render = vi.spyOn(ed, "render");
		ed.openPage("p1");
		ed.openPage("no-such-page");
		expect(ed.debugState().page).toBe("p1");
		expect(ed.debugState().selection).toEqual(["t1"]);
		expect(render).not.toHaveBeenCalled();
	});

	it("K24 opening another page clears the selection at once and draws once", async () => {
		const { ed } = await open();
		ed.setSelection(["t1"]);
		ed.editing = null;
		const render = vi.spyOn(ed, "render");
		ed.openPage("p2");
		expect(ed.selIds).toEqual([]);
		expect(render).toHaveBeenCalledTimes(1);
	});

	it("K24 opening a page while text is edited ends the edit without its own draw, and draws once", async () => {
		const { ed, root } = await open();
		const t = (root.querySelector('.el[data-id="t1"]') as HTMLElement).querySelector(".txt") as HTMLElement;
		for (let i = 0; i < 2; i++) for (const type of ["pointerdown", "pointerup"]) t.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: 150, clientY: 100, pointerId: 1 }));
		await tick();
		expect(ed.debugState().editing).toBe("t1");
		const render = vi.spyOn(ed, "render");
		ed.openPage("p2");
		expect(ed.debugState().editing).toBeNull();
		expect(render).toHaveBeenCalledTimes(1);
	});

	it("K10 undo with nothing to undo changes nothing", async () => {
		const { ed } = await open();
		const render = vi.spyOn(ed, "render");
		ed.undo();
		ed.redo();
		expect(render).not.toHaveBeenCalled();
	});

	it("K10 undoing leaves master editing when the restored deck has no master in use", async () => {
		const { ed } = await open();
		ed.masterEdit = true;
		expect(ed.elements()).toEqual([]);
		ed.commitUndo();
		ed.undo();
		expect(ed.masterEdit).toBe(false);
	});

	it("K10 undoing keeps master editing when the restored deck's master is on", async () => {
		const { ed } = await open();
		(ed.deck as unknown as { master: unknown }).master = { on: true, elements: [] };
		ed.masterEdit = true;
		ed.commitUndo();
		ed.undo();
		expect(ed.masterEdit).toBe(true);
	});
});

describe("drawing", () => {
	it("K08 moves that arrive while a live draw runs share one more draw, and the next one starts fresh", async () => {
		const { ed } = await open();
		const render = vi.spyOn(ed, "render");
		ed.renderLive();
		ed.renderLive();
		ed.renderLive();
		expect(render).toHaveBeenCalledTimes(1);
		await new Promise((r) => setTimeout(r, 30));
		expect(render).toHaveBeenCalledTimes(2);
		ed.renderLive();
		expect(render).toHaveBeenCalledTimes(3);
		await new Promise((r) => setTimeout(r, 30));
		expect(render).toHaveBeenCalledTimes(3);
	});

	it("K08 boxes are placed by position and size; a table keeps its size and an element without a size keeps its box", async () => {
		const { ed, root } = await open();
		const box = root.querySelector('.el[data-id="t1"]') as HTMLElement;
		ed.placeBoxes([{ id: "t1", type: "text", x: 5, y: 6, w: 70, h: 80 }]);
		expect([box.style.left, box.style.top, box.style.width, box.style.height]).toEqual(["5px", "6px", "70px", "80px"]);
		ed.placeBoxes([{ id: "t1", type: "table", x: 7, y: 8, w: 10, h: 10 }]);
		expect([box.style.left, box.style.top, box.style.width, box.style.height]).toEqual(["7px", "8px", "70px", "80px"]);
		ed.placeBoxes([{ id: "t1", type: "text", x: 9, y: 9, h: 20 }]);
		expect([box.style.width, box.style.height]).toEqual(["70px", "80px"]);
		ed.placeBoxes([{ id: "t1", type: "text", x: 9, y: 9, w: 20 }]);
		expect([box.style.width, box.style.height]).toEqual(["70px", "80px"]);
		ed.placeBoxes([{ id: "gone", type: "text", x: 1, y: 1, w: 1, h: 1 }]);
	});
});
