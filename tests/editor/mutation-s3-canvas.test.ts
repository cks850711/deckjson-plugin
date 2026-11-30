// @vitest-environment happy-dom
/* Tests added after the stage 3 mutation run: the pointer handling on the slide (K06, K07, K08,
 * K13): where a press lands at another zoom, what counts as a double press, which press may
 * start a resize, what a second finger or a cancelled gesture does. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";
import { slidePoint } from "../../src/editor/canvas";

const deck = {
	format: "deckjson",
	version: 1,
	lang: "zh-TW",
	pages: [
		{
			id: "p1",
			elements: [
				{ id: "t1", type: "text", x: 100, y: 80, w: 300, h: 60, paras: [{ align: "left", runs: [{ text: "Hello", sizePt: 18 }] }] },
				{ id: "t2", type: "text", x: 100, y: 200, w: 300, h: 60, paras: [{ align: "left", runs: [{ text: "Other", sizePt: 18 }] }] },
				{ id: "s1", type: "shape", shape: "rect", x: 560, y: 90, w: 200, h: 120 },
				{ id: "l1", type: "shape", shape: "line", x: 560, y: 300, w: 240, h: 0, lineColor: "333333", linePt: 2 },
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
const slideOf = (root: Element) => root.querySelector('[data-role="slide"]') as HTMLElement;
const el = (ed: EditorInstance, id: string) => ed.elements().find((e) => e.id === id) as unknown as Record<string, unknown>;
const tick = () => new Promise((r) => setTimeout(r, 0));
const ev = (type: string, [x, y]: [number, number], pointerId = 1, init: PointerEventInit = {}) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId, ...init });
/** A pointer press whose timestamp is `t` (events take the time they are made; this sets it). */
function pressAt(target: Element, [x, y]: [number, number], t: number): PointerEvent {
	const e = ev("pointerdown", [x, y]);
	Object.defineProperty(e, "timeStamp", { value: t });
	target.dispatchEvent(e);
	target.dispatchEvent(ev("pointerup", [x, y]));
	return e;
}

describe("where a press lands", () => {
	it("K06 slide pixels come from the slide's own corner and the zoom", async () => {
		const { ed } = await open(0.5);
		ed.layout.slide.getBoundingClientRect = () => ({ left: 50, top: 20, right: 690, bottom: 380, width: 640, height: 360, x: 50, y: 20 }) as DOMRect;
		expect(slidePoint(ed, { clientX: 150, clientY: 60 })).toEqual({ x: 200, y: 80 });
	});

	it("K06 a marquee starts where the press was, at the zoom the view has", async () => {
		const { ed, root } = await open(0.5);
		const slide = slideOf(root);
		slide.getBoundingClientRect = () => ({ left: 50, top: 20, right: 690, bottom: 380, width: 640, height: 360, x: 50, y: 20 }) as DOMRect;
		// from slide (40,40) to (300,200): touches t1 only (t2 starts at y 200, s1 at x 560)
		slide.dispatchEvent(ev("pointerdown", [50 + 20, 20 + 20]));
		slide.dispatchEvent(ev("pointermove", [50 + 150, 20 + 100]));
		slide.dispatchEvent(ev("pointerup", [50 + 150, 20 + 100]));
		expect(ed.debugState().selection).toEqual(["t1"]);
	});
});

describe("starting a resize", () => {
	const sel = (ed: EditorInstance) => ed.debugState().selection;

	it("K08 pressing a handle is cancelled so the browser does not take focus or start selecting", async () => {
		const { ed, root } = await open();
		ed.setSelection(["s1"]);
		const h = root.querySelector('[data-role="handle"][data-dir="se"]') as HTMLElement;
		const e = ev("pointerdown", [10, 10]);
		h.dispatchEvent(e);
		expect(e.defaultPrevented).toBe(true);
		expect(ed.drag?.type).toBe("resize");
	});

	it("K08 pressing a handle lets go of whatever held the focus, and takes the pointer", async () => {
		const { ed, root } = await open();
		ed.setSelection(["s1"]);
		const field = document.createElement("input");
		document.body.appendChild(field);
		field.focus();
		expect(document.activeElement).toBe(field);
		const capture = vi.fn();
		slideOf(root).setPointerCapture = capture;
		(root.querySelector('[data-role="handle"][data-dir="se"]') as HTMLElement).dispatchEvent(ev("pointerdown", [10, 10], 7));
		expect(document.activeElement).not.toBe(field);
		expect(capture).toHaveBeenCalledWith(7);
	});

	it("K08 a handle that does not belong to the group box never resizes several elements, and a group handle with one element resizes that one", async () => {
		const { ed, root } = await open();
		const fake = (group: boolean) => {
			const n = document.createElement("div");
			n.dataset.role = "handle";
			n.dataset.dir = "se";
			if (group) n.dataset.group = "1";
			slideOf(root).appendChild(n);
			return n;
		};
		ed.setSelection(["t1", "s1"]);
		const capture = vi.fn();
		slideOf(root).setPointerCapture = capture;
		fake(false).dispatchEvent(ev("pointerdown", [10, 10]));
		expect(ed.drag).toBeNull();
		expect(capture).not.toHaveBeenCalled();
		ed.setSelection(["s1"]);
		fake(true).dispatchEvent(ev("pointerdown", [10, 10]));
		expect(ed.drag?.type).toBe("resize");
		expect(sel(ed)).toEqual(["s1"]);
	});

	it("K08 the ratio lock setting keeps a shape's proportions while a handle is dragged", async () => {
		const { ed, root } = await open(1, { ratioLock: true });
		ed.setSelection(["s1"]);
		(root.querySelector('[data-role="handle"][data-dir="se"]') as HTMLElement).dispatchEvent(ev("pointerdown", [10, 10]));
		slideOf(root).dispatchEvent(ev("pointermove", [10 + 40, 10 + 10]));
		expect(el(ed, "s1")).toMatchObject({ w: 240, h: 144 });
	});

	it("K08 only a setting that is exactly true turns the ratio lock or the font sync on", async () => {
		const { ed, root } = await open(1, { ratioLock: "yes", fontSync: 1 });
		ed.setSelection(["t1"]);
		(root.querySelector('[data-role="handle"][data-dir="se"]') as HTMLElement).dispatchEvent(ev("pointerdown", [10, 10]));
		slideOf(root).dispatchEvent(ev("pointermove", [10 + 40, 10 + 10]));
		expect(el(ed, "t1")).toMatchObject({ w: 340, h: 70 });
		expect(JSON.stringify(el(ed, "t1").paras)).toContain('"sizePt":18');
	});

	it("K08 a second pointer neither ends nor joins a resize", async () => {
		const { ed, root } = await open();
		ed.setSelection(["s1"]);
		(root.querySelector('[data-role="handle"][data-dir="se"]') as HTMLElement).dispatchEvent(ev("pointerdown", [10, 10], 1));
		slideOf(root).dispatchEvent(ev("pointerup", [10, 10], 2));
		expect(ed.drag).not.toBeNull();
		slideOf(root).dispatchEvent(ev("pointermove", [50, 40], 1));
		expect(el(ed, "s1")).toMatchObject({ w: 240, h: 150 });
		slideOf(root).dispatchEvent(ev("pointerup", [50, 40], 1));
		expect(ed.drag).toBeNull();
	});
});

describe("double press", () => {
	const edited = (ed: EditorInstance) => ed.debugState().editing;

	it("K13 two quick presses on the same spot edit; the second is cancelled and starts no drag or marquee", async () => {
		const { ed, root } = await open();
		const t = boxOf(root, "t1").querySelector(".txt") as HTMLElement;
		pressAt(t, [150, 100], 1000);
		const second = ev("pointerdown", [150, 100]);
		Object.defineProperty(second, "timeStamp", { value: 1100 });
		t.dispatchEvent(second);
		expect(second.defaultPrevented).toBe(true);
		expect(edited(ed)).toBe("t1");
		// no move or marquee is under way while the pointer is still down
		expect(ed.drag).toBeNull();
		expect(ed.debugState().selection).toEqual(["t1"]);
	});

	it("K13 the second press must come within 450 ms", async () => {
		const { ed, root } = await open();
		const t = boxOf(root, "t1").querySelector(".txt") as HTMLElement;
		pressAt(t, [150, 100], 1000);
		pressAt(t, [150, 100], 1450);
		expect(edited(ed)).toBeNull();
		pressAt(t, [150, 100], 5000);
		pressAt(t, [150, 100], 5449);
		expect(edited(ed)).toBe("t1");
	});

	it("K13 the second press must land within 8 pixels", async () => {
		const { ed, root } = await open();
		const t = boxOf(root, "t1").querySelector(".txt") as HTMLElement;
		pressAt(t, [150, 100], 1000);
		pressAt(t, [158, 100], 1100);
		expect(edited(ed)).toBeNull();
		pressAt(t, [150, 100], 5000);
		pressAt(t, [157, 100], 5100);
		expect(edited(ed)).toBe("t1");
	});

	it("K13 two quick presses on two different elements do not edit either", async () => {
		const { ed, root } = await open();
		pressAt(boxOf(root, "t1"), [150, 100], 1000);
		pressAt(boxOf(root, "t2"), [150, 100], 1100);
		expect(edited(ed)).toBeNull();
	});

	it("K13 a double press on a line selects it but gives it no text", async () => {
		const { ed, root } = await open();
		const line = boxOf(root, "l1");
		pressAt(line, [600, 300], 1000);
		pressAt(line, [600, 300], 1100);
		expect(ed.debugState().selection).toEqual(["l1"]);
		expect("paras" in el(ed, "l1")).toBe(false);
		expect("valign" in el(ed, "l1")).toBe(false);
	});

	it("K13 pressing inside the text being edited is left to the browser (it places the caret)", async () => {
		const { ed, root } = await open();
		const t = boxOf(root, "t1").querySelector(".txt") as HTMLElement;
		pressAt(t, [150, 100], 1000);
		pressAt(t, [150, 100], 1100);
		await tick();
		const e = ev("pointerdown", [170, 100]);
		(boxOf(root, "t1").querySelector(".txt") as HTMLElement).dispatchEvent(e);
		expect(e.defaultPrevented).toBe(false);
		expect(edited(ed)).toBe("t1");
		expect(ed.drag).toBeNull();
	});
});

describe("other presses and releases", () => {
	it("K06 pressing the slide closes the shape gallery", async () => {
		const { ed, root } = await open();
		(root.querySelector('[data-role="add-shape"]') as HTMLElement).click();
		expect(ed.gallery).not.toBeNull();
		slideOf(root).dispatchEvent(ev("pointerdown", [1200, 650]));
		expect(ed.gallery).toBeNull();
		expect(root.querySelector('[data-role="shape-gallery"]')).toBeNull();
	});

	it("K06 pressing on something that is not an element (a text node) clears the selection", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t1"]);
		const text = document.createTextNode("x");
		slideOf(root).appendChild(text);
		text.dispatchEvent(ev("pointerdown", [1200, 650]));
		expect(ed.debugState().selection).toEqual([]);
	});

	it("K06 a box that is drawn but not in the page area is not an element to hit", async () => {
		const { ed, root } = await open();
		const stray = document.createElement("div");
		stray.className = "el";
		stray.dataset.id = "t1";
		slideOf(root).appendChild(stray);
		stray.dispatchEvent(ev("pointerdown", [10, 10]));
		expect(ed.debugState().selection).toEqual([]);
	});

	it("K06 a press takes the pointer so moves outside the slide still arrive", async () => {
		const { root } = await open();
		const capture = vi.fn();
		slideOf(root).setPointerCapture = capture;
		boxOf(root, "t1").dispatchEvent(ev("pointerdown", [150, 100], 3));
		expect(capture).toHaveBeenCalledWith(3);
		slideOf(root).dispatchEvent(ev("pointerdown", [1200, 650], 4));
		expect(capture).toHaveBeenCalledWith(4);
	});

	it("K07 a press that does not move leaves no undo step and no redraw", async () => {
		const { ed, root } = await open();
		const render = vi.spyOn(ed, "render");
		boxOf(root, "t1").dispatchEvent(ev("pointerdown", [150, 100]));
		boxOf(root, "t1").dispatchEvent(ev("pointerup", [150, 100]));
		expect(render).not.toHaveBeenCalled();
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K07 another pointer lifting does not end a move", async () => {
		const { ed, root } = await open();
		boxOf(root, "t1").dispatchEvent(ev("pointerdown", [150, 100], 1));
		slideOf(root).dispatchEvent(ev("pointerup", [150, 100], 2));
		expect(ed.drag).not.toBeNull();
		slideOf(root).dispatchEvent(ev("pointermove", [160, 100], 1));
		expect(el(ed, "t1").x).toBe(110);
	});

	it("K06 a marquee that was cancelled selects nothing; one too small to count keeps the selection", async () => {
		const { ed, root } = await open();
		ed.setSelection(["s1"]);
		const slide = slideOf(root);
		slide.dispatchEvent(ev("pointerdown", [50, 50], 1, { shiftKey: true }));
		slide.dispatchEvent(ev("pointermove", [450, 160]));
		slide.dispatchEvent(new PointerEvent("pointercancel", { bubbles: true, clientX: 450, clientY: 160, pointerId: 1 }));
		expect(ed.drag).toBeNull();
		expect(ed.debugState().selection).toEqual(["s1"]);
		expect(root.querySelector(".dje-marquee")).toBeNull();
		slide.dispatchEvent(ev("pointerdown", [900, 600], 1, { shiftKey: true }));
		slide.dispatchEvent(ev("pointermove", [901, 601]));
		slide.dispatchEvent(ev("pointerup", [901, 601]));
		expect(ed.debugState().selection).toEqual(["s1"]);
	});
});
