// @vitest-environment happy-dom
/* G03: the right mouse button in the slide sorter, on a page and on the bar of a section. Typing the name of a section
 * there is g03-sorter-rename.test.ts. */
import { describe, expect, it, vi } from "vitest";
import { Window } from "happy-dom";
import { followWindow } from "../../src/editor/index";
import { commands, menu, need, rightClick } from "./menu-helpers";
import { click, deck, double, items, json, key, open, pointer, press, role, wait, type Opened } from "./sorter-helpers";

const ctrl = { ctrlKey: true };
const on = (o: Opened) => o.root.querySelector(".dje-sorting") !== null;
const picked = (o: Opened) => items(o.root).filter((n) => n.classList.contains("dje-picked")).map((n) => n.dataset.pageId);
const skipped = (o: Opened) => o.ed.deck.pages.filter((p) => p.skip).map((p) => p.id);
const labelled = (o: Opened) => items(o.root).filter((n) => n.querySelector('[data-role="skip-label"]')).map((n) => n.dataset.pageId);
const sections = (o: Opened) => o.ed.deck.pages.map((p) => `${p.section ? `[${p.section}]` : ""}${p.id.slice(1)}`).join("");
const bars = (o: Opened) => Array.from(o.root.querySelectorAll<HTMLElement>('[data-role="section-bar"]'));
const label = (o: Opened, name: string) => need(o.root, `menu-${name}`).textContent;
const choose = (o: Opened, name: string) => click(need(o.root, `menu-${name}`));
const pick = (o: Opened, ...ids: string[]) => {
	for (const id of ids) o.item(id).dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...ctrl }));
};
async function sorter(lang: "zh" | "en" = "zh"): Promise<Opened> {
	const o = await open({ lang });
	click(o.button);
	await o.ed.drawsDone();
	return o;
}

describe("G03 the menu of a page in the slide sorter", () => {
	it("G03 on a page that is not picked the page is marked, the others are let go of, and the menu is for it", async () => {
		const o = await sorter();
		pick(o, "p2", "p3");
		expect(rightClick(o.item("p5")).defaultPrevented).toBe(true);
		expect([o.ed.pageId, picked(o)]).toEqual(["p5", []]);
		expect(commands(o.root)).toEqual(["skip", "section-start"]);
		expect([label(o, "skip"), label(o, "section-start")]).toEqual(["不放映", "從這頁開始新章節"]);
		await o.ed.drawsDone();
		await wait(600); // longer than a second click could take: the page is not scrolled away under the menu
		expect(menu(o.root)).not.toBeNull();
		expect(o.ed.history.canUndo()).toBe(false);
	});

	it("G03 hides one page in the slide show and shows it again, one undo step each, with the mark at once", async () => {
		const o = await sorter();
		const was = json(o.ed);
		rightClick(o.item("p3"));
		choose(o, "skip");
		expect([skipped(o), labelled(o), menu(o.root), on(o)]).toEqual([["p3"], ["p3"], null, true]);
		rightClick(o.item("p3"));
		expect(label(o, "skip")).toBe("恢復放映");
		choose(o, "skip");
		expect([json(o.ed), labelled(o)]).toEqual([was, []]);
		key(o.ed, "z", { metaKey: true });
		expect([skipped(o), labelled(o)]).toEqual([["p3"], ["p3"]]);
		key(o.ed, "z", { metaKey: true });
		expect([json(o.ed), o.ed.history.canUndo()]).toEqual([was, false]);
	});

	it("G03 on one of several picked pages it is for all of them; only when all are hidden does it show them", async () => {
		const o = await sorter();
		rightClick(o.item("p4"));
		choose(o, "skip");
		const was = json(o.ed);
		press(o.item("p2"));
		pick(o, "p4", "p6");
		rightClick(o.item("p6"));
		expect([picked(o), o.ed.pageId]).toEqual([["p2", "p4", "p6"], "p2"]);
		expect(label(o, "skip")).toBe("不放映這 3 頁");
		choose(o, "skip");
		expect([skipped(o), labelled(o), picked(o)]).toEqual([["p2", "p4", "p6"], ["p2", "p4", "p6"], ["p2", "p4", "p6"]]);
		key(o.ed, "z", { metaKey: true });
		expect(json(o.ed)).toBe(was);
		key(o.ed, "z", { metaKey: true, shiftKey: true });
		rightClick(o.item("p2"));
		expect(label(o, "skip")).toBe("恢復放映這 3 頁");
		choose(o, "skip");
		expect(skipped(o)).toEqual([]);
	});

	it("G03 with several pages no section can be started, and the menu says why", async () => {
		const o = await sorter();
		pick(o, "p3", "p4");
		rightClick(o.item("p4"));
		expect(commands(o.root)).toEqual(["skip", "-section-start"]);
		expect(label(o, "section-start")).toBe("從這頁開始新章節（一次只能選一頁）");
		const was = json(o.ed);
		choose(o, "section-start");
		expect(json(o.ed)).toBe(was);
	});

	it("G03 a page a section starts on offers to end the section: its pages join the one before", async () => {
		const o = await sorter();
		rightClick(o.item("p4"));
		expect(commands(o.root)).toEqual(["skip", "section-end"]);
		choose(o, "section-end");
		expect([sections(o), bars(o)]).toEqual(["1234567", []]);
		key(o.ed, "z", { metaKey: true });
		expect([sections(o), bars(o).length]).toEqual(["123[B]4567", 1]);
	});

	it("G03 the property panel shows the same after going back to the slide", async () => {
		const o = await sorter();
		rightClick(o.item("p5"));
		choose(o, "skip");
		key(o.ed, "Enter");
		await o.ed.drawsDone();
		expect([on(o), role<HTMLInputElement>(o.root, "page-skip").checked]).toEqual([false, true]);
	});

	it("G03 in English the command and the mark on the page are different words", async () => {
		const o = await sorter("en");
		rightClick(o.item("p2"));
		expect([label(o, "skip"), label(o, "section-start")]).toEqual(["Hide in slide show", "Start a new section here"]);
		choose(o, "skip");
		expect(role(o.item("p2"), "skip-label").textContent).toBe("Hidden");
		pick(o, "p3");
		rightClick(o.item("p3"));
		expect([label(o, "skip"), label(o, "section-start")]).toEqual(["Hide these 2 slides in slide show", "Start a new section here (select one slide only)"]);
	});
});

describe("G03 the menu of a section bar", () => {
	it("G03 hides all pages of the section, and shows them again", async () => {
		const o = await sorter();
		rightClick(bars(o)[0] as HTMLElement);
		expect(commands(o.root)).toEqual(["section-rename", "section-skip", "section-end"]);
		expect([label(o, "section-rename"), label(o, "section-skip"), label(o, "section-end")]).toEqual(["重新命名", "不放映這一章", "取消這個章節"]);
		choose(o, "section-skip");
		expect([skipped(o), labelled(o)]).toEqual([["p4", "p5", "p6", "p7"], ["p4", "p5", "p6", "p7"]]);
		rightClick(bars(o)[0] as HTMLElement);
		expect(label(o, "section-skip")).toBe("恢復放映這一章");
		choose(o, "section-skip");
		expect(skipped(o)).toEqual([]);
		key(o.ed, "z", { metaKey: true });
		expect(skipped(o)).toHaveLength(4);
	});

	it("G03 ends the section, and neither the marked page nor the picked ones change by the press", async () => {
		const o = await sorter();
		pick(o, "p3");
		rightClick(bars(o)[0] as HTMLElement);
		expect([o.ed.pageId, picked(o)]).toEqual(["p1", ["p1", "p3"]]);
		choose(o, "section-end");
		expect(sections(o)).toBe("1234567");
	});
});

describe("G03 when there is a menu, and when it closes", () => {
	it("G03 none beside the pages, on the page list, or during a drag", async () => {
		const o = await sorter();
		expect(rightClick(o.list).defaultPrevented).toBe(true);
		expect(menu(o.root)).toBeNull();
		o.item("p2").dispatchEvent(pointer("pointerdown", 0, 0));
		o.list.dispatchEvent(pointer("pointermove", 50, 50));
		o.item("p3").dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 }));
		expect([menu(o.root), o.ed.pageId]).toEqual([null, "p1"]);
		o.list.dispatchEvent(pointer("pointercancel", 50, 50));
		click(o.button);
		expect(rightClick(o.item("p3")).defaultPrevented).toBe(false);
		expect([menu(o.root), o.ed.pageId]).toEqual([null, "p1"]);
	});

	it("G03 Ctrl+click on a Mac opens it, and the click after it changes nothing", async () => {
		const o = await sorter();
		vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)");
		const n = o.item("p3");
		n.dispatchEvent(pointer("pointerdown", 5, 5, ctrl));
		n.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 0, ...ctrl }));
		n.dispatchEvent(pointer("pointerup", 5, 5, ctrl));
		n.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...ctrl }));
		expect([commands(o.root).length, o.ed.pageId, o.ed.pagesState.drag]).toEqual([2, "p3", null]);
	});

	it("G03 Escape closes only the menu; the arrows go through it and Enter takes the command", async () => {
		const o = await sorter();
		pick(o, "p3", "p5");
		rightClick(o.item("p5"));
		expect(key(o.ed, "Escape")).toBe(true);
		expect([menu(o.root), on(o), picked(o)]).toEqual([null, true, ["p1", "p3", "p5"]]);
		expect(document.activeElement).toBe(o.list);
		rightClick(o.item("p6"));
		key(o.ed, "ArrowDown");
		key(o.ed, "ArrowDown");
		key(o.ed, "ArrowDown");
		expect((document.activeElement as HTMLElement).dataset.role).toBe("menu-skip");
		key(o.ed, "Enter");
		expect([skipped(o), on(o), o.ed.pageId]).toEqual([["p6"], true, "p6"]);
	});

	const CLOSES: [string, (o: Opened) => void][] = [
		["a press on another page", (o) => void o.item("p7").dispatchEvent(pointer("pointerdown", 0, 0))],
		["the wheel", (o) => void o.list.dispatchEvent(new WheelEvent("wheel", { bubbles: true, deltaY: 10 }))],
		["scrolling the pages", (o) => void o.list.dispatchEvent(new Event("scroll"))],
		["leaving the sorter", (o) => click(o.button)],
		["the focus going elsewhere", () => (document.activeElement as HTMLElement).blur()],
		["another window", (o) => {
			const other = new Window();
			(other.document as unknown as Document).body.appendChild(o.root);
			followWindow(o.ed);
		}],
	];
	it.each(CLOSES)("G03 %s closes it", async (_name, run) => {
		const o = await sorter();
		rightClick(o.item("p3"));
		expect(menu(o.root)).not.toBeNull();
		run(o);
		expect(menu(o.root)).toBeNull();
	});

	it("G03 a page that changes under it closes it: what it says would no longer be so", async () => {
		const o = await sorter();
		rightClick(o.item("p3"));
		(o.ed.deck.pages[2] as { skip?: true }).skip = true;
		await o.ed.render();
		expect(menu(o.root)).toBeNull();
	});

	it("G03 a double-click still opens the page, and the menu of the slide is as before", async () => {
		const o = await sorter();
		double(o.item("p1"));
		expect(on(o)).toBe(false);
		rightClick(role(o.root, "slide").querySelector('[data-id="s1"]') as Element);
		expect(commands(o.root)).toContain("delete");
	});
});

it("G03 the deck of these tests starts as expected", () => {
	expect(deck().pages[3]?.section).toBe("B");
});
