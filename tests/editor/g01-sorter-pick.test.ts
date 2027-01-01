// @vitest-environment happy-dom
/* G01: picking several pages in the slide sorter with Shift and Cmd/Ctrl, and letting go of them again. */
import { describe, expect, it, vi } from "vitest";
import { Window } from "happy-dom";
import { followWindow } from "../../src/editor/index";
import { click, items, json, key, open, order, pointer, role, wait, type Opened } from "./sorter-helpers";

const PAGES = ["p1", "p2", "p3", "p4", "p5", "p6", "p7"];
const on = (o: Opened) => o.root.querySelector(".dje-sorting") !== null;
/** The pages that look picked. */
const picked = (o: Opened) => items(o.root).filter((n) => n.classList.contains("dje-picked")).map((n) => n.dataset.pageId);
/** The pages a screen reader calls selected. */
const told = (o: Opened) => items(o.root).filter((n) => n.getAttribute("aria-selected") === "true").map((n) => n.dataset.pageId);
const marked = (o: Opened) => items(o.root).filter((n) => n.dataset.active === "true").map((n) => n.dataset.pageId);

/** A press with its click, with keys held; `n` of them, and the double-click of the second. */
function hit(target: Element, more: MouseEventInit = {}, n = 1): void {
	for (let i = 0; i < n; i++) {
		target.dispatchEvent(pointer("pointerdown", 0, 0, more));
		target.dispatchEvent(pointer("pointerup", 0, 0, more));
		target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...more }));
	}
	if (n === 2) target.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true, ...more }));
}
async function sorter(): Promise<Opened> {
	const o = await open();
	click(o.button);
	return o;
}
const ctrl = { ctrlKey: true };
const shift = { shiftKey: true };
const onMac = () => vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)");

describe("G01 picking pages in the slide sorter", () => {
	it("G01 Ctrl+click adds to the page that is marked and takes away again; the marked page stays", async () => {
		const o = await sorter();
		expect([picked(o), told(o)]).toEqual([[], ["p1"]]);
		hit(o.item("p3"), ctrl);
		hit(o.item("p6"), ctrl);
		expect(picked(o)).toEqual(["p1", "p3", "p6"]);
		expect(told(o)).toEqual(["p1", "p3", "p6"]);
		expect(marked(o)).toEqual(["p1"]);
		hit(o.item("p3"), ctrl);
		expect(picked(o)).toEqual(["p1", "p6"]);
		hit(o.item("p1"), ctrl);
		expect([picked(o), marked(o), o.ed.pageId]).toEqual([["p6"], ["p1"], "p1"]);
		hit(o.item("p6"), ctrl);
		expect([picked(o), told(o)]).toEqual([[], ["p1"]]);
		expect(o.ed.history.canUndo()).toBe(false);
	});

	it("G01 on a Mac it is Cmd, and Ctrl+click is left to the menu; elsewhere the Windows key does nothing special", async () => {
		const o = await sorter();
		hit(o.item("p3"), { metaKey: true });
		expect([picked(o), o.ed.pageId]).toEqual([[], "p3"]);
		onMac();
		hit(o.item("p5"), { metaKey: true });
		expect(picked(o)).toEqual(["p3", "p5"]);
		hit(o.item("p7"), ctrl);
		hit(o.list, ctrl);
		hit(o.item("p7"), ctrl, 2);
		expect([picked(o), o.ed.pageId, on(o)]).toEqual([["p3", "p5"], "p3", true]);
		expect(o.ed.pagesState.drag).toBeNull();
	});

	it("G01 Shift+click takes the pages from the last one clicked to this one, either way", async () => {
		const o = await sorter();
		hit(o.item("p3"));
		hit(o.item("p6"), shift);
		expect(picked(o)).toEqual(["p3", "p4", "p5", "p6"]);
		hit(o.item("p2"), shift);
		expect(picked(o)).toEqual(["p2", "p3"]);
		hit(o.item("p5"), ctrl);
		hit(o.item("p7"), shift);
		expect(picked(o)).toEqual(["p5", "p6", "p7"]);
		expect(marked(o)).toEqual(["p3"]);
		hit(o.item("p4"));
		hit(o.item("p5"), shift);
		expect(picked(o)).toEqual(["p4", "p5"]);
		key(o.ed, "ArrowRight");
		hit(o.item("p7"), shift);
		expect(picked(o)).toEqual(["p5", "p6", "p7"]);
	});

	it("G01 a click takes that page only, a click beside the pages none", async () => {
		const o = await sorter();
		hit(o.item("p3"), shift);
		hit(o.item("p2"));
		expect([picked(o), told(o), o.ed.pageId]).toEqual([[], ["p2"], "p2"]);
		hit(o.item("p3"), shift);
		hit(o.list, shift);
		expect(picked(o)).toEqual(["p2", "p3"]);
		hit(o.list);
		expect([picked(o), o.ed.pageId, on(o)]).toEqual([[], "p2", true]);
	});

	it("G01 a double-click with a key held opens no page", async () => {
		const o = await sorter();
		for (const more of [ctrl, shift, { metaKey: true }, { altKey: true }]) hit(o.item("p3"), more, 2);
		expect(on(o)).toBe(true);
		hit(o.item("p3"), {}, 2);
		expect([on(o), o.ed.pageId]).toEqual([false, "p3"]);
	});

	it("G01 Ctrl+A takes all pages, only in the sorter, and not from a field or from help", async () => {
		const o = await open();
		expect(key(o.ed, "a", ctrl)).toBe(false);
		click(o.button);
		expect(key(o.ed, "a", ctrl)).toBe(true);
		expect(picked(o)).toEqual(PAGES);
		key(o.ed, "Escape");
		const field = document.createElement("input");
		o.root.appendChild(field);
		field.focus();
		expect(key(o.ed, "a", ctrl)).toBe(false);
		field.remove();
		for (const more of [{ ...ctrl, ...shift }, { ...ctrl, altKey: true }, {}]) expect(key(o.ed, "a", more)).toBe(false);
		role(o.root, "help-open").click();
		expect(key(o.ed, "a", ctrl)).toBe(false);
		expect(picked(o)).toEqual([]);
	});

	it("G01 Escape lets go of them first and leaves the next time; held down it does not do both", async () => {
		const o = await sorter();
		key(o.ed, "a", ctrl);
		expect(key(o.ed, "Escape")).toBe(true);
		expect([picked(o), on(o)]).toEqual([[], true]);
		expect(key(o.ed, "Escape", { repeat: true })).toBe(true);
		expect(on(o)).toBe(true);
		key(o.ed, "Escape");
		expect(on(o)).toBe(false);
	});

	it("G01 an arrow lets go of them, at the end of the deck too; with Shift it does nothing", async () => {
		const o = await sorter();
		hit(o.item("p3"), shift);
		expect(key(o.ed, "ArrowRight", shift)).toBe(false);
		expect(picked(o)).toEqual(["p1", "p2", "p3"]);
		key(o.ed, "ArrowRight");
		expect([picked(o), o.ed.pageId]).toEqual([[], "p2"]);
		hit(o.item("p7"));
		hit(o.item("p6"), ctrl);
		key(o.ed, "ArrowRight");
		expect([picked(o), o.ed.pageId]).toEqual([[], "p7"]);
	});

	it("G01 they are gone after leaving, by Enter, Escape or the button, and the list knows nothing of it", async () => {
		const o = await sorter();
		const was = json(o.ed);
		for (const leave of [() => key(o.ed, "Enter"), () => click(o.button), () => (key(o.ed, "Escape"), key(o.ed, "Escape"))]) {
			hit(o.item("p3"), shift);
			expect(o.list.getAttribute("role")).toBe("listbox");
			expect(o.list.getAttribute("aria-multiselectable")).toBe("true");
			expect(o.item("p2").getAttribute("role")).toBe("option");
			leave();
			expect([on(o), picked(o), told(o), o.ed.pageId]).toEqual([false, [], [], "p1"]);
			expect([o.list.getAttribute("role"), o.item("p2").getAttribute("role"), o.item("p2").hasAttribute("aria-selected")]).toEqual([null, null, false]);
			hit(o.item("p1"));
			hit(o.item("p3"), shift);
			expect(picked(o)).toEqual([]);
			hit(o.item("p1"));
			click(o.button);
			expect(picked(o)).toEqual([]);
		}
		expect(json(o.ed)).toBe(was);
		expect(o.ed.history.canUndo()).toBe(false);
	});

	it("G01 a page that undo takes away is not picked any more, also when redo brings it back", async () => {
		const o = await open();
		role(o.root, "add-page").click();
		await o.ed.drawsDone();
		const added = o.ed.pageId;
		click(o.button);
		hit(o.item("p3"), ctrl);
		expect(picked(o)).toEqual(["p1", added, "p3"].filter((id) => id !== "p1"));
		key(o.ed, "z", ctrl);
		expect(order(o.ed)).toEqual(PAGES);
		expect(picked(o)).toEqual(["p3"]);
		key(o.ed, "z", { ...ctrl, ...shift });
		expect(order(o.ed)).toContain(added);
		expect(picked(o)).toEqual(["p3"]);
	});

	it("G01 Delete, copy and paste change nothing with pages picked", async () => {
		const o = await sorter();
		const was = json(o.ed);
		key(o.ed, "a", ctrl);
		for (const [k, more] of [["Delete", {}], ["Backspace", {}], ["d", ctrl], ["c", ctrl], ["x", ctrl], ["v", ctrl], ["b", ctrl]] as const) expect(key(o.ed, k, more), k).toBe(false);
		for (const type of ["cut", "paste"]) o.root.dispatchEvent(new Event(type, { bubbles: true, cancelable: true }));
		await wait(5);
		expect(json(o.ed)).toBe(was);
		expect(picked(o)).toEqual(PAGES);
	});

	it("G01 they stay picked in a window of its own, and when the slide is drawn late", async () => {
		const o = await sorter();
		hit(o.item("p3"), ctrl);
		await o.ed.render();
		const other = new Window().document as unknown as Document;
		other.body.appendChild(other.adoptNode(o.root));
		followWindow(o.ed);
		expect(picked(o)).toEqual(["p1", "p3"]);
	});
});
