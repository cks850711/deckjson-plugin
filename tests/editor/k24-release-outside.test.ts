// @vitest-environment happy-dom
/* K24: a page thumbnail is pressed and let go outside the list before the drag has begun. The press is over
 * then: a click on another thumbnail moves no page, and the list does not scroll by itself. */
import { afterEach, describe, expect, it } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";
import { installFakeCanvas } from "../core/render-dom";
installFakeCanvas();
const opened: EditorInstance[] = [];
afterEach(() => {
	for (const ed of opened.splice(0)) ed.destroy();
	document.body.replaceChildren();
});
const ev = (type: string, x: number, y: number, buttons: number, more: PointerEventInit = {}) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, pointerType: "mouse", button: type === "pointermove" ? -1 : 0, buttons, ...more });
const box = (top: number, height: number) => ({ top, bottom: top + height, left: 0, right: 140, width: 140, height, x: 0, y: top }) as DOMRect;
async function mounted() {
	const root = document.body.appendChild(document.createElement("div"));
	const ed = await mount(root, { deck: { format: "deckjson", version: 1, pages: Array.from({ length: 30 }, (_, i) => ({ id: `p${String(i + 1)}`, elements: [] })) }, lang: "zh", zoom: 1 });
	opened.push(ed);
	const list = root.querySelector('[data-role="page-panel"]') as HTMLElement;
	const slide = root.querySelector('[data-role="slide"]') as HTMLElement;
	const rows = () => Array.from(list.querySelectorAll<HTMLElement>('[data-role="page-item"]'));
	let at = 0;
	Object.defineProperty(list, "clientHeight", { value: 400 });
	Object.defineProperty(list, "scrollHeight", { value: 3000 });
	Object.defineProperty(list, "scrollTop", { get: () => at, set: (v: number) => void (at = Math.max(0, Math.min(2600, v))) });
	list.getBoundingClientRect = () => box(0, 400);
	for (const n of rows()) n.getBoundingClientRect = () => box(rows().indexOf(n) * 100 - at, 80);
	const order = () => ed.deck.pages.map((p) => p.id).slice(0, 5);
	return { ed, list, slide, rows, order };
}
/** Presses p2 and slides out sideways. */
async function pressed() {
	const o = await mounted();
	o.rows()[1]?.dispatchEvent(ev("pointerdown", 70, 140, 1));
	o.list.dispatchEvent(ev("pointermove", 120, 141, 1));
	return o;
}
/** The same, let go over the slide. */
async function open() {
	const o = await pressed();
	o.slide.dispatchEvent(ev("pointerup", 600, 141, 0));
	return o;
}
const SAME = ["p1", "p2", "p3", "p4", "p5"];

describe("K24 a press that ends outside the list", () => {
	it("K24 a click on another page after that moves no page", async () => {
		const { ed, list, rows } = await open();
		list.dispatchEvent(ev("pointermove", 70, 330, 0));
		rows()[3]?.dispatchEvent(ev("pointerdown", 70, 340, 1));
		rows()[3]?.dispatchEvent(ev("pointerup", 70, 340, 0));
		const order = ed.deck.pages.map((p) => p.id).slice(0, 5);
		expect(order).toEqual(["p1", "p2", "p3", "p4", "p5"]);
	});

	it("K24 the list does not scroll by itself with no button pressed", async () => {
		const { list } = await open();
		list.dispatchEvent(ev("pointermove", 70, 395, 0));
		await new Promise((r) => setTimeout(r, 200));
		const at = list.scrollTop;
		expect(at).toBe(0);
	});

	it.each(["pointerup", "pointercancel"])("K24 %s over the slide ends the press at once", async (type) => {
		const { ed, slide } = await pressed();
		expect(ed.pagesState.drag).not.toBeNull();
		slide.dispatchEvent(ev(type, 600, 141, 0));
		expect(ed.pagesState.drag).toBeNull();
	});

	it.each(["mouse", "pen"])("K24 let go outside the editor, where nothing tells it: the next move of the %s ends the press", async (pointerType) => {
		const { ed, list, order } = await pressed();
		list.dispatchEvent(ev("pointermove", 70, 330, 0, { pointerType }));
		expect(ed.pagesState.drag).toBeNull();
		expect(list.querySelector('[data-role="page-drop-line"]')).toBeNull();
		list.dispatchEvent(ev("pointerup", 70, 330, 0, { pointerType }));
		expect(order()).toEqual(SAME);
	});

	it("K24 the button comes up while another is held: the page does not follow any more", async () => {
		const { ed, list, order } = await pressed();
		list.dispatchEvent(ev("pointermove", 70, 330, 3));
		expect(ed.pagesState.drag?.started).toBe(true);
		list.dispatchEvent(ev("pointermove", 70, 335, 2));
		expect(ed.pagesState.drag).toBeNull();
		list.dispatchEvent(ev("pointerup", 70, 335, 0));
		expect(order()).toEqual(SAME);
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K24 without capture, a drag let go over the slide moves nothing", async () => {
		const { ed, list, slide, rows, order } = await mounted();
		list.setPointerCapture = () => {
			throw new Error("refused");
		};
		rows()[1]?.dispatchEvent(ev("pointerdown", 70, 140, 1));
		list.dispatchEvent(ev("pointermove", 70, 330, 1));
		expect(list.querySelector('[data-role="page-drop-line"]')).not.toBeNull();
		slide.dispatchEvent(ev("pointerup", 600, 330, 0));
		expect(list.querySelector('[data-role="page-drop-line"]')).toBeNull();
		expect(list.querySelector(".dje-dragging")).toBeNull();
		expect(order()).toEqual(SAME);
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K24 a press on another page before any move is a press of that page", async () => {
		const { ed, rows } = await pressed();
		rows()[3]?.dispatchEvent(ev("pointerdown", 70, 340, 1));
		expect(ed.pagesState.drag?.id).toBe("p4");
	});

	it("K24 a finger that comes after a lost one can drag; a second finger does not take over", async () => {
		const { ed, rows } = await mounted();
		const touch = (pointerId: number, isPrimary: boolean) => ({ pointerType: "touch", pointerId, isPrimary });
		rows()[1]?.dispatchEvent(ev("pointerdown", 70, 140, 1, touch(5, true)));
		rows()[2]?.dispatchEvent(ev("pointerdown", 70, 240, 1, touch(6, false)));
		expect(ed.pagesState.drag?.id).toBe("p2");
		rows()[3]?.dispatchEvent(ev("pointerdown", 70, 340, 1, touch(7, true)));
		expect(ed.pagesState.drag?.id).toBe("p4");
	});

	it("K24 sliding out and back with the button held still drags the page", async () => {
		const { list, slide, order } = await pressed();
		slide.dispatchEvent(ev("pointermove", 600, 142, 1));
		list.dispatchEvent(ev("pointermove", 70, 250, 1));
		list.dispatchEvent(ev("pointermove", 70, 330, 1));
		list.dispatchEvent(ev("pointerup", 70, 330, 0));
		expect(order()).toEqual(["p1", "p3", "p2", "p4", "p5"]);
	});
});
