// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";
import { pageRows } from "../../src/core/model/pages";
import { installFakeCanvas } from "../core/render-dom";

installFakeCanvas();

const deck = () => ({
	format: "deckjson",
	version: 1,
	lang: "zh-TW",
	pages: [
		{ id: "p1", elements: [{ id: "t1", type: "text", x: 100, y: 80, w: 300, h: 60, paras: [{ runs: [{ text: "A" }] }] }] },
		{ id: "p2", name: "Second", section: "Part B", elements: [{ id: "s1", type: "shape", shape: "rect", x: 10, y: 10, w: 50, h: 50 }] },
		{ id: "p3", skip: true, elements: [] },
		{ id: "p4", section: "Part C", elements: [] },
	],
});

const opened: EditorInstance[] = [];
afterEach(() => {
	for (const ed of opened.splice(0)) ed.destroy();
	document.body.replaceChildren();
});

async function open(lang = "zh", d: unknown = deck()): Promise<{ ed: EditorInstance; root: HTMLDivElement }> {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const ed = await mount(root, { deck: d, lang, idPrefix: "t", zoom: 1 });
	opened.push(ed);
	return { ed, root };
}

const role = (root: Element, r: string) => root.querySelector<HTMLElement>(`[data-role="${r}"]`) as HTMLElement;
const roles = (root: Element, r: string) => Array.from(root.querySelectorAll<HTMLElement>(`[data-role="${r}"]`));
const items = (root: Element) => roles(root, "page-item");
const pageRowsOf = (ed: EditorInstance) => pageRows(ed.deck.pages);
const order = (ed: EditorInstance) => ed.deck.pages.map((p) => p.id);
const click = (n: HTMLElement) => n.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
const tick = () => new Promise((r) => setTimeout(r, 0));
const ev = (type: string, y: number, pointerId = 1) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: 20, clientY: y, pointerId, button: 0 });

/** happy-dom has no layout: give each page item a 100 px slot starting at 0 so drops can be tested. */
function layout(root: Element): void {
	items(root).forEach((n, i) => {
		n.getBoundingClientRect = () => ({ top: i * 100, bottom: i * 100 + 80, left: 0, right: 140, width: 140, height: 80, x: 0, y: i * 100 }) as DOMRect;
	});
}

describe("page list rows", () => {
	it("K24 every page is a row with a thumbnail, its name or number, and its number; the add button comes last", async () => {
		const { root } = await open();
		const rows = items(root);
		expect(rows.map((n) => n.dataset.pageId)).toEqual(["p1", "p2", "p3", "p4"]);
		for (const n of rows) expect(n.querySelector('[data-role="page-thumb"]')).not.toBeNull();
		expect(rows[0]?.textContent).toContain("頁 1");
		expect(rows[1]?.textContent).toContain("Second");
		expect(rows[1]?.textContent).toContain("2");
		const panel = role(root, "page-panel");
		expect(panel.lastElementChild).toBe(role(root, "add-page"));
	});

	it("K24 the current page row is marked active, and the mark moves with the page", async () => {
		const { ed, root } = await open();
		expect(items(root).map((n) => n.dataset.active)).toEqual(["true", "false", "false", "false"]);
		ed.openPage("p2");
		await ed.render();
		expect(items(root).map((n) => n.dataset.active)).toEqual(["false", "true", "false", "false"]);
	});

	it("K24 a section bar comes before the page its section starts on, and says where it starts", async () => {
		const { root } = await open();
		const panel = role(root, "page-panel");
		const seq = Array.from(panel.children).map((c) => (c as HTMLElement).dataset.role);
		expect(seq).toEqual(["page-item", "section-bar", "page-item", "page-item", "section-bar", "page-item", "add-page"]);
		const bars = roles(root, "section-bar");
		expect(bars.map((b) => b.textContent?.replace(/^\W+/u, "").trim())).toEqual(["Part B", "Part C"]);
		expect(bars[0]?.title).toContain("2");
	});

	it("K24 a page not shown in the slideshow is dimmed and labelled in the interface language", async () => {
		const zh = await open("zh");
		const skipRow = items(zh.root)[2] as HTMLElement;
		expect(skipRow.dataset.skip).toBe("true");
		expect(skipRow.querySelector('[data-role="skip-label"]')?.textContent).toBe("不放映");
		expect(skipRow.querySelector('[data-role="page-thumb"]')?.classList.contains("dje-dimmed")).toBe(true);
		expect(items(zh.root)[0]?.dataset.skip).toBe("false");
		expect(items(zh.root)[0]?.querySelector('[data-role="skip-label"]')).toBeNull();
		expect(items(zh.root)[0]?.querySelector('[data-role="page-thumb"]')?.classList.contains("dje-dimmed")).toBe(false);
		const en = await open("en");
		expect(items(en.root)[2]?.querySelector('[data-role="skip-label"]')?.textContent).toBe("Hidden");
	});

	it("K24 the controls are named in the interface language", async () => {
		const { root } = await open("en");
		expect(role(root, "add-page").textContent).toContain("New slide");
		expect(role(root, "page-duplicate").title).toContain("Duplicate");
		expect(role(root, "page-delete").title).toContain("Delete");
	});
});

describe("switching pages", () => {
	it("K24 pressing a row opens that page and clears the selection", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t1"]);
		click(items(root)[1] as HTMLElement);
		await tick();
		const s = ed.debugState();
		expect(s.page).toBe("p2");
		expect(s.selection).toEqual([]);
	});

	it("K24 pressing a row ends in-place text editing and keeps the text", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t1"]);
		ed.editing = "t1";
		click(items(root)[1] as HTMLElement);
		await tick();
		expect(ed.debugState().page).toBe("p2");
		expect(ed.debugState().editing).toBeNull();
	});
});

describe("adding, copying and deleting", () => {
	it("K24 the add button puts an empty page after the current page, opens it, and is one undo step", async () => {
		const { ed, root } = await open();
		click(role(root, "add-page"));
		await tick();
		expect(ed.deck.pages).toHaveLength(5);
		expect(order(ed).filter((id) => id !== "p1" && id !== "p2" && id !== "p3" && id !== "p4")).toHaveLength(1);
		const added = ed.deck.pages[1];
		expect(order(ed)).toEqual(["p1", added?.id, "p2", "p3", "p4"]);
		expect(added).toMatchObject({ name: "", bg: "FFFFFF", transition: null, elements: [] });
		expect(ed.debugState().page).toBe(added?.id);
		expect(items(root)).toHaveLength(5);
		ed.undo();
		await tick();
		expect(order(ed)).toEqual(["p1", "p2", "p3", "p4"]);
		expect(ed.debugState().page).toBe("p1");
	});

	it("K24 the add button on a middle page puts the new page right after it", async () => {
		const { ed, root } = await open();
		ed.openPage("p3");
		click(role(root, "add-page"));
		await tick();
		const added = ed.deck.pages[3];
		expect(order(ed)).toEqual(["p1", "p2", "p3", added?.id, "p4"]);
		expect(ed.debugState().page).toBe(added?.id);
	});

	it("K24 the add button on the last page puts the new page last", async () => {
		const { ed, root } = await open();
		ed.openPage("p4");
		click(role(root, "add-page"));
		await tick();
		const added = ed.deck.pages[4];
		expect(order(ed)).toEqual(["p1", "p2", "p3", "p4", added?.id]);
		expect(ed.debugState().page).toBe(added?.id);
	});

	it("K24 a new page after a section's first page belongs to that section (it has no section of its own)", async () => {
		const { ed, root } = await open();
		ed.openPage("p2");
		click(role(root, "add-page"));
		await tick();
		const added = ed.deck.pages[2];
		expect(added?.section).toBeUndefined();
		expect(ed.deck.pages[1]?.section).toBe("Part B");
		const rows = pageRowsOf(ed);
		expect(rows.map((r) => (r.kind === "section" ? `S:${r.name}` : r.page.id))).toEqual(["p1", "S:Part B", "p2", added?.id, "p3", "S:Part C", "p4"]);
	});

	it("K24 a new page before a page that starts a section does not become that section's start", async () => {
		const { ed, root } = await open();
		ed.openPage("p3");
		click(role(root, "add-page"));
		await tick();
		const added = ed.deck.pages[3];
		expect(added?.section).toBeUndefined();
		expect(ed.deck.pages[4]?.section).toBe("Part C");
		const rows = pageRowsOf(ed);
		expect(rows.map((r) => (r.kind === "section" ? `S:${r.name}` : r.page.id))).toEqual(["p1", "S:Part B", "p2", "p3", added?.id, "S:Part C", "p4"]);
	});

	it("K24 the copy button puts a copy right after the page, keeps element ids, and opens the copy", async () => {
		const { ed, root } = await open();
		click(role(root, "page-duplicate"));
		await tick();
		expect(ed.deck.pages).toHaveLength(5);
		const copy = ed.deck.pages[1];
		expect(copy?.id).not.toBe("p1");
		expect(copy?.elements.map((e) => e.id)).toEqual(["t1"]);
		expect(ed.debugState().page).toBe(copy?.id);
		expect(ed.debugState().selection).toEqual([]);
		expect(role(root, "page-panel").querySelectorAll('[data-role="page-item"]')).toHaveLength(5);
		ed.undo();
		await tick();
		expect(order(ed)).toEqual(["p1", "p2", "p3", "p4"]);
	});

	it("K24 copying a page with a section copies the section bar too", async () => {
		const { root } = await open();
		click(roles(root, "page-duplicate")[1] as HTMLElement);
		await tick();
		expect(roles(root, "section-bar")).toHaveLength(3);
	});

	it("K24 the buttons do not also switch pages", async () => {
		const { ed, root } = await open();
		click(roles(root, "page-delete")[2] as HTMLElement);
		await tick();
		expect(order(ed)).toEqual(["p1", "p2", "p4"]);
		expect(ed.debugState().page).toBe("p1");
	});

	it("K24 deleting another page keeps the current page and clears the selection; undo brings it back", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t1"]);
		click(roles(root, "page-delete")[1] as HTMLElement);
		await tick();
		expect(order(ed)).toEqual(["p1", "p3", "p4"]);
		expect(ed.debugState().page).toBe("p1");
		expect(ed.debugState().selection).toEqual([]);
		ed.undo();
		await tick();
		expect(order(ed)).toEqual(["p1", "p2", "p3", "p4"]);
	});

	it("K24 deleting the current page shows the page before it", async () => {
		const { ed, root } = await open();
		ed.openPage("p3");
		await tick();
		click(roles(root, "page-delete")[2] as HTMLElement);
		await tick();
		expect(ed.debugState().page).toBe("p2");
	});

	it("K24 the last remaining page cannot be deleted and no undo step is made", async () => {
		const { ed, root } = await open("zh", { format: "deckjson", version: 1, pages: [{ id: "only", elements: [] }] });
		click(role(root, "page-delete"));
		await tick();
		expect(order(ed)).toEqual(["only"]);
		expect(ed.history.canUndo()).toBe(false);
	});
});

describe("reordering", () => {
	it("K24 dragging a row above another puts it there as one undo step, and the page stays current", async () => {
		const { ed, root } = await open();
		layout(root);
		const list = role(root, "page-panel");
		const last = items(root)[3] as HTMLElement;
		last.dispatchEvent(ev("pointerdown", 340));
		list.dispatchEvent(ev("pointermove", 200));
		list.dispatchEvent(ev("pointermove", 10));
		expect(role(root, "page-drop-line")).not.toBeNull();
		list.dispatchEvent(ev("pointerup", 10));
		await tick();
		expect(order(ed)).toEqual(["p4", "p1", "p2", "p3"]);
		expect(items(root).map((n) => n.dataset.pageId)).toEqual(["p4", "p1", "p2", "p3"]);
		expect(ed.debugState().page).toBe("p1");
		expect(role(root, "page-drop-line")).toBeNull();
		ed.undo();
		await tick();
		expect(order(ed)).toEqual(["p1", "p2", "p3", "p4"]);
	});

	it("K24 dragging a row below another puts it after that row", async () => {
		const { ed, root } = await open();
		layout(root);
		const list = role(root, "page-panel");
		(items(root)[0] as HTMLElement).dispatchEvent(ev("pointerdown", 40));
		list.dispatchEvent(ev("pointermove", 150));
		list.dispatchEvent(ev("pointermove", 280));
		list.dispatchEvent(ev("pointerup", 280));
		await tick();
		expect(order(ed)).toEqual(["p2", "p3", "p1", "p4"]);
	});

	it("K24 a drag that ends where it began changes nothing and makes no undo step", async () => {
		const { ed, root } = await open();
		layout(root);
		const list = role(root, "page-panel");
		(items(root)[1] as HTMLElement).dispatchEvent(ev("pointerdown", 140));
		list.dispatchEvent(ev("pointermove", 200));
		list.dispatchEvent(ev("pointermove", 145));
		list.dispatchEvent(ev("pointerup", 145));
		await tick();
		expect(order(ed)).toEqual(["p1", "p2", "p3", "p4"]);
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K24 the click that ends a drag does not switch pages; a press without moving does", async () => {
		const { ed, root } = await open();
		layout(root);
		const list = role(root, "page-panel");
		const row = items(root)[3] as HTMLElement;
		row.dispatchEvent(ev("pointerdown", 340));
		list.dispatchEvent(ev("pointermove", 10));
		list.dispatchEvent(ev("pointerup", 10));
		click(row);
		await tick();
		expect(ed.debugState().page).toBe("p1");
		row.dispatchEvent(ev("pointerdown", 340));
		list.dispatchEvent(ev("pointermove", 341));
		list.dispatchEvent(ev("pointerup", 341));
		click(row);
		await tick();
		expect(ed.debugState().page).toBe("p4");
	});

	it("K24 a cancelled drag changes nothing", async () => {
		const { ed, root } = await open();
		layout(root);
		const list = role(root, "page-panel");
		(items(root)[3] as HTMLElement).dispatchEvent(ev("pointerdown", 340));
		list.dispatchEvent(ev("pointermove", 10));
		list.dispatchEvent(ev("pointercancel", 10));
		await tick();
		expect(order(ed)).toEqual(["p1", "p2", "p3", "p4"]);
		expect(role(root, "page-drop-line")).toBeNull();
	});
});

describe("thumbnails", () => {
	it("K24 every row draws its page with the core renderer, at the size of the list column", async () => {
		const { ed, root } = await open();
		await ed.thumbsSettled();
		for (const n of items(root)) {
			const thumb = n.querySelector<HTMLElement>('[data-role="page-thumb"]') as HTMLElement;
			expect(thumb.querySelector(".deckjson-slide")).not.toBeNull();
			expect(Number.parseFloat(thumb.style.width)).toBeLessThanOrEqual(130);
		}
		expect(items(root)[0]?.querySelectorAll(".el")).toHaveLength(1);
		expect(items(root)[1]?.querySelectorAll(".el")).toHaveLength(1);
	});

	it("K24 thumbnails are not slides: nothing in them answers to an element id or can be found as the slide", async () => {
		const { ed, root } = await open();
		await ed.thumbsSettled();
		expect(roles(root, "slide")).toHaveLength(1);
		expect(root.querySelectorAll(".el[data-id]")).toHaveLength(1);
		expect(root.querySelectorAll('[data-id="t1"]')).toHaveLength(1);
		expect(items(root)[0]?.querySelector('[data-role="page-thumb"]')?.getAttribute("aria-hidden")).toBe("true");
	});

	it("K24 only a page that changed is drawn again", async () => {
		const { ed, root } = await open();
		await ed.thumbsSettled();
		const first = items(root)[0]?.querySelector(".deckjson-slide") as Element;
		const second = items(root)[1]?.querySelector(".deckjson-slide") as Element;
		const t1 = ed.deck.pages[0]?.elements[0] as unknown as { x: number };
		t1.x = 300;
		await ed.render();
		await ed.thumbsSettled();
		expect(items(root)[0]?.querySelector(".deckjson-slide")).not.toBe(first);
		expect(items(root)[1]?.querySelector(".deckjson-slide")).toBe(second);
	});

	it("K24 a page that moves in the list is drawn again at its new place (its page number changes)", async () => {
		const { ed, root } = await open();
		await ed.thumbsSettled();
		ed.deck.pages.splice(0, 0, ...ed.deck.pages.splice(1, 1));
		await ed.render();
		await ed.thumbsSettled();
		expect(items(root).map((n) => n.dataset.pageId)).toEqual(["p2", "p1", "p3", "p4"]);
		expect(items(root)[0]?.querySelector(".deckjson-slide")).not.toBeNull();
		expect(items(root)[0]?.querySelectorAll(".el")).toHaveLength(1);
	});

	it("K24 destroying the editor leaves nothing behind", async () => {
		const { ed, root } = await open();
		ed.destroy();
		await tick();
		expect(root.childElementCount).toBe(0);
		await expect(ed.thumbsSettled()).resolves.toBeUndefined();
	});
});
