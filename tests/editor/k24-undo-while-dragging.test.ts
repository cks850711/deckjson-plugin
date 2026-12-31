// @vitest-environment happy-dom
/* K24, K27: undo or redo while a page or a layer is being dragged. The drag is over first and moves nothing; the
 * step is then taken as at any other time. */
import { afterEach, describe, expect, it } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";
import { installFakeCanvas } from "../core/render-dom";
installFakeCanvas();
const opened: EditorInstance[] = [];
afterEach(() => {
	for (const ed of opened.splice(0)) ed.destroy();
	document.body.replaceChildren();
});
const ev = (type: string, y: number) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: 20, clientY: y, pointerId: 1, pointerType: "mouse", button: type === "pointermove" ? -1 : 0, buttons: type === "pointerup" ? 0 : 1 });
const settle = () => new Promise((r) => setTimeout(r, 30));
const shape = (id: string, x: number) => ({ id, type: "shape", shape: "rect", x, y: 10, w: 50, h: 50 });

const LISTS = {
	page: { list: "page-panel", row: "page-item", marks: '[data-role="page-drop-line"], .dje-dragging', order: (ed: EditorInstance) => ed.deck.pages.map((p) => p.id) },
	layer: { list: "layers-list", row: "layer-row", marks: ".dje-layer-over-top, .dje-layer-over-bottom, .dje-layer-dragging", order: (ed: EditorInstance) => ed.elements().map((e) => e.id) },
};
type Kind = keyof typeof LISTS;

/** An editor whose element "a" was moved from x = 10 to x = 200, one undo step. */
async function open(kind: Kind) {
	const root = document.body.appendChild(document.createElement("div"));
	const pages = [{ id: "p1", elements: [shape("a", 10), shape("b", 80), shape("c", 150)] }, { id: "p2", elements: [] }, { id: "p3", elements: [] }];
	const ed = await mount(root, { deck: { format: "deckjson", version: 1, pages }, lang: "zh", zoom: 1 });
	opened.push(ed);
	if (kind === "layer") root.querySelector<HTMLElement>('[data-role="layers-toggle"]')?.click();
	ed.commitUndo();
	(ed.elements()[0] as { x: number }).x = 200;
	await ed.render();
	const list = root.querySelector<HTMLElement>(`[data-role="${LISTS[kind].list}"]`) as HTMLElement;
	const rows = () => Array.from(list.querySelectorAll<HTMLElement>(`[data-role="${LISTS[kind].row}"]`));
	const layout = () => rows().forEach((n, i) => (n.getBoundingClientRect = () => ({ top: i * 100, bottom: i * 100 + 80, left: 0, right: 140, width: 140, height: 80, x: 0, y: i * 100 }) as DOMRect));
	layout();
	return { ed, root, list, rows, x: () => (ed.elements()[0] as { x: number }).x, order: () => LISTS[kind].order(ed), marked: () => root.querySelector(LISTS[kind].marks) !== null };
}
type Open = Awaited<ReturnType<typeof open>>;
/** Drags the first row to the end of the list, without letting go. */
function drag({ list, rows }: Open): void {
	rows()[0]?.dispatchEvent(ev("pointerdown", 40));
	list.dispatchEvent(ev("pointermove", 150));
	list.dispatchEvent(ev("pointermove", 275));
}

describe.each(["page", "layer"] as const)("K24 undo and redo while a %s is dragged", (kind) => {
	it(`K24 undo: the ${kind} stays, the step goes back, and letting go moves nothing`, async () => {
		const o = await open(kind);
		const before = o.order();
		drag(o);
		expect(o.marked()).toBe(true);
		o.ed.undo();
		expect(o.marked()).toBe(false);
		expect(o.x()).toBe(10);
		await settle();
		o.list.dispatchEvent(ev("pointermove", 276));
		expect(o.marked()).toBe(false);
		o.list.dispatchEvent(ev("pointerup", 276));
		expect(o.order()).toEqual(before);
		expect(o.ed.history.canUndo()).toBe(false);
		expect(o.ed.history.canRedo()).toBe(true);
	});

	it(`K24 redo: the ${kind} stays and the step comes again`, async () => {
		const o = await open(kind);
		const before = o.order();
		o.ed.undo();
		await settle();
		drag(o);
		o.ed.redo();
		expect(o.marked()).toBe(false);
		await settle();
		o.list.dispatchEvent(ev("pointerup", 275));
		expect(o.x()).toBe(200);
		expect(o.order()).toEqual(before);
	});

	it(`K24 with nothing left to undo the ${kind} stays too`, async () => {
		const o = await open(kind);
		o.ed.undo();
		await settle();
		const before = o.order();
		drag(o);
		o.ed.undo();
		o.list.dispatchEvent(ev("pointerup", 275));
		await settle();
		expect(o.order()).toEqual(before);
		expect(o.marked()).toBe(false);
	});
});
