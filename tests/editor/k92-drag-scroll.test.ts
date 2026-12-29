// @vitest-environment happy-dom
/* K92: the page list scrolls by itself while a page is dragged to its top or bottom edge. */
import { Window } from "happy-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { edgeScroll } from "../../src/core/model/pages";
import { followWindow, mount, type EditorInstance } from "../../src/editor/index";
import { installFakeCanvas } from "../core/render-dom";

installFakeCanvas();

const PAGES = 30;
/** Every row has a slot of 100 px, 80 of them the row; the list shows 400 px of them, from 100 to 500 in the window.
 *  8 px are free above the first row. */
const SLOT = 100;
const PAD = 8;
const ROW = 80;
const TOP = 100;
const HEIGHT = 400;

const opened: EditorInstance[] = [];
afterEach(() => {
	for (const ed of opened.splice(0)) ed.destroy();
	document.body.replaceChildren();
	vi.restoreAllMocks();
});

const role = (root: Element, r: string) => root.querySelector<HTMLElement>(`[data-role="${r}"]`) as HTMLElement;
const items = (root: Element) => Array.from(root.querySelectorAll<HTMLElement>('[data-role="page-item"]'));
const order = (ed: EditorInstance) => ed.deck.pages.map((p) => p.id);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const box = (top: number, height: number) => ({ top, bottom: top + height, left: 0, right: 140, width: 140, height, x: 0, y: top }) as DOMRect;
const ev = (type: string, y: number, x = 20) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, button: 0 });

interface Opened { ed: EditorInstance; root: HTMLElement; list: HTMLElement; max: number }

async function open(count = PAGES): Promise<Opened> {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const pages = Array.from({ length: count }, (_, i) => ({ id: `p${String(i + 1)}`, elements: [] }));
	const ed = await mount(root, { deck: { format: "deckjson", version: 1, pages }, lang: "zh", zoom: 1 });
	opened.push(ed);
	const list = role(root, "page-panel");
	const max = Math.max(0, count * SLOT - HEIGHT);
	let at = 0;
	Object.defineProperty(list, "clientHeight", { value: HEIGHT });
	Object.defineProperty(list, "scrollHeight", { value: Math.max(HEIGHT, count * SLOT) });
	Object.defineProperty(list, "scrollTop", { get: () => at, set: (v: number) => void (at = Math.min(max, Math.max(0, v))) });
	list.getBoundingClientRect = () => box(TOP, HEIGHT);
	items(root).forEach((n) => {
		n.getBoundingClientRect = () => box(TOP + PAD + items(root).indexOf(n) * SLOT - at, ROW);
	});
	return { ed, root, list, max };
}

/** Presses the row `n` (from 0) in its middle and moves to `y`. */
function drag({ root, list }: Opened, n: number, y: number): void {
	const row = items(root)[n] as HTMLElement;
	const from = row.getBoundingClientRect().top + ROW / 2;
	row.dispatchEvent(ev("pointerdown", from));
	list.dispatchEvent(ev("pointermove", TOP + HEIGHT / 2));
	list.dispatchEvent(ev("pointermove", y));
}

const lineTop = (o: Opened) => Number.parseFloat(role(o.root, "page-drop-line").style.top);

describe("K92 how fast", () => {
	it("K92 nothing in the middle, faster the nearer to the edge, and as fast as it gets outside", () => {
		expect(edgeScroll(100, 500, 300)).toBe(0);
		expect(edgeScroll(100, 500, 141)).toBe(0);
		expect(edgeScroll(100, 500, 459)).toBe(0);
		const down = [465, 480, 499, 560].map((y) => edgeScroll(100, 500, y));
		expect(down[0]).toBeGreaterThan(0);
		expect(down[1]).toBeGreaterThan(down[0] as number);
		expect(down[2]).toBeGreaterThan(down[1] as number);
		expect(edgeScroll(100, 500, 501)).toBe(edgeScroll(100, 500, 900));
		for (const y of [465, 480, 499, 560]) expect(edgeScroll(100, 500, 600 - y)).toBe(-edgeScroll(100, 500, y));
	});

	it("K92 a very low list still has a middle where it stands still", () => {
		expect(edgeScroll(0, 60, 30)).toBe(0);
		expect(edgeScroll(0, 0, 0)).toBe(0);
	});
});

describe("K92 dragging a page to an edge of the list", () => {
	it("K92 the pointer rests at the bottom edge: the list goes on scrolling and the page can be put last", async () => {
		const o = await open();
		drag(o, 1, 495);
		await wait(60);
		const early = o.list.scrollTop;
		expect(early).toBeGreaterThan(0);
		await vi.waitFor(() => expect(o.list.scrollTop).toBe(o.max), { timeout: 8000, interval: 20 });
		o.list.dispatchEvent(ev("pointerup", 495));
		expect(order(o.ed).at(-1)).toBe("p2");
		expect(order(o.ed)[1]).toBe("p3");
		o.ed.undo();
		expect(order(o.ed)[1]).toBe("p2");
	}, 12000);

	it("K92 the pointer rests at the top edge: the last page can be put first", async () => {
		const o = await open();
		o.list.scrollTop = o.max;
		drag(o, PAGES - 1, 104);
		await vi.waitFor(() => expect(o.list.scrollTop).toBe(0), { timeout: 8000, interval: 20 });
		o.list.dispatchEvent(ev("pointerup", 104));
		expect(order(o.ed).slice(0, 2)).toEqual(["p30", "p1"]);
	}, 12000);

	it("K92 the drop line follows while it scrolls, stays in sight, and the page lands where it is", async () => {
		const o = await open();
		drag(o, 1, 520);
		for (let i = 0; i < 6; i++) {
			await wait(25);
			const seen = lineTop(o) - o.list.scrollTop;
			expect(seen).toBeGreaterThanOrEqual(0);
			expect(seen).toBeLessThanOrEqual(HEIGHT);
		}
		const line = lineTop(o);
		expect(o.list.scrollTop).toBeGreaterThan(100);
		/* the line is 4 px above the row the page goes before */
		const before = (line + 4 - PAD) / SLOT;
		o.list.dispatchEvent(ev("pointerup", 520));
		expect(order(o.ed).indexOf("p2")).toBe(before - 1);
	});

	it("K92 it stops when the pointer leaves the edge", async () => {
		const o = await open();
		drag(o, 1, 495);
		await wait(60);
		o.list.dispatchEvent(ev("pointermove", 300));
		const at = o.list.scrollTop;
		expect(at).toBeGreaterThan(0);
		await wait(80);
		expect(o.list.scrollTop).toBe(at);
	});

	it.each(["pointerup", "pointercancel", "lostpointercapture"])("K92 it stops at %s", async (type) => {
		const o = await open();
		drag(o, 1, 495);
		await wait(60);
		o.list.dispatchEvent(ev(type, 495));
		const at = o.list.scrollTop;
		expect(at).toBeGreaterThan(0);
		await wait(80);
		expect(o.list.scrollTop).toBe(at);
		expect(o.ed.pagesState.drag).toBeNull();
		expect(role(o.root, "page-drop-line")).toBeNull();
		if (type !== "pointerup") expect(order(o.ed)[1]).toBe("p2");
	});

	it("K92 it stops when the editor is taken away", async () => {
		const o = await open();
		drag(o, 1, 495);
		await wait(60);
		o.ed.destroy();
		const at = o.list.scrollTop;
		await wait(80);
		expect(o.list.scrollTop).toBe(at);
	});

	it.each([true, false])("K92 it stops when the tab goes to another window (told of it: %s)", async (told) => {
		const o = await open();
		drag(o, 1, 495);
		await wait(60);
		const other = new Window().document as unknown as Document;
		other.body.appendChild(other.adoptNode(o.root));
		if (told) followWindow(o.ed);
		const at = o.list.scrollTop;
		await wait(80);
		expect(o.list.scrollTop).toBe(at);
		expect(o.ed.pagesState.drag).toBeNull();
	});

	it("K92 many moves at the edge do not make it faster", async () => {
		const o = await open();
		drag(o, 1, 495);
		for (let i = 0; i < 50; i++) o.list.dispatchEvent(ev("pointermove", 495 + (i % 2)));
		expect(o.list.scrollTop).toBeLessThanOrEqual(edgeScroll(100, 500, 501));
	});

	it("K92 the wheel turned during a drag moves the drop line too", async () => {
		const o = await open();
		drag(o, 1, 300);
		const line = lineTop(o);
		o.list.scrollTop = 500;
		o.list.dispatchEvent(new Event("scroll"));
		expect(lineTop(o)).toBe(line + 500);
	});

	it("K92 a list that shows all its pages does nothing at the edge", async () => {
		const o = await open(4);
		const timer = vi.spyOn(o.ed.win, "setTimeout");
		drag(o, 0, 495);
		expect(timer).not.toHaveBeenCalled();
		expect(o.list.scrollTop).toBe(0);
		o.list.dispatchEvent(ev("pointerup", 495));
		expect(order(o.ed)).toEqual(["p2", "p3", "p4", "p1"]);
	});

	it("K92 a press at the edge that does not move scrolls nothing", async () => {
		const o = await open();
		(items(o.root)[3] as HTMLElement).dispatchEvent(ev("pointerdown", 475));
		o.list.dispatchEvent(ev("pointermove", 477));
		await wait(60);
		expect(o.list.scrollTop).toBe(0);
	});
});
