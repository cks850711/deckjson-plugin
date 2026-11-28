// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";

const deck = {
	format: "deckjson",
	version: 1,
	lang: "zh-TW",
	zones: [{ name: "footer", x: 0, y: 660, w: 1280, h: 60 }],
	pages: [
		{
			id: "p1",
			elements: [
				{ id: "t1", type: "text", x: 100, y: 80, w: 300, h: 60, paras: [{ runs: [{ text: "A", sizePt: 20 }] }] },
				{ id: "s1", type: "shape", shape: "rect", x: 560, y: 90, w: 200, h: 120, linePt: 2 },
				{ id: "s2", type: "shape", shape: "rect", x: 860, y: 100, w: 220, h: 110, rot: 30 },
				{ id: "im", type: "image", x: 100, y: 400, w: 200, h: 100, dataUrl: "data:image/png;base64,iVBORw0KGgo=" },
				{ id: "tb", type: "table", x: 400, y: 400, colW: [100, 100], rowH: [30, 30], cells: [[{ text: "a" }, { text: "b" }], [{ text: "c" }, { text: "d" }]] },
				{ id: "ln", type: "shape", shape: "line", x: 100, y: 600, w: 200, h: 40 },
			],
		},
	],
};

const opened: EditorInstance[] = [];
afterEach(() => {
	for (const ed of opened.splice(0)) ed.destroy();
	document.body.replaceChildren();
});

async function open(zoom = 1, settings: Record<string, unknown> = {}): Promise<{ ed: EditorInstance; root: HTMLDivElement }> {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const ed = await mount(root, { deck, lang: "zh", idPrefix: "t", zoom, settings });
	opened.push(ed);
	return { ed, root };
}

const boxOf = (root: Element, id: string) => Array.from(root.querySelectorAll<HTMLElement>(".el[data-id]")).find((n) => n.dataset.id === id) as HTMLElement;
const handleOf = (root: Element, dir: string) => root.querySelector<HTMLElement>(`[data-role="selection-box"] [data-role="handle"][data-dir="${dir}"]`) as HTMLElement;
const el = (ed: EditorInstance, id: string) => ed.elements().find((e) => e.id === id) as unknown as Record<string, unknown>;
const ev = (type: string, [x, y]: [number, number], pointerId = 1, init: PointerEventInit = {}) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId, ...init });
const tick = () => new Promise((r) => setTimeout(r, 0));
/* A drag keeps receiving its events through pointer capture on the slide: the handle that was
   pressed is redrawn (and detached) as soon as the box changes, so later events go to the slide. */
const slideOf = (root: Element) => root.querySelector('[data-role="slide"]') as HTMLElement;

/** Presses `dir`'s handle of the current selection, drags by (dx, dy) and leaves the pointer down. */
function dragHandle(root: Element, dir: string, by: [number, number], init: PointerEventInit = {}): HTMLElement {
	handleOf(root, dir).dispatchEvent(ev("pointerdown", [10, 10], 1, init));
	const slide = slideOf(root);
	slide.dispatchEvent(ev("pointermove", [10 + by[0], 10 + by[1]]));
	return slide;
}

describe("resizing with handles", () => {
	it("K08 dragging a corner handle resizes the selected element and keeps the opposite corner", async () => {
		const { ed, root } = await open();
		ed.setSelection(["s1"]);
		dragHandle(root, "se", [40, 30]);
		expect(el(ed, "s1")).toMatchObject({ x: 560, y: 90, w: 240, h: 150 });
	});

	it("K08 dragging the top-left handle moves the element's origin", async () => {
		const { ed, root } = await open();
		ed.setSelection(["s1"]);
		dragHandle(root, "nw", [-20, -15]);
		expect(el(ed, "s1")).toMatchObject({ x: 540, y: 75, w: 220, h: 135 });
	});

	it("K08 an edge handle changes one dimension only", async () => {
		const { ed, root } = await open();
		ed.setSelection(["s1"]);
		dragHandle(root, "e", [30, 9]);
		expect(el(ed, "s1")).toMatchObject({ x: 560, y: 90, w: 230, h: 120 });
	});

	it("K08 while dragging the selection box and the drawn box follow the new size", async () => {
		const { ed, root } = await open();
		ed.setSelection(["s1"]);
		const box = boxOf(root, "s1");
		dragHandle(root, "se", [40, 30]);
		expect(box.style.width).toBe("240px");
		expect(box.style.height).toBe("150px");
		const sel = root.querySelector<HTMLElement>('[data-role="selection-box"]');
		expect(sel?.style.width).toBe("240px");
		expect(ed.drag).not.toBeNull();
	});

	it("K08 releasing the handle ends the drag, draws the page at the new size and keeps the selection", async () => {
		const { ed, root } = await open();
		ed.setSelection(["s1"]);
		dragHandle(root, "se", [40, 30]);
		slideOf(root).dispatchEvent(ev("pointerup", [50, 40]));
		expect(ed.drag).toBeNull();
		await tick();
		await tick();
		expect(boxOf(root, "s1").style.width).toBe("240px");
		expect(ed.debugState().selection).toEqual(["s1"]);
	});

	it("K08 pressing a handle and releasing without moving changes nothing and does not select anything else", async () => {
		const { ed, root } = await open();
		ed.setSelection(["s1"]);
		const before = boxOf(root, "s1");
		const h = handleOf(root, "se");
		h.dispatchEvent(ev("pointerdown", [10, 10]));
		slideOf(root).dispatchEvent(ev("pointerup", [10, 10]));
		await tick();
		expect(el(ed, "s1")).toMatchObject({ x: 560, y: 90, w: 200, h: 120 });
		expect(boxOf(root, "s1")).toBe(before);
		expect(ed.debugState().selection).toEqual(["s1"]);
	});

	it("K08 an element shows eight handles, an image four, a line none of the box handles", async () => {
		const { ed, root } = await open();
		const count = () => root.querySelectorAll('[data-role="selection-box"] [data-role="handle"][data-dir]').length;
		ed.setSelection(["s1"]);
		expect(count()).toBe(8);
		ed.setSelection(["im"]);
		expect(count()).toBe(4);
		ed.setSelection(["ln"]);
		expect(count()).toBe(0);
	});

	it("K08 an end handle of a line does nothing yet and does not select or move", async () => {
		const { ed, root } = await open();
		ed.setSelection(["ln"]);
		const end = root.querySelector<HTMLElement>('[data-role="selection-box"] [data-end="2"]') as HTMLElement;
		end.dispatchEvent(ev("pointerdown", [10, 10]));
		end.dispatchEvent(ev("pointermove", [50, 50]));
		expect(ed.drag).toBeNull();
		expect(el(ed, "ln")).toMatchObject({ x: 100, y: 600, w: 200, h: 40 });
	});

	it("K08 the font size of a text box stays, and follows the box when font sync is on", async () => {
		const plain = await open();
		plain.ed.setSelection(["t1"]);
		dragHandle(plain.root, "e", [50, 0]);
		expect(JSON.stringify(el(plain.ed, "t1").paras)).toContain('"sizePt":20');
		plain.ed.destroy();
		const synced = await open(1, { fontSync: true });
		synced.ed.setSelection(["t1"]);
		dragHandle(synced.root, "e", [50, 0]);
		expect(JSON.stringify(el(synced.ed, "t1").paras)).toContain('"sizePt":21.6');
	});

	it("K08 an image keeps its aspect ratio and Alt frees it", async () => {
		const locked = await open();
		locked.ed.setSelection(["im"]);
		dragHandle(locked.root, "se", [10, 40]);
		expect(el(locked.ed, "im")).toMatchObject({ w: 280, h: 140 });
		locked.ed.destroy();
		const free = await open();
		free.ed.setSelection(["im"]);
		dragHandle(free.root, "se", [10, 40], { altKey: true });
		expect(el(free.ed, "im")).toMatchObject({ w: 210, h: 140 });
	});

	it("K08 the drag distance is divided by the zoom, and so is the snap range", async () => {
		const { ed, root } = await open(0.5);
		ed.setSelection(["s1"]);
		const h = handleOf(root, "e");
		h.dispatchEvent(ev("pointerdown", [0, 0]));
		slideOf(root).dispatchEvent(ev("pointermove", [20, 0]));
		expect(el(ed, "s1").w).toBe(240);
		// 12 slide pixels of range at 50 percent: right edge 1269 is caught, 1268 is not
		slideOf(root).dispatchEvent(ev("pointermove", [(1269 - 760) / 2, 0]));
		expect(el(ed, "s1").w).toBe(720);
		slideOf(root).dispatchEvent(ev("pointermove", [(1268 - 760) / 2, 0]));
		expect(el(ed, "s1").w).toBe(708);
	});

	it("K08 a rotated shape resized from a corner turns the drag into its own frame", async () => {
		const { ed, root } = await open();
		ed.setSelection(["s2"]);
		dragHandle(root, "se", [40, 40]);
		expect(el(ed, "s2")).toMatchObject({ w: 275, h: 125 });
	});

	it("K08 a table scales its columns with its width", async () => {
		const { ed, root } = await open();
		ed.setSelection(["tb"]);
		dragHandle(root, "e", [100, 0]);
		expect(el(ed, "tb").colW).toEqual([150, 150]);
	});

	it("K08 moves of another pointer are ignored and a cancelled resize keeps its last size", async () => {
		const { ed, root } = await open();
		ed.setSelection(["s1"]);
		const h = handleOf(root, "se");
		h.dispatchEvent(ev("pointerdown", [10, 10], 1));
		slideOf(root).dispatchEvent(ev("pointermove", [60, 60], 2));
		expect(el(ed, "s1").w).toBe(200);
		slideOf(root).dispatchEvent(ev("pointermove", [50, 40], 1));
		slideOf(root).dispatchEvent(new PointerEvent("pointercancel", { bubbles: true, clientX: 50, clientY: 40, pointerId: 1 }));
		expect(ed.drag).toBeNull();
		expect(el(ed, "s1")).toMatchObject({ w: 240, h: 150 });
	});

	it("K08 a resize in the master edits the master's element", async () => {
		const root = document.createElement("div");
		document.body.appendChild(root);
		const withMaster = { ...deck, master: { on: true, flatten: false, elements: [{ id: "m1", type: "shape", shape: "rect", x: 10, y: 10, w: 100, h: 50 }] } };
		const ed = await mount(root, { deck: withMaster, lang: "zh", idPrefix: "t", zoom: 1 });
		opened.push(ed);
		ed.masterEdit = true;
		ed.setSelection(["m1"]);
		dragHandle(root, "se", [20, 10]);
		expect(el(ed, "m1")).toMatchObject({ w: 120, h: 60 });
	});
});

describe("scaling a group with its corner handle", () => {
	it("K08 a group corner scales positions, sizes, fonts and line widths together", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t1", "s1"]);
		const h = root.querySelector<HTMLElement>('[data-role="selection-box"] [data-role="handle"][data-group="1"][data-dir="se"]') as HTMLElement;
		h.dispatchEvent(ev("pointerdown", [10, 10]));
		// group box 100,80 to 760,210 (660 by 130): the corner moves 66 to the right, scale 1.1
		slideOf(root).dispatchEvent(ev("pointermove", [76, 12]));
		expect(el(ed, "t1")).toMatchObject({ x: 100, y: 80, w: 330, h: 66 });
		expect(el(ed, "s1")).toMatchObject({ x: 606, y: 91, w: 220, h: 132, linePt: 2.2 });
		expect(JSON.stringify(el(ed, "t1").paras)).toContain('"sizePt":22');
	});

	it("K08 the top-left corner scales about the opposite corner", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t1", "s1"]);
		const h = root.querySelector<HTMLElement>('[data-role="selection-box"] [data-group="1"][data-dir="nw"]') as HTMLElement;
		h.dispatchEvent(ev("pointerdown", [10, 10]));
		slideOf(root).dispatchEvent(ev("pointermove", [76, 12]));
		// anchor 760,210; the corner moved 66 right: scale (660 - 66) / 660 = 0.9
		expect(el(ed, "s1")).toMatchObject({ x: 580, y: 102, w: 180, h: 108 });
	});

	it("K08 a group is drawn again while it is dragged and once more on release", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t1", "s1"]);
		const before = boxOf(root, "t1");
		const h = root.querySelector<HTMLElement>('[data-role="selection-box"] [data-group="1"][data-dir="se"]') as HTMLElement;
		h.dispatchEvent(ev("pointerdown", [10, 10]));
		slideOf(root).dispatchEvent(ev("pointermove", [76, 12]));
		await tick();
		await tick();
		expect(boxOf(root, "t1")).not.toBe(before);
		slideOf(root).dispatchEvent(ev("pointerup", [76, 12]));
		await tick();
		await tick();
		expect(ed.debugState().selection).toEqual(["t1", "s1"]);
		expect(boxOf(root, "t1").style.width).toBe("330px");
	});

	it("K08 draws never overlap: a release during a live draw ends with the final state drawn", async () => {
		const { ed, root } = await open();
		ed.setSelection(["s1"]);
		const h = handleOf(root, "e");
		h.dispatchEvent(ev("pointerdown", [10, 10]));
		for (let i = 1; i <= 5; i++) slideOf(root).dispatchEvent(ev("pointermove", [10 + i * 10, 10]));
		slideOf(root).dispatchEvent(ev("pointerup", [60, 10]));
		await ed.render();
		expect(root.querySelectorAll('.el[data-id="s1"]').length).toBe(1);
		expect(boxOf(root, "s1").style.width).toBe("250px");
	});
});
