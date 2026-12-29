// @vitest-environment happy-dom
/* K94: the slide sorter. Opening and closing it, its keys, and what was under way on the slide when it is opened. */
import { Window } from "happy-dom";
import { describe, expect, it, vi } from "vitest";
import { followWindow, openView } from "../../src/editor/index";
import { chartOpen, openChart } from "../../src/editor/chart-modal";
import { openGeomEditor } from "../../src/editor/geom-session";
import { startCrop } from "../../src/editor/crop";
import { click, deck, double, items, json, key, layOut, open, order, press, role, type Opened } from "./sorter-helpers";

const on = (o: Opened) => o.root.querySelector(".dje-main")?.classList.contains("dje-sorting") === true;
const marked = (o: Opened) => items(o.root).filter((n) => n.dataset.active === "true").map((n) => n.dataset.pageId);
const el = (o: Opened, id: string) => o.ed.deck.pages.flatMap((p) => p.elements).find((e) => e.id === id) as unknown as Record<string, unknown>;
const boxOf = (o: Opened, id: string) => role(o.root, "slide").querySelector(`[data-id="${id}"]`) as HTMLElement;
const LIVE = ["tb-undo", "tb-redo", "tb-save", "help-open"];
const buttons = (o: Opened) => Array.from(role(o.root, "toolbar").querySelectorAll<HTMLButtonElement>("button"));

/** Double-clicks an element on the slide and types into its text, without leaving it. */
function typeInto(o: Opened, id: string, text: string): HTMLElement {
	for (let i = 0; i < 2; i++) for (const t of ["pointerdown", "pointerup"]) boxOf(o, id).dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, clientX: 150, clientY: 100, pointerId: 1 }));
	const block = role(o.root, "slide").querySelector<HTMLElement>("[contenteditable]") as HTMLElement;
	const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
	(walker.nextNode() as Text).data = text;
	block.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
	return block;
}

describe("K94 opening and closing the slide sorter", () => {
	it("K94 the button spreads the page list out and says so; pressed again it goes back", async () => {
		const o = await open();
		expect(o.button.textContent).toBe("光桌");
		expect(o.button.title).toContain("拖曳換順序");
		expect(o.button.getAttribute("aria-pressed")).toBe("false");
		expect(role(o.root, "master-item").parentElement).toBe(o.button.parentElement);
		const before = json(o.ed);
		click(o.button);
		expect(on(o)).toBe(true);
		expect(o.button.textContent).toBe("回到投影片");
		expect(o.button.title).toContain("Esc");
		expect(o.button.getAttribute("aria-pressed")).toBe("true");
		expect(document.activeElement).toBe(o.list);
		click(o.button);
		expect(on(o)).toBe(false);
		expect(o.button.textContent).toBe("光桌");
		expect(o.button.getAttribute("aria-pressed")).toBe("false");
		expect(json(o.ed)).toBe(before);
		expect(o.ed.history.canUndo()).toBe(false);
	});

	it("K94 in English", async () => {
		const o = await open({ lang: "en" });
		expect(o.button.textContent).toBe("Slide sorter");
		expect(o.button.title).toMatch(/^Slide sorter: /);
		click(o.button);
		expect(o.button.textContent).toBe("Back to slide");
		expect(o.button.title).not.toMatch(/[\u4e00-\u9fff]/);
	});

	it("K94 thumbnails are 220 wide in it and 112 in the list, and the same nodes", async () => {
		const o = await open();
		const thumb = role(o.item("p2"), "page-thumb");
		const width = () => [thumb.style.width, (thumb.firstElementChild as HTMLElement).style.transform];
		expect(width()).toEqual(["112px", `scale(${String(112 / 1280)})`]);
		click(o.button);
		expect(width()).toEqual(["220px", `scale(${String(220 / 1280)})`]);
		await o.ed.render();
		await o.ed.thumbsSettled();
		expect(width()[0]).toBe("220px");
		click(o.button);
		expect(width()[0]).toBe("112px");
		expect(role(o.item("p2"), "page-thumb")).toBe(thumb);
	});

	it("K94 the slide and the panel take no focus, and the toolbar keeps undo, redo, save and help", async () => {
		const o = await open({ services: { save: () => undefined } });
		const was = buttons(o).map((b) => b.disabled);
		click(o.button);
		for (const part of [".dje-stagecol", ".dje-props"]) expect(o.root.querySelector(part)?.hasAttribute("inert")).toBe(true);
		for (const b of buttons(o)) if (!LIVE.includes(b.dataset.role ?? "")) expect(b.disabled, b.dataset.role).toBe(true);
		expect(role<HTMLButtonElement>(o.root, "help-open").disabled).toBe(false);
		click(o.button);
		for (const part of [".dje-stagecol", ".dje-props"]) expect(o.root.querySelector(part)?.hasAttribute("inert")).toBe(false);
		expect(buttons(o).map((b) => b.disabled)).toEqual(was);
	});

	it("K94 the view of the slide stays as it is", async () => {
		const o = await open();
		openView(o.ed, { mode: "manual", pct: 150 });
		const slide = role(o.root, "slide");
		const scroll = role(o.root, "stage-scroll");
		scroll.scrollTop = 40;
		const look = () => [slide.style.cssText, o.ed.zoom, scroll.scrollTop];
		const before = look();
		click(o.button);
		expect(look()).toEqual(before);
		click(o.button);
		expect(look()).toEqual(before);
	});
});

describe("K94 going from page to page", () => {
	it("K94 a click marks the page and stays; a double-click opens it", async () => {
		const o = await open();
		click(o.button);
		press(o.item("p3"));
		expect(on(o)).toBe(true);
		expect(marked(o)).toEqual(["p3"]);
		expect(o.ed.pageId).toBe("p3");
		double(o.item("p5"));
		expect(on(o)).toBe(false);
		expect(o.ed.pageId).toBe("p5");
		await o.ed.drawsDone();
		expect(boxOf(o, "s5")).not.toBeNull();
	});

	it("K94 a double-click in the list, or beside the pages of the sorter, does nothing more than two clicks", async () => {
		const o = await open();
		double(o.item("p3"));
		expect(on(o)).toBe(false);
		click(o.button);
		o.list.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
		expect(on(o)).toBe(true);
	});

	it("K94 the arrows go from page to page in four directions, Enter opens the page", async () => {
		const o = await open();
		click(o.button);
		layOut(o);
		/* p1 p2 p3 / section B: p4 p5 p6 / p7 */
		const go = (k: string) => (expect(key(o.ed, k)).toBe(true), marked(o)[0]);
		expect(go("ArrowLeft")).toBe("p1");
		expect(go("ArrowUp")).toBe("p1");
		expect(go("ArrowRight")).toBe("p2");
		expect(go("ArrowDown")).toBe("p5");
		expect(go("ArrowRight")).toBe("p6");
		expect(go("ArrowDown")).toBe("p7");
		expect(go("ArrowDown")).toBe("p7");
		expect(go("ArrowRight")).toBe("p7");
		expect(go("ArrowUp")).toBe("p4");
		expect(go("ArrowLeft")).toBe("p3");
		expect(o.ed.history.canUndo()).toBe(false);
		expect(go("Enter")).toBe("p3");
		expect(on(o)).toBe(false);
		expect(o.ed.pageId).toBe("p3");
	});

	it("K94 the arrows go on when the focus is somewhere else, and the list scrolls to the page", async () => {
		const o = await open();
		click(o.button);
		layOut(o, 150);
		o.ed.focusEditor();
		for (let i = 0; i < 6; i++) key(o.ed, "ArrowRight");
		expect(marked(o)).toEqual(["p7"]);
		const seen = o.list.getBoundingClientRect();
		const row = o.item("p7").getBoundingClientRect();
		expect(row.top).toBeGreaterThanOrEqual(seen.top);
		expect(row.bottom).toBeLessThanOrEqual(seen.bottom);
	});

	it("K94 Escape goes back with the page that is marked", async () => {
		const o = await open();
		click(o.button);
		press(o.item("p4"));
		expect(key(o.ed, "Escape")).toBe(true);
		expect(on(o)).toBe(false);
		expect(o.ed.pageId).toBe("p4");
		expect(key(o.ed, "Escape")).toBe(false);
	});

	it("K94 the Enter that opened the sorter from the keyboard does not close it while it is held, nor press a button twice", async () => {
		const o = await open();
		o.button.focus();
		expect(key(o.ed, "Enter")).toBe(false); // the browser presses the button
		click(o.button);
		expect(key(o.ed, "Enter", { repeat: true })).toBe(true);
		expect(on(o)).toBe(true);
		o.button.focus();
		expect(key(o.ed, "Enter")).toBe(false);
		expect(on(o)).toBe(true);
	});

	it("K94 with help open over the sorter, Escape closes help and the arrows do nothing", async () => {
		const o = await open();
		click(o.button);
		click(role(o.root, "help-open"));
		key(o.ed, "ArrowRight");
		expect(marked(o)).toEqual(["p1"]);
		expect(key(o.ed, "Escape")).toBe(true);
		expect(role(o.root, "help-modal").hidden).toBe(true);
		expect(on(o)).toBe(true);
	});

	it("K94 copying, deleting and adding pages is not offered", async () => {
		const o = await open();
		click(o.button);
		for (const r of ["page-duplicate", "page-delete", "add-page"]) click(role(o.root, r));
		expect(order(o.ed)).toHaveLength(7);
		expect(on(o)).toBe(true);
	});
});

describe("K94 what was under way on the slide", () => {
	it("K94 text being typed is kept, as one undo step", async () => {
		const o = await open();
		typeInto(o, "t1", "typed");
		click(o.button);
		expect(on(o)).toBe(true);
		expect(o.ed.editing).toBeNull();
		expect(json(o.ed)).toContain('"text":"typed"');
		await o.ed.drawsDone();
		expect(boxOf(o, "t1").textContent).toBe("typed");
		expect(role(o.root, "slide").querySelector("[contenteditable]")).toBeNull();
		key(o.ed, "z", { metaKey: true });
		expect(json(o.ed)).toContain('"text":"Hello"');
		expect(on(o)).toBe(true);
	});

	it("K94 so is the text of a table cell", async () => {
		const o = await open();
		o.ed.setSelection(["tb1"]);
		o.ed.editing = "tb1";
		o.ed.cellEdit = { id: "tb1", r: 0, c: 0, root: null, sel: null, composing: false, pushed: false } as unknown as typeof o.ed.cellEdit;
		await o.ed.render();
		const block = role(o.root, "slide").querySelector<HTMLElement>("td [contenteditable], td[contenteditable]") as HTMLElement;
		const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
		(walker.nextNode() as Text).data = "cell";
		block.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
		click(o.button);
		expect(json(o.ed)).toContain("cell");
		expect(o.ed.cellEdit).toBeNull();
	});

	it("K94 and what is typed in the notes and not left yet", async () => {
		const o = await open();
		const notes = role<HTMLTextAreaElement>(o.root, "page-notes");
		notes.focus();
		notes.value = "say this";
		notes.dispatchEvent(new InputEvent("input", { bubbles: true }));
		click(o.button);
		expect(o.ed.deck.pages[0]?.notes).toBe("say this");
		press(o.item("p2"));
		expect(o.ed.deck.pages.map((p) => p.notes ?? "")).toEqual(["say this", "", "", "", "", "", ""]);
	});

	it("K94 editing the master and the crop of a picture end first, and nothing stays selected", async () => {
		const o = await open();
		o.ed.setSelection(["s1"]);
		click(o.button);
		expect(o.ed.selIds).toEqual([]);
		click(o.button);
		startCrop(o.ed, o.ed.deck.pages[0]?.elements[2] as never);
		await o.ed.drawsDone();
		expect(o.ed.debugState().cropping).toBe("i1");
		click(o.button);
		expect(o.ed.debugState().cropping).toBeNull();
		click(o.button);
		o.ed.deck.master = { on: true, flatten: false, elements: [] };
		o.ed.setMasterEdit(true);
		await o.ed.drawsDone();
		click(o.button);
		expect(o.ed.masterEdit).toBe(false);
		await o.ed.drawsDone();
		expect(role(o.root, "master-bar").hidden).toBe(true);
	});

	it("K94 while the shape editor is open the button cannot be pressed, and its tip says why", async () => {
		const o = await open();
		await openGeomEditor(o.ed, el(o, "g1") as never);
		expect(o.button.disabled).toBe(true);
		expect(o.button.title).toContain("圖形編輯器");
		o.button.disabled = false;
		click(o.button);
		expect(on(o)).toBe(false);
		click(role(o.root, "geom-cancel"));
		expect(o.button.disabled).toBe(false);
		expect(o.button.title).toContain("拖曳換順序");
	});

	it("K94 a shape editor that was still asking does not open over the sorter", async () => {
		let answer: (yes: boolean) => void = () => undefined;
		const o = await open({ services: { confirm: () => new Promise((r) => (answer = r)) } });
		const g = el(o, "g1");
		g.points = [{ x: 0, y: 0, moveTo: true }, { x: 20, y: 20, curve: { type: "arc", hR: 20, wR: 20, stAng: 0, swAng: 90 } }];
		const asked = openGeomEditor(o.ed, g as never);
		click(o.button);
		answer(true);
		await asked;
		expect(o.ed.debugState().geom.open).toBe(false);
	});

	it("K94 the windows over the slide close: chart, layers, page JSON, shape gallery", async () => {
		const o = await open();
		openChart(o.ed, { id: "c1" });
		click(role(o.root, "layers-toggle"));
		click(role(o.root, "page-json-open"));
		click(role(o.root, "add-shape"));
		click(o.button);
		expect(chartOpen(o.ed)).toBe(false);
		for (const r of ["layers-panel", "page-json-panel"]) expect(role(o.root, r).hidden).toBe(true);
		expect(role(o.root, "layers-toggle").classList.contains("dje-on")).toBe(false);
		expect(role(o.root, "shape-gallery")).toBeNull();
		click(o.button);
		expect(chartOpen(o.ed)).toBe(false);
		expect(role(o.root, "page-json-panel").hidden).toBe(true);
	});

	it("K94 JSON typed and not applied comes back with the slide, as it was", async () => {
		const o = await open();
		click(role(o.root, "page-json-open"));
		const area = role<HTMLTextAreaElement>(o.root, "page-json-area");
		area.value = "half typed";
		area.dispatchEvent(new InputEvent("input", { bubbles: true }));
		openChart(o.ed, { id: "c1" });
		click(o.root.querySelector('[data-role="chart-tab"][data-tab="json"], [data-tab="json"]') as Element);
		const option = role<HTMLTextAreaElement>(o.root, "chart-area");
		option.value = "{ half";
		click(o.button);
		expect(chartOpen(o.ed)).toBe(false);
		expect(role(o.root, "page-json-panel").hidden).toBe(true);
		click(o.button);
		expect(role(o.root, "page-json-panel").hidden).toBe(false);
		expect(area.value).toBe("half typed");
		expect(chartOpen(o.ed)).toBe(true);
		expect(option.value).toBe("{ half");
		/* on another page the chart window is closed, as after any change of page */
		click(o.button);
		press(o.item("p2"));
		click(o.button);
		expect(chartOpen(o.ed)).toBe(false);
		expect(area.value).toBe("half typed");
	});

	it("K94 a dialog over the whole window keeps the button from working", async () => {
		const o = await open();
		click(role(o.root, "json-open"));
		const area = role<HTMLTextAreaElement>(o.root, "json-area");
		area.value = "typed";
		click(o.button);
		expect(on(o)).toBe(false);
		expect(area.value).toBe("typed");
	});
});

describe("K94 nothing is left half open", () => {
	it("K94 an editor that is mounted again on the same root starts with the slide", async () => {
		const o = await open();
		click(o.button);
		o.ed.destroy();
		expect(o.root.childElementCount).toBe(0);
		expect(o.root.querySelector(".dje-sorting, [inert]")).toBeNull();
		const { mount } = await import("../../src/editor/index");
		const again = await mount(o.root, { deck: deck(), lang: "zh", zoom: 1 });
		expect(o.root.querySelector(".dje-sorting, [inert]")).toBeNull();
		expect(role(o.root, "sorter-toggle").textContent).toBe("光桌");
		expect(role<HTMLButtonElement>(o.root, "add-text").disabled).toBe(false);
		again.destroy();
	});

	it("K94 in a window of its own it stays open and goes on working", async () => {
		const o = await open();
		click(o.button);
		const other = new Window().document as unknown as Document;
		other.body.appendChild(other.adoptNode(o.root));
		followWindow(o.ed);
		expect(on(o)).toBe(true);
		press(o.item("p2"));
		expect(marked(o)).toEqual(["p2"]);
		expect(key(o.ed, "Enter")).toBe(true);
		expect(on(o)).toBe(false);
	});

	it("K94 what the slide draws late does not close it or select anything", async () => {
		const o = await open();
		o.ed.setSelection(["s1"]);
		void o.ed.render();
		click(o.button);
		await o.ed.drawsDone();
		await vi.waitFor(() => expect(o.ed.selIds).toEqual([]));
		expect(on(o)).toBe(true);
	});
});
