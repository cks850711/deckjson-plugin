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
				{ id: "ln", type: "shape", shape: "line", x: 80, y: 60, w: 200, h: 100 },
				{ id: "eb", type: "shape", shape: "elbow", x: 600, y: 220, w: 200, h: 100 },
				{ id: "rr", type: "shape", shape: "roundRect", x: 80, y: 380, w: 200, h: 120, adjs: [30000], rot: 90 },
				{ id: "rc", type: "shape", shape: "rect", x: 400, y: 380, w: 100, h: 100 },
			],
		},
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

const el = (ed: EditorInstance, id: string) => ed.elements().find((e) => e.id === id) as unknown as Record<string, unknown>;
const ev = (type: string, [x, y]: [number, number], init: PointerEventInit = {}) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, ...init });
const slideOf = (root: Element) => root.querySelector('[data-role="slide"]') as HTMLElement;
const endHandle = (root: Element, n: string) => root.querySelector<HTMLElement>(`[data-role="selection-box"] [data-role="handle"][data-end="${n}"]`) as HTMLElement;
const dots = (root: Element) => Array.from(root.querySelectorAll<HTMLElement>('[data-role="selection-box"] [data-role="adj-handle"]'));

/* The test slide sits at the origin of the page in happy-dom, so client coordinates equal slide ones. */
function drag(root: Element, handle: HTMLElement, from: [number, number], to: [number, number]): void {
	handle.dispatchEvent(ev("pointerdown", from));
	slideOf(root).dispatchEvent(ev("pointermove", to));
	slideOf(root).dispatchEvent(ev("pointerup", to));
}

describe("K09 handles", () => {
	it("K09 a selected line shows its two end handles and no yellow dot; an elbow line shows one dot", async () => {
		const { ed, root } = await open();
		ed.setSelection(["ln"]);
		expect(dots(root)).toHaveLength(0);
		expect(root.querySelectorAll('[data-role="handle"][data-end]')).toHaveLength(2);
		ed.setSelection(["eb"]);
		expect(dots(root).map((d) => d.dataset.index)).toEqual(["0"]);
	});

	it("K09 only shapes that have yellow dots show them", async () => {
		const { ed, root } = await open();
		ed.setSelection(["rc"]);
		expect(dots(root)).toHaveLength(0);
		ed.setSelection(["rr"]);
		expect(dots(root)).toHaveLength(1);
	});

	it("K09 dragging a line end moves only that end", async () => {
		const { ed, root } = await open();
		ed.setSelection(["ln"]);
		drag(root, endHandle(root, "2"), [280, 160], [330, 190]);
		expect(el(ed, "ln")).toMatchObject({ x: 80, y: 60, w: 250, h: 130, flipH: false, flipV: false });
	});

	it("K09 a whole line-end drag is one undo step", async () => {
		const { ed, root } = await open();
		ed.setSelection(["ln"]);
		const slide = slideOf(root);
		endHandle(root, "1").dispatchEvent(ev("pointerdown", [80, 60]));
		for (const x of [90, 100, 110]) slide.dispatchEvent(ev("pointermove", [x, 70]));
		slide.dispatchEvent(ev("pointerup", [110, 70]));
		expect(el(ed, "ln")).toMatchObject({ x: 110, y: 70, w: 170, h: 90 });
		ed.undo();
		expect(el(ed, "ln")).toMatchObject({ x: 80, y: 60, w: 200, h: 100 });
	});

	it("K09 pressing a line end without moving changes nothing and makes no undo step", async () => {
		const { ed, root } = await open();
		ed.setSelection(["ln"]);
		endHandle(root, "2").dispatchEvent(ev("pointerdown", [280, 160]));
		slideOf(root).dispatchEvent(ev("pointerup", [280, 160]));
		expect(ed.history.canUndo()).toBe(false);
		expect(el(ed, "ln")).toMatchObject({ x: 80, y: 60, w: 200, h: 100 });
	});

	it("K09 dragging a yellow dot writes the shape's adjust value, in one undo step, also when turned", async () => {
		const { ed, root } = await open();
		ed.setSelection(["rr"]);
		const slide = slideOf(root);
		dots(root)[0]?.dispatchEvent(ev("pointerdown", [10, 10]));
		/* A shape turned 90 degrees about its centre (180,440): its own top edge is the slide's right
		   edge, so the dot at 30 percent of the short side moves to the right edge at y = 440 - 100 + 36. */
		for (const p of [[300, 400], [300, 420], [300, 440]] as [number, number][]) slide.dispatchEvent(ev("pointermove", p));
		slide.dispatchEvent(ev("pointerup", [300, 440]));
		const adj = (el(ed, "rr").adjs as number[])[0] as number;
		expect(adj).toBeGreaterThan(30000);
		ed.undo();
		expect((el(ed, "rr").adjs as number[])[0]).toBe(30000);
	});
});
