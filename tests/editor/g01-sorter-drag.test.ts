// @vitest-environment happy-dom
/* G01: dragging several picked pages of the slide sorter together. Three pages in a row (see sorter-helpers.ts):
 *
 *   100   p1 p2 p3
 *   220   the bar of section B
 *   240   p4 p5 p6
 *   360   p7 */
import { Window } from "happy-dom";
import { describe, expect, it, vi } from "vitest";
import { followWindow } from "../../src/editor/index";
import { click, H, items, json, key, layOut, open, order, pointer, role, STEP_X, W, wait, type Opened } from "./sorter-helpers";

const PAGES = ["p1", "p2", "p3", "p4", "p5", "p6", "p7"];
const ctrl = { ctrlKey: true };
const line = (o: Opened) => role(o.root, "page-drop-line");
const label = (o: Opened) => role(o.root, "page-drag-count");
const having = (o: Opened, cls: string) => items(o.root).filter((n) => n.classList.contains(cls)).map((n) => n.dataset.pageId);

async function sorter(ids: string[] = [], height?: number, lang: "zh" | "en" = "zh"): Promise<Opened> {
	const o = await open({ lang });
	click(o.button);
	layOut(o, height);
	pick(o, ids);
	return o;
}
/** Picks exactly `ids`. */
function pick(o: Opened, ids: string[]): void {
	if (!ids.length) return;
	press(o, ids[0] as string);
	for (const id of ids.slice(1)) press(o, id, ctrl);
}
function press(o: Opened, id: string, more: MouseEventInit = {}): void {
	const at = middle(o, id);
	o.item(id).dispatchEvent(pointer("pointerdown", ...at, more));
	o.item(id).dispatchEvent(pointer("pointerup", ...at, more));
	o.item(id).dispatchEvent(new MouseEvent("click", { bubbles: true, ...more }));
}
function middle(o: Opened, id: string): [number, number] {
	const b = o.item(id).getBoundingClientRect();
	return [b.left + W / 2, b.top + H / 2];
}
function drag(o: Opened, id: string, x: number, y: number, more: PointerEventInit = {}): void {
	o.item(id).dispatchEvent(pointer("pointerdown", ...middle(o, id), more));
	o.list.dispatchEvent(pointer("pointermove", x, y, more));
}
async function letGo(o: Opened, x: number, y: number): Promise<void> {
	o.list.dispatchEvent(pointer("pointerup", x, y));
	click(o.list);
	await wait(1);
}

describe("G01 dragging several pages in the slide sorter", () => {
	it("G01 the picked pages go together to the line, in their order, and one undo takes them back", async () => {
		const o = await sorter(["p6", "p2", "p3"]);
		const was = json(o.ed);
		drag(o, "p3", STEP_X + 150, 290);
		expect(having(o, "dje-dragging")).toEqual(["p2", "p3", "p6"]);
		expect(label(o).textContent).toBe("3 頁");
		expect([line(o).style.left, line(o).style.top]).toEqual([`${String(STEP_X + W + 10 - 2)}px`, "140px"]);
		await letGo(o, STEP_X + 150, 290);
		expect(order(o.ed)).toEqual(["p1", "p4", "p5", "p2", "p3", "p6", "p7"]);
		expect(items(o.root).map((n) => n.dataset.pageId)).toEqual(order(o.ed));
		expect(having(o, "dje-picked")).toEqual(["p2", "p3", "p6"]);
		expect([label(o), line(o)]).toEqual([null, null]);
		expect(having(o, "dje-dragging")).toEqual([]);
		key(o.ed, "z", ctrl);
		expect(json(o.ed)).toBe(was);
		expect(o.ed.history.canUndo()).toBe(false);
		key(o.ed, "z", { ...ctrl, shiftKey: true });
		expect(order(o.ed)).toEqual(["p1", "p4", "p5", "p2", "p3", "p6", "p7"]);
	});

	it("G01 a page that is not picked goes alone, and the others are let go of", async () => {
		const o = await sorter(["p2", "p3"]);
		drag(o, "p7", 20, 150);
		expect(having(o, "dje-dragging")).toEqual(["p7"]);
		expect(having(o, "dje-picked")).toEqual([]);
		expect(label(o)).toBeNull();
		await letGo(o, 20, 150);
		expect(order(o.ed)).toEqual(["p7", "p1", "p2", "p3", "p4", "p5", "p6"]);
	});

	it("G01 let go at their own place there is no undo step; all pages have only one place", async () => {
		const o = await sorter(["p4", "p5"]);
		for (const [x, y] of [[20, 230], [150, 290], [STEP_X + 150, 290]] as const) {
			drag(o, "p5", x, y);
			await letGo(o, x, y);
			expect(order(o.ed)).toEqual(PAGES);
		}
		key(o.ed, "a", ctrl);
		drag(o, "p2", 20, 400);
		expect(label(o).textContent).toBe("7 頁");
		await letGo(o, 20, 400);
		expect(order(o.ed)).toEqual(PAGES);
		expect(o.ed.history.canUndo()).toBe(false);
	});

	it("G01 the first page of a section takes the name along; there is no place between a bar and its page", async () => {
		const o = await sorter(["p1", "p4"]);
		drag(o, "p4", 20, 400);
		await letGo(o, 20, 400);
		expect(order(o.ed)).toEqual(["p2", "p3", "p5", "p6", "p1", "p4", "p7"]);
		expect(o.ed.deck.pages.map((p) => p.section ?? "").join("")).toBe("B");
		expect(o.ed.deck.pages.find((p) => p.section)?.id).toBe("p4");
		key(o.ed, "z", ctrl);
		pick(o, ["p1", "p2"]);
		drag(o, "p2", 20, 290);
		await letGo(o, 20, 290);
		expect(order(o.ed)).toEqual(["p3", "p4", "p1", "p2", "p5", "p6", "p7"]);
	});

	it("G01 with a key held it takes more than a shaking hand, and a drag like that moves them too", async () => {
		const o = await sorter(["p1", "p2"]);
		const [x, y] = middle(o, "p3");
		drag(o, "p3", x + 7, y + 7, ctrl);
		expect(line(o)).toBeNull();
		o.item("p3").dispatchEvent(pointer("pointerup", x + 7, y + 7, ctrl));
		o.item("p3").dispatchEvent(new MouseEvent("click", { bubbles: true, ...ctrl }));
		expect(having(o, "dje-picked")).toEqual(["p1", "p2", "p3"]);
		drag(o, "p3", 20, 400, { shiftKey: true });
		await letGo(o, 20, 400);
		expect(order(o.ed)).toEqual(["p4", "p5", "p6", "p1", "p2", "p3", "p7"]);
	});

	it("G01 the count in English, in the singular never; one picked page has none", async () => {
		const o = await sorter(["p2", "p3"], undefined, "en");
		drag(o, "p2", 20, 400);
		expect(label(o).textContent).toBe("2 slides");
		key(o.ed, "Escape");
		press(o, "p3", ctrl);
		press(o, "p1");
		press(o, "p3", ctrl);
		press(o, "p1", ctrl);
		expect(having(o, "dje-picked")).toEqual(["p3"]);
		drag(o, "p3", 20, 400);
		expect(label(o)).toBeNull();
		await letGo(o, 20, 400);
		expect(order(o.ed)).toEqual(["p1", "p2", "p4", "p5", "p6", "p3", "p7"]);
	});

	it("G01 at random: no page, no section name is lost, and one undo brings back everything", async () => {
		const o = await sorter();
		let seed = 7;
		const n = (below: number): number => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) % below;
		o.ed.deck.pages.forEach((p, i) => (i % 2 ? (p.section = `S${String(i)}`) : delete p.section));
		o.ed.pagesState.sorter.draw();
		const was = json(o.ed);
		const sorted = (s: string[]) => [...s].sort();
		let moved = 0;
		for (let round = 0; round < 60; round++) {
			const ids = PAGES.filter(() => n(2));
			if (!ids.length) continue;
			pick(o, ids);
			const from = ids[n(ids.length)] as string;
			const x = n(3 * STEP_X);
			const y = 100 + n(700);
			drag(o, from, x, y);
			await letGo(o, x, y);
			expect(order(o.ed).filter((id) => ids.includes(id))).toEqual(ids);
			expect(sorted(o.ed.deck.pages.map((p) => JSON.stringify(p)))).toEqual(sorted((JSON.parse(was) as { pages: unknown[] }).pages.map((p) => JSON.stringify(p))));
			if (order(o.ed).join() !== PAGES.join()) {
				moved++;
				key(o.ed, "z", ctrl);
			}
			expect(json(o.ed)).toBe(was);
			expect(o.ed.history.canUndo()).toBe(false);
		}
		expect(moved).toBeGreaterThan(20);
	}, 20000);
});

describe("G01 a drag of several pages that is broken off", () => {
	const broken = (o: Opened, picked = ["p2", "p3"]) => {
		expect([line(o), label(o)]).toEqual([null, null]);
		expect(having(o, "dje-dragging")).toEqual([]);
		expect(order(o.ed)).toEqual(PAGES);
		expect(having(o, "dje-picked")).toEqual(picked);
		expect(o.ed.history.canUndo()).toBe(false);
	};

	it("G01 Escape ends the drag, then lets go of the pages, then leaves", async () => {
		const o = await sorter(["p2", "p3"]);
		drag(o, "p2", 20, 400);
		key(o.ed, "Escape");
		broken(o);
		key(o.ed, "Escape", { repeat: true });
		await letGo(o, 20, 400);
		broken(o);
		key(o.ed, "Escape");
		broken(o, []);
		expect(o.root.querySelector(".dje-sorting")).not.toBeNull();
		key(o.ed, "Escape");
		expect(o.root.querySelector(".dje-sorting")).toBeNull();
	});

	it("G01 so do undo, a lost pointer, another window and closing; keys do nothing to the pages meanwhile", async () => {
		const o = await sorter(["p2", "p3"]);
		drag(o, "p2", 20, 400);
		key(o.ed, "a", ctrl);
		key(o.ed, "ArrowRight");
		expect(having(o, "dje-picked")).toEqual(["p2", "p3"]);
		key(o.ed, "z", ctrl);
		broken(o);
		for (const type of ["pointercancel", "lostpointercapture"]) {
			drag(o, "p2", 20, 400);
			o.list.dispatchEvent(pointer(type, 20, 400));
			broken(o);
		}
		drag(o, "p2", 20, 400);
		const other = new Window().document as unknown as Document;
		other.body.appendChild(other.adoptNode(o.root));
		followWindow(o.ed);
		broken(o);
		drag(o, "p2", 20, 400);
		click(o.button);
		broken(o, []);
	});

	it("G01 with no row in sight they stay where they are", async () => {
		const o = await sorter(["p2", "p6"]);
		drag(o, "p2", 20, 400);
		/* A spy on the list would answer for the pages too: layOut() has one on all elements. */
		Object.defineProperty(o.list, "getBoundingClientRect", { value: () => ({ left: 0, top: 9000, right: 660, bottom: 9100, width: 660, height: 100 }) });
		o.list.dispatchEvent(pointer("pointermove", 20, 9050));
		expect(line(o).hidden).toBe(true);
		await letGo(o, 20, 9050);
		broken(o, ["p2", "p6"]);
	});

	it("G01 near the lower edge the sorter scrolls with them", async () => {
		const o = await sorter(["p1", "p2"], 180);
		drag(o, "p1", 300, 275);
		await vi.waitFor(() => expect(o.list.scrollTop).toBe(180), { timeout: 4000, interval: 10 });
		await wait(40);
		await letGo(o, 300, 275);
		expect(order(o.ed)).toEqual(["p3", "p4", "p5", "p6", "p7", "p1", "p2"]);
		o.ed.undo();
		expect(order(o.ed)).toEqual(PAGES);
	});

	it("G01 after a drag that was broken off, a click beside the pages lets go of them", async () => {
		const o = await sorter(["p2", "p3"]);
		drag(o, "p2", 20, 400);
		key(o.ed, "Escape");
		await letGo(o, 20, 400);
		o.list.dispatchEvent(pointer("pointerdown", 650, 450));
		o.list.dispatchEvent(pointer("pointerup", 650, 450));
		click(o.list);
		broken(o, []);
	});
});
