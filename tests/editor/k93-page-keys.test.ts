// @vitest-environment happy-dom
/* K93: after a press in the page list the up and down arrows change the page; after a press anywhere else they do
 * what they did before (K02). */
import { Window } from "happy-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { followWindow, mount, type EditorInstance } from "../../src/editor/index";
import { installFakeCanvas } from "../core/render-dom";

installFakeCanvas();

const shape = (id: string) => ({ id, type: "shape", shape: "rect", x: 100, y: 100, w: 50, h: 50 });
const deck = (count = 5) => ({
	format: "deckjson",
	version: 1,
	lang: "zh-TW",
	pages: Array.from({ length: count }, (_, i) => ({ id: `p${String(i + 1)}`, ...(count === 5 && i === 3 ? { section: "B" } : {}), elements: [shape(`s${String(i + 1)}`)] })),
});

const opened: EditorInstance[] = [];
afterEach(() => {
	for (const ed of opened.splice(0)) ed.destroy();
	document.body.replaceChildren();
	vi.restoreAllMocks();
});

async function open(count = 5): Promise<{ ed: EditorInstance; root: HTMLElement; list: HTMLElement }> {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const ed = await mount(root, { deck: deck(count), lang: "zh", zoom: 1 });
	opened.push(ed);
	return { ed, root, list: role(root, "page-panel") };
}

const role = (root: Element, r: string) => root.querySelector<HTMLElement>(`[data-role="${r}"]`) as HTMLElement;
const items = (root: Element) => Array.from(root.querySelectorAll<HTMLElement>('[data-role="page-item"]'));
const button = (root: Element, page: string, r: string) => role(root.querySelector(`[data-page-id="${page}"]`) as Element, r);
const marked = (root: Element) => items(root).filter((n) => n.dataset.active === "true").map((n) => n.dataset.pageId);
/** A press as the browser sends it, without what it does by itself (moving the focus). */
function press(n: Element): void {
	n.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, pointerId: 1 }));
	n.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true, button: 0, pointerId: 1 }));
	n.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
}
function key(ed: EditorInstance, k: string, more: KeyboardEventInit = {}): { used: boolean; stopped: boolean } {
	const e = new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...more });
	return { used: ed.handleKey(e), stopped: e.defaultPrevented };
}
const USED = { used: true, stopped: true };
const LEFT = { used: false, stopped: false };
const at = (ed: EditorInstance, id: string) => {
	const el = ed.deck.pages.flatMap((p) => p.elements).find((e) => e.id === id);
	return [Number(el?.x), Number(el?.y)];
};

describe("K93 the arrows after a press in the page list", () => {
	it("K93 down and up go to the next and the previous page, without an undo step", async () => {
		const { ed, root } = await open();
		press(items(root)[1] as HTMLElement);
		expect(key(ed, "ArrowDown")).toEqual(USED);
		expect(ed.pageId).toBe("p3");
		key(ed, "ArrowDown");
		expect(ed.pageId).toBe("p4");
		expect(key(ed, "ArrowUp")).toEqual(USED);
		expect(ed.pageId).toBe("p3");
		expect(ed.history.canUndo()).toBe(false);
		await ed.drawsDone();
		await vi.waitFor(() => expect(root.querySelector('[data-role="slide"] [data-id="s3"]')).not.toBeNull());
	});

	it("K93 the list marks the new page at once, before the slide is drawn", async () => {
		const { ed, root } = await open();
		press(items(root)[1] as HTMLElement);
		expect(marked(root)).toEqual(["p2"]);
		key(ed, "ArrowDown");
		expect(marked(root)).toEqual(["p3"]);
		expect(items(root)[2]?.classList.contains("dje-active")).toBe(true);
		expect(items(root)[1]?.classList.contains("dje-active")).toBe(false);
	});

	it("K93 up on the first page and down on the last do nothing, and nothing outside gets the key", async () => {
		const { ed, root } = await open();
		press(items(root)[0] as HTMLElement);
		expect(key(ed, "ArrowUp")).toEqual(USED);
		expect(ed.pageId).toBe("p1");
		press(items(root)[4] as HTMLElement);
		expect(key(ed, "ArrowDown")).toEqual(USED);
		expect(ed.pageId).toBe("p5");
	});

	it("K93 a key that is held draws the slide again only for the page it is on when there is time", async () => {
		const { ed, root } = await open(30);
		press(items(root)[0] as HTMLElement);
		await ed.drawsDone();
		const draw = vi.spyOn(ed, "render");
		for (let i = 0; i < 20; i++) key(ed, "ArrowDown", { repeat: i > 0 });
		expect(ed.pageId).toBe("p21");
		await vi.waitFor(() => expect(root.querySelector('[data-role="slide"] [data-id="s21"]')).not.toBeNull());
		await ed.drawsDone();
		expect(draw.mock.calls.length).toBeLessThanOrEqual(2);
	});

	it("K93 with a modifier, or while an input method composes, the arrows are left alone", async () => {
		const { ed, root } = await open();
		press(items(root)[1] as HTMLElement);
		for (const mod of [{ metaKey: true }, { ctrlKey: true }, { altKey: true }, { shiftKey: true }, { isComposing: true }]) expect(key(ed, "ArrowDown", mod)).toEqual(LEFT);
		for (const k of ["ArrowLeft", "ArrowRight", "Home", "End", "PageUp", "PageDown"]) expect(key(ed, k)).toEqual(LEFT);
		expect(ed.pageId).toBe("p2");
	});

	it("K93 a press on the page that is open counts too, and its selected element stays where it is", async () => {
		const { ed, root } = await open();
		ed.setSelection(["s1"]);
		press(items(root)[0] as HTMLElement);
		key(ed, "ArrowDown");
		expect(ed.pageId).toBe("p2");
		expect(at(ed, "s1")).toEqual([100, 100]);
	});

	it("K93 after a new page, a copy and a deletion the arrows go on from there", async () => {
		const { ed, root } = await open();
		press(role(root, "add-page"));
		const added = ed.pageId;
		expect(added).not.toBe("p1");
		key(ed, "ArrowDown");
		expect(ed.pageId).toBe("p2");
		await ed.drawsDone();
		press(button(root, "p2", "page-duplicate"));
		expect(ed.pageId).not.toBe("p2");
		key(ed, "ArrowUp");
		expect(ed.pageId).toBe("p2");
		await ed.drawsDone();
		press(button(root, "p2", "page-delete"));
		expect(ed.pageId).toBe(added);
		key(ed, "ArrowUp");
		expect(ed.pageId).toBe("p1");
	});

	it("K93 Delete, Backspace and Mod+D after a press in the list change nothing; Mod+Z undoes", async () => {
		const { ed, root } = await open();
		ed.setSelection(["s1"]);
		key(ed, "ArrowDown");
		expect(at(ed, "s1")).toEqual([100, 101]);
		press(items(root)[2] as HTMLElement);
		const before = JSON.stringify(ed.deck);
		expect(key(ed, "Delete")).toEqual(LEFT);
		expect(key(ed, "Backspace")).toEqual(LEFT);
		expect(key(ed, "d", { metaKey: true })).toEqual(LEFT);
		expect(JSON.stringify(ed.deck)).toBe(before);
		expect(key(ed, "z", { metaKey: true })).toEqual(USED);
		expect(at(ed, "s1")).toEqual([100, 100]);
	});

});

describe("K93 the arrows after a press anywhere else", () => {
	it.each(["slide", "props", "toolbar", "view-bar", "stage-scroll"])("K93 a press on %s takes the arrows from the list", async (where) => {
		const { ed, root, list } = await open();
		press(items(root)[1] as HTMLElement);
		expect(document.activeElement).toBe(list);
		role(root, where).dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, pointerId: 1 }));
		expect(document.activeElement).not.toBe(list);
		expect(key(ed, "ArrowDown")).toEqual(LEFT);
		expect(ed.pageId).toBe("p2");
	});

	it("K93 a press on an element: the arrows move it", async () => {
		const { ed, root } = await open();
		press(items(root)[1] as HTMLElement);
		await ed.drawsDone();
		root.querySelector('[data-role="slide"] [data-id="s2"]')?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, pointerId: 1 }));
		expect(ed.selIds).toEqual(["s2"]);
		expect(key(ed, "ArrowDown")).toEqual(USED);
		expect(ed.pageId).toBe("p2");
		expect(at(ed, "s2")).toEqual([100, 101]);
	});

	it("K93 something that gets selected without a press (a paste) takes the arrows too", async () => {
		const { ed, root, list } = await open();
		press(items(root)[1] as HTMLElement);
		await ed.drawsDone();
		ed.setSelection([]);
		expect(document.activeElement).toBe(list);
		ed.setSelection(["s2"]);
		expect(document.activeElement).toBe(root);
		key(ed, "ArrowUp");
		expect(ed.pageId).toBe("p2");
		expect(at(ed, "s2")).toEqual([100, 99]);
	});

	it("K93 before any press the arrows do not change the page", async () => {
		const { ed } = await open();
		expect(key(ed, "ArrowDown")).toEqual(LEFT);
		expect(ed.pageId).toBe("p1");
	});

	it("K93 while the master is edited the arrows do not change the page, wherever the focus is", async () => {
		const { ed, root, list } = await open();
		press(items(root)[1] as HTMLElement);
		ed.setMasterEdit(true);
		list.focus();
		expect(key(ed, "ArrowDown")).toEqual(LEFT);
		expect(ed.pageId).toBe("p2");
		expect(ed.masterEdit).toBe(true);
	});

	it("K93 a dialog that is open keeps the arrows from the list", async () => {
		const { ed, root, list } = await open();
		press(role(root, "deck-open"));
		list.focus();
		expect(key(ed, "ArrowDown")).toEqual(LEFT);
		expect(ed.pageId).toBe("p1");
	});
});

describe("K93 the list shows the page", () => {
	/** Rows of 100 px (80 the row), section bars none, 8 px above the first; the list shows 300 px of them from 50 on. */
	function layout(root: Element, list: HTMLElement, start: number): { at: () => number } {
		let pos = start;
		Object.defineProperty(list, "scrollTop", { get: () => pos, set: (v: number) => void (pos = v) });
		const box = (top: number, height: number) => ({ top, bottom: top + height, left: 0, right: 140, width: 140, height, x: 0, y: top }) as DOMRect;
		list.getBoundingClientRect = () => box(50, 300);
		for (const n of items(root)) n.getBoundingClientRect = () => box(58 + items(root).indexOf(n) * 100 - pos, 80);
		return { at: () => pos };
	}

	it("K93 it scrolls just as far as it has to, and not at all when the page is in sight", async () => {
		const { ed, root, list } = await open(10);
		const s = layout(root, list, 0);
		press(items(root)[0] as HTMLElement);
		key(ed, "ArrowDown");
		key(ed, "ArrowDown");
		expect(s.at()).toBe(0); // the third row ends at 338, the list at 350
		key(ed, "ArrowDown");
		expect(s.at()).toBe(96); // the fourth ends 8 px above the edge
		key(ed, "ArrowDown");
		expect(s.at()).toBe(196);
		key(ed, "ArrowUp");
		key(ed, "ArrowUp");
		expect(s.at()).toBe(196); // the third row starts at 62
		key(ed, "ArrowUp");
		expect(s.at()).toBe(100);
		key(ed, "ArrowUp");
		expect(s.at()).toBe(0);
	});

	it("K93 a new page out of sight is brought into sight; deleting another page moves nothing", async () => {
		const { ed, root, list } = await open(10);
		ed.openPage("p9");
		await ed.drawsDone();
		const s = layout(root, list, 0);
		press(button(root, "p2", "page-delete"));
		await ed.drawsDone();
		expect(s.at()).toBe(0);
		const rows = items(root);
		rows.forEach((n) => {
			n.getBoundingClientRect = () => ({ top: 0, bottom: 0 }) as DOMRect;
		});
		const proto = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
			const i = items(root).indexOf(this);
			const top = i < 0 ? 0 : 58 + i * 100 - s.at();
			return { top, bottom: top + 80, height: 80, left: 0, right: 0, width: 0, x: 0, y: top } as DOMRect;
		});
		press(role(root, "add-page"));
		await ed.drawsDone();
		const i = ed.deck.pages.findIndex((p) => p.id === ed.pageId);
		expect(i).toBe(8);
		expect(s.at()).toBe(58 + i * 100 + 80 + 8 - 350);
		proto.mockRestore();
	});

	it("K93 the open page looks different while the list has the focus, but not while the master is edited", async () => {
		const { ed, list } = await open();
		expect(list.tabIndex).toBe(0);
		expect(list.classList.contains("dje-master-on")).toBe(false);
		ed.setMasterEdit(true);
		await ed.drawsDone();
		expect(list.classList.contains("dje-master-on")).toBe(true);
		ed.setMasterEdit(false);
		await ed.drawsDone();
		expect(list.classList.contains("dje-master-on")).toBe(false);
	});
});

describe("K93 in a pop-out window", () => {
	it("K93 the arrows work in the window the tab is in now", async () => {
		const { ed, root } = await open();
		const other = new Window().document as unknown as Document;
		other.body.appendChild(other.adoptNode(root));
		followWindow(ed);
		press(items(root)[1] as HTMLElement);
		expect(other.activeElement).toBe(role(root, "page-panel"));
		expect(key(ed, "ArrowDown")).toEqual(USED);
		expect(ed.pageId).toBe("p3");
		role(root, "slide").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, pointerId: 1 }));
		expect(key(ed, "ArrowDown")).toEqual(LEFT);
	});
});
