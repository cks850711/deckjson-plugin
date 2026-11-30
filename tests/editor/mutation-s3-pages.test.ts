// @vitest-environment happy-dom
/* Tests added after the stage 3 mutation run: the page list and page dragging (K24). */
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

const role = (root: Element, r: string) => root.querySelector<HTMLElement>(`[data-role="${r}"]`) as HTMLElement;
const roles = (root: Element, r: string) => Array.from(root.querySelectorAll<HTMLElement>(`[data-role="${r}"]`));
const items = (root: Element) => roles(root, "page-item");
const order = (ed: EditorInstance) => ed.deck.pages.map((p) => p.id);
const click = (n: HTMLElement) => n.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
const tick = () => new Promise((r) => setTimeout(r, 0));
const ev = (type: string, y: number, pointerId = 1, button = 0) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: 20, clientY: y, pointerId, button });

/** happy-dom has no layout: every page item gets a 100 px slot (80 px high), and the list sits at top 10 scrolled by 30. */
function layout(root: Element): void {
	items(root).forEach((n, i) => {
		n.getBoundingClientRect = () => ({ top: i * 100, bottom: i * 100 + 80, left: 0, right: 140, width: 140, height: 80, x: 0, y: i * 100 }) as DOMRect;
	});
	const list = role(root, "page-panel");
	list.getBoundingClientRect = () => ({ top: 10, bottom: 500, left: 0, right: 150, width: 150, height: 490, x: 0, y: 10 }) as DOMRect;
	list.scrollTop = 30;
}

describe("the page list across draws", () => {
	it("K24 a page that stops being skipped loses its label and its dimming", async () => {
		const { ed, root } = await open();
		expect(roles(root, "skip-label")).toHaveLength(1);
		const p3 = ed.deck.pages[2] as { skip?: boolean };
		delete p3.skip;
		await ed.render();
		expect(roles(root, "skip-label")).toHaveLength(0);
		const row = items(root)[2] as HTMLElement;
		expect(row.dataset.skip).toBe("false");
		expect(row.querySelector('[data-role="page-thumb"]')?.classList.contains("dje-dimmed")).toBe(false);
		p3.skip = true;
		await ed.render();
		expect(roles(root, "skip-label")).toHaveLength(1);
	});

	it("K24 a section bar is the same node on every draw, and only while its section stays where it is", async () => {
		const { ed, root } = await open();
		const bars = roles(root, "section-bar");
		await ed.render();
		expect(roles(root, "section-bar")).toEqual(bars);
		// the section moves to another page: a new bar; the old node is not reused for it
		(ed.deck.pages[1] as { section?: string }).section = undefined;
		(ed.deck.pages[2] as { section?: string }).section = "Part B";
		await ed.render();
		const now = roles(root, "section-bar");
		expect(now).toHaveLength(2);
		expect(now[0]).not.toBe(bars[0]);
		expect(now[1]).toBe(bars[1]);
		expect(ed.pagesState.bars.size).toBe(2);
	});

	it("K24 a deleted page's row, its bookkeeping and its thumbnail are dropped", async () => {
		const { ed, root } = await open();
		await ed.thumbsSettled();
		const gone = ed.pagesState.nodes.get("p1");
		expect(gone?.thumb.host.childNodes.length).toBeGreaterThan(0);
		ed.openPage("p2");
		await tick();
		click(roles(root, "page-delete")[0] as HTMLElement);
		await tick();
		expect(ed.pagesState.nodes.has("p1")).toBe(false);
		expect(ed.pagesState.nodes.size).toBe(3);
		expect(gone?.thumb.host.childNodes.length).toBe(0);
	});

	it("K24 a click on something in the list that is not a control does nothing", async () => {
		const { ed, root } = await open();
		const stray = document.createElement("span");
		role(root, "page-panel").appendChild(stray);
		click(stray);
		expect(ed.debugState().page).toBe("p1");
		const item = items(root)[1] as HTMLElement;
		const inner = item.querySelector(".dje-page-name") as HTMLElement;
		click(inner);
		await tick();
		expect(ed.debugState().page).toBe("p2");
	});

	it("K24 a click on something that is not an element, or on a part that is no control, does nothing", async () => {
		const { ed, root } = await open();
		const list = role(root, "page-panel");
		const text = document.createTextNode("x");
		list.appendChild(text);
		text.dispatchEvent(new MouseEvent("click", { bubbles: true }));
		text.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientY: 10, button: 0 }));
		const thumb = (items(root)[1] as HTMLElement).querySelector('[data-role="page-thumb"]') as HTMLElement;
		click(thumb);
		await tick();
		expect(ed.debugState().page).toBe("p1");
		expect(ed.pagesState.drag).toBeNull();
	});

	it("K24 a button whose page is gone does nothing", async () => {
		const { ed, root } = await open();
		const item = items(root)[1] as HTMLElement;
		const del = item.querySelector('[data-role="page-delete"]') as HTMLElement;
		item.dataset.pageId = "no-such-page";
		click(del);
		click(item);
		await tick();
		expect(order(ed)).toEqual(["p1", "p2", "p3", "p4"]);
		expect(ed.debugState().page).toBe("p1");
	});

	it("K24 a click that comes after a drag is swallowed once and the next click works", async () => {
		const { ed, root } = await open();
		layout(root);
		const list = role(root, "page-panel");
		const row = items(root)[3] as HTMLElement;
		row.dispatchEvent(ev("pointerdown", 340));
		list.dispatchEvent(ev("pointermove", 10));
		list.dispatchEvent(ev("pointerup", 10));
		expect(ed.pagesState.swallowClick).toBe(true);
		await tick();
		await tick();
		expect(ed.pagesState.swallowClick).toBe(false);
		click(items(root)[2] as HTMLElement);
		await tick();
		expect(ed.debugState().page).toBe("p2");
	});
});

describe("dragging a row: more", () => {
	it("K24 a click swallowed after a drag does not swallow the next one", async () => {
		const { ed, root } = await open();
		layout(root);
		const list = role(root, "page-panel");
		const row = items(root)[3] as HTMLElement;
		row.dispatchEvent(ev("pointerdown", 340));
		list.dispatchEvent(ev("pointermove", 10));
		list.dispatchEvent(ev("pointerup", 10));
		click(row);
		expect(ed.debugState().page).toBe("p1");
		click(items(root).find((n) => n.dataset.pageId === "p3") as HTMLElement);
		await tick();
		expect(ed.debugState().page).toBe("p3");
	});

	it("K24 the only page of a deck can be dragged, and its drop line sits just below it", async () => {
		const { root } = await open({ format: "deckjson", version: 1, pages: [{ id: "only", elements: [] }] });
		layout(root);
		const list = role(root, "page-panel");
		(items(root)[0] as HTMLElement).dispatchEvent(ev("pointerdown", 40));
		list.dispatchEvent(ev("pointermove", 60));
		expect(role(root, "page-drop-line").style.top).toBe("24px"); // 0 + 4 - 10 + 30
	});

	it("K24 moving back to near where the press began still updates the drop line", async () => {
		const { ed, root } = await open();
		layout(root);
		const list = role(root, "page-panel");
		(items(root)[1] as HTMLElement).dispatchEvent(ev("pointerdown", 140));
		list.dispatchEvent(ev("pointermove", 250));
		expect(role(root, "page-drop-line").style.top).toBe("316px");
		list.dispatchEvent(ev("pointermove", 142));
		expect(role(root, "page-drop-line").style.top).toBe("216px"); // slot 1: before p3, which sits at 200
		expect(ed.pagesState.drag?.slot).toBe(1);
	});
});

describe("dragging a row: the drop line and the start", () => {
	it("K24 the drop line sits just above the row the page would go before, or just below the last", async () => {
		const { root } = await open();
		layout(root);
		const list = role(root, "page-panel");
		(items(root)[0] as HTMLElement).dispatchEvent(ev("pointerdown", 40));
		const top = () => role(root, "page-drop-line").style.top;
		// other rows are p2..p4 at 100, 200, 300; list top 10, scrolled 30
		list.dispatchEvent(ev("pointermove", 50));
		expect(top()).toBe("116px"); // slot 0: 100 - 4 - 10 + 30
		list.dispatchEvent(ev("pointermove", 200));
		expect(top()).toBe("216px"); // slot 1: 200 - 4 - 10 + 30
		list.dispatchEvent(ev("pointermove", 250));
		expect(top()).toBe("316px"); // slot 2: 300 - 4 - 10 + 30
		list.dispatchEvent(ev("pointermove", 400));
		expect(top()).toBe("404px"); // slot 3: last bottom 380 + 4 - 10 + 30
		expect(roles(root, "page-drop-line")).toHaveLength(1);
		expect(list.contains(role(root, "page-drop-line"))).toBe(true);
	});

	it("K24 the drop line comes back after a redraw took it away, and goes when the drag ends", async () => {
		const { ed, root } = await open();
		layout(root);
		const list = role(root, "page-panel");
		(items(root)[0] as HTMLElement).dispatchEvent(ev("pointerdown", 40));
		list.dispatchEvent(ev("pointermove", 250));
		await ed.render();
		list.dispatchEvent(ev("pointermove", 260));
		expect(roles(root, "page-drop-line")).toHaveLength(1);
		list.dispatchEvent(ev("pointerup", 260));
		expect(roles(root, "page-drop-line")).toHaveLength(0);
	});

	it("K24 a drag starts at 4 pixels, not before, and only the dragged row is marked", async () => {
		const { root } = await open();
		layout(root);
		const list = role(root, "page-panel");
		(items(root)[1] as HTMLElement).dispatchEvent(ev("pointerdown", 140));
		list.dispatchEvent(ev("pointermove", 143));
		expect(roles(root, "page-drop-line")).toHaveLength(0);
		expect(root.querySelectorAll(".dje-dragging")).toHaveLength(0);
		list.dispatchEvent(ev("pointermove", 144));
		expect(roles(root, "page-drop-line")).toHaveLength(1);
		const marked = Array.from(root.querySelectorAll<HTMLElement>(".dje-dragging"));
		expect(marked.map((n) => n.dataset.pageId)).toEqual(["p2"]);
		list.dispatchEvent(ev("pointerup", 144));
		expect(root.querySelectorAll(".dje-dragging")).toHaveLength(0);
	});

	it("K24 the list takes the pointer when a drag starts and lets go of it when it ends", async () => {
		const { root } = await open();
		layout(root);
		const list = role(root, "page-panel");
		const set = vi.fn();
		const release = vi.fn();
		list.setPointerCapture = set;
		list.releasePointerCapture = release;
		(items(root)[1] as HTMLElement).dispatchEvent(ev("pointerdown", 140, 5));
		list.dispatchEvent(ev("pointermove", 141, 5));
		expect(set).not.toHaveBeenCalled();
		list.dispatchEvent(ev("pointermove", 200, 5));
		expect(set).toHaveBeenCalledWith(5);
		list.dispatchEvent(ev("pointerup", 200, 5));
		expect(release).toHaveBeenCalledWith(5);
	});

	it("K24 a press that never became a drag releases nothing", async () => {
		const { root } = await open();
		layout(root);
		const list = role(root, "page-panel");
		const release = vi.fn();
		list.releasePointerCapture = release;
		(items(root)[1] as HTMLElement).dispatchEvent(ev("pointerdown", 140, 5));
		list.dispatchEvent(ev("pointerup", 140, 5));
		expect(release).not.toHaveBeenCalled();
	});

	it("K24 only a press with the main button on a row can start a drag; the buttons on a row and blank space cannot", async () => {
		const { ed, root } = await open();
		layout(root);
		const item = items(root)[1] as HTMLElement;
		item.dispatchEvent(ev("pointerdown", 140, 1, 1));
		expect(ed.pagesState.drag).toBeNull();
		(item.querySelector('[data-role="page-duplicate"]') as HTMLElement).dispatchEvent(ev("pointerdown", 140));
		expect(ed.pagesState.drag).toBeNull();
		role(root, "add-page").dispatchEvent(ev("pointerdown", 450));
		expect(ed.pagesState.drag).toBeNull();
		role(root, "page-panel").dispatchEvent(ev("pointerdown", 450));
		expect(ed.pagesState.drag).toBeNull();
		item.dispatchEvent(ev("pointerdown", 140));
		expect(ed.pagesState.drag?.id).toBe("p2");
	});

	it("K24 a second press while a drag is under way does not replace it, and other pointers' moves and ends are ignored", async () => {
		const { ed, root } = await open();
		layout(root);
		const list = role(root, "page-panel");
		(items(root)[1] as HTMLElement).dispatchEvent(ev("pointerdown", 140, 1));
		(items(root)[2] as HTMLElement).dispatchEvent(ev("pointerdown", 240, 2));
		expect(ed.pagesState.drag?.id).toBe("p2");
		list.dispatchEvent(ev("pointermove", 400, 2));
		expect(ed.pagesState.drag?.started).toBe(false);
		list.dispatchEvent(ev("pointermove", 400, 1));
		expect(ed.pagesState.drag?.started).toBe(true);
		list.dispatchEvent(ev("pointerup", 400, 2));
		list.dispatchEvent(ev("pointercancel", 400, 2));
		expect(ed.pagesState.drag).not.toBeNull();
		expect(order(ed)).toEqual(["p1", "p2", "p3", "p4"]);
		list.dispatchEvent(ev("pointerup", 400, 1));
		await tick();
		expect(order(ed)).toEqual(["p1", "p3", "p4", "p2"]);
	});

	it("K24 a drag that ends releases a row's marks even when the drop is where it began", async () => {
		const { ed, root } = await open();
		layout(root);
		const list = role(root, "page-panel");
		(items(root)[1] as HTMLElement).dispatchEvent(ev("pointerdown", 140));
		list.dispatchEvent(ev("pointermove", 200));
		list.dispatchEvent(ev("pointermove", 140));
		list.dispatchEvent(ev("pointercancel", 140));
		expect(ed.pagesState.drag).toBeNull();
		expect(root.querySelectorAll(".dje-dragging")).toHaveLength(0);
		expect(ed.history.canUndo()).toBe(false);
	});
});
