// @vitest-environment happy-dom
/* K95: dragging a page in the slide sorter. Three pages in a row, 200 x 100 each, with 20 between them (see
 * sorter-helpers.ts):
 *
 *   100   p1 p2 p3
 *   220   the bar of section B
 *   240   p4 p5 p6
 *   360   p7 */
import { Window } from "happy-dom";
import { describe, expect, it, vi } from "vitest";
import { followWindow } from "../../src/editor/index";
import { click, double, H, items, key, layOut, open, order, pointer, press, role, STEP_X, W, wait, type Opened } from "./sorter-helpers";

const PAGES = ["p1", "p2", "p3", "p4", "p5", "p6", "p7"];
const on = (o: Opened) => o.root.querySelector(".dje-sorting") !== null;
const line = (o: Opened) => role(o.root, "page-drop-line");
/** The order as it is drawn. */
const drawn = (o: Opened) => items(o.root).map((n) => n.dataset.pageId);

async function sorter(height?: number): Promise<Opened> {
	const o = await open();
	click(o.button);
	layOut(o, height);
	return o;
}
const middle = (o: Opened, id: string): [number, number] => {
	const b = o.item(id).getBoundingClientRect();
	return [b.left + W / 2, b.top + H / 2];
};
/** Presses page `id` in its middle and moves to `x`, `y`. */
function drag(o: Opened, id: string, x: number, y: number): void {
	o.item(id).dispatchEvent(pointer("pointerdown", ...middle(o, id)));
	o.list.dispatchEvent(pointer("pointermove", x, y));
}
/** Lets go, with the click the browser sends to what is there. */
function letGo(o: Opened, x: number, y: number, on: Element = o.list): void {
	o.list.dispatchEvent(pointer("pointerup", x, y));
	click(on);
}
/** The pages with the line between them, as the numbers in the window say it. */
const place = (o: Opened) => {
	const { left, top, width, height } = line(o).style;
	return [left, top, width, height].map((v) => Number.parseFloat(v));
};

describe("K95 dragging a page in the slide sorter", () => {
	it("K95 in the same row: the line stands between the two pages, the page lands there, one undo takes it back", async () => {
		const o = await sorter();
		drag(o, "p1", STEP_X + 150, 150);
		expect(o.item("p1").classList.contains("dje-dragging")).toBe(true);
		expect(place(o)).toEqual([STEP_X + W + 10 - 2, 0, 4, H]);
		expect(order(o.ed)).toEqual(PAGES);
		letGo(o, STEP_X + 150, 150);
		expect(order(o.ed)).toEqual(["p2", "p1", "p3", "p4", "p5", "p6", "p7"]);
		expect(line(o)).toBeNull();
		key(o.ed, "z", { metaKey: true });
		expect(order(o.ed)).toEqual(PAGES);
		expect(drawn(o)).toEqual(PAGES);
		expect(o.ed.history.canUndo()).toBe(false);
		expect(on(o)).toBe(true);
	});

	it("K95 the new order is drawn at once, without waiting for the slide", async () => {
		const o = await sorter();
		drag(o, "p7", 20, 150);
		letGo(o, 20, 150);
		expect(drawn(o)).toEqual(["p7", "p1", "p2", "p3", "p4", "p5", "p6"]);
		key(o.ed, "z", { metaKey: true });
		expect(drawn(o)).toEqual(PAGES);
		key(o.ed, "z", { metaKey: true, shiftKey: true });
		expect(drawn(o)[0]).toBe("p7");
	});

	it("K95 to another row, backwards and forwards", async () => {
		const o = await sorter();
		drag(o, "p6", STEP_X + 20, 150);
		letGo(o, STEP_X + 20, 150);
		expect(order(o.ed)).toEqual(["p1", "p6", "p2", "p3", "p4", "p5", "p7"]);
		o.ed.undo();
		await o.ed.drawsDone();
		drag(o, "p1", STEP_X + 150, 290);
		letGo(o, STEP_X + 150, 290);
		expect(order(o.ed)).toEqual(["p2", "p3", "p4", "p5", "p1", "p6", "p7"]);
	});

	it("K95 on the first page of a section the line is behind that page, on the bar at the end of the section before", async () => {
		const o = await sorter();
		drag(o, "p1", 20, 290);
		expect(place(o).slice(0, 2)).toEqual([W + 10 - 2, 140]);
		letGo(o, 20, 290);
		expect(order(o.ed)).toEqual(["p2", "p3", "p4", "p1", "p5", "p6", "p7"]);
		o.ed.undo();
		await o.ed.drawsDone();
		drag(o, "p1", 20, 230);
		expect(place(o).slice(0, 2)).toEqual([2 * STEP_X + W + 10 - 2, 0]);
		letGo(o, 20, 230);
		expect(order(o.ed)).toEqual(["p2", "p3", "p1", "p4", "p5", "p6", "p7"]);
	});

	it("K95 let go over itself, or over the free space at its side, it stays and there is no undo step", async () => {
		const o = await sorter();
		for (const [id, x, y] of [["p2", STEP_X + 20, 130], ["p2", STEP_X + 190, 130], ["p7", 30, 400], ["p7", 600, 420], ["p4", 30, 300]] as const) {
			drag(o, id, x, y);
			letGo(o, x, y);
			expect(order(o.ed), id).toEqual(PAGES);
		}
		expect(o.ed.history.canUndo()).toBe(false);
	});

	it("K95 the page is not opened and not marked by the click that ends the drag, nor by a double-click that ends in one", async () => {
		const o = await sorter();
		drag(o, "p3", 20, 150);
		letGo(o, 20, 150, o.item("p1"));
		o.item("p1").dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
		expect(on(o)).toBe(true);
		expect(o.ed.pageId).toBe("p1");
		await wait(5);
		press(o.item("p2"));
		expect(o.ed.pageId).toBe("p2");
	});

	it("K95 a double-click with a hand that shakes opens the page and moves nothing", async () => {
		const o = await sorter();
		const [x, y] = middle(o, "p2");
		press(o.item("p2"), x, y);
		o.item("p2").dispatchEvent(pointer("pointerdown", x, y));
		o.list.dispatchEvent(pointer("pointermove", x + 6, y + 6));
		expect(line(o)).toBeNull();
		o.item("p2").dispatchEvent(pointer("pointerup", x + 6, y + 6));
		click(o.item("p2"));
		o.item("p2").dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
		expect(on(o)).toBe(false);
		expect(o.ed.pageId).toBe("p2");
		expect(order(o.ed)).toEqual(PAGES);
	});

	it("K95 sideways is enough to start a drag, in the list it is not", async () => {
		const o = await sorter();
		drag(o, "p1", W / 2 + 6, 150);
		expect(line(o)).not.toBeNull();
		letGo(o, W / 2 + 6, 150);
		click(o.button);
		drag(o, "p1", W / 2 + 60, 150);
		expect(line(o)).toBeNull();
		double(o.item("p1"));
	});
});

describe("K95 a drag that is broken off", () => {
	const broken = (o: Opened) => {
		expect(line(o)).toBeNull();
		expect(o.root.querySelector(".dje-dragging")).toBeNull();
		expect(order(o.ed)).toEqual(PAGES);
		expect(o.ed.history.canUndo()).toBe(false);
	};

	it("K95 Escape ends the drag and the sorter stays; the click of letting go does nothing", async () => {
		const o = await sorter();
		drag(o, "p5", 20, 150);
		expect(key(o.ed, "Escape")).toBe(true);
		broken(o);
		letGo(o, 20, 150, o.item("p2"));
		expect(on(o)).toBe(true);
		expect(o.ed.pageId).toBe("p1");
		expect(key(o.ed, "Escape")).toBe(true);
		expect(on(o)).toBe(false);
	});

	it("K95 so do undo, the button, and a move with no button down; the arrows do nothing meanwhile", async () => {
		const o = await sorter();
		drag(o, "p5", 20, 150);
		key(o.ed, "ArrowRight");
		expect(o.ed.pageId).toBe("p1");
		key(o.ed, "z", { metaKey: true });
		broken(o);
		drag(o, "p5", 20, 150);
		o.list.dispatchEvent(pointer("pointermove", 30, 150, { pointerType: "mouse", buttons: 0 }));
		broken(o);
		drag(o, "p5", 20, 150);
		click(o.button);
		broken(o);
		expect(on(o)).toBe(false);
	});

	it("K95 so do another window and closing the tab", async () => {
		const o = await sorter();
		drag(o, "p5", 20, 150);
		const other = new Window().document as unknown as Document;
		other.body.appendChild(other.adoptNode(o.root));
		followWindow(o.ed);
		broken(o);
		expect(on(o)).toBe(true);
		drag(o, "p5", 20, 150);
		o.ed.destroy();
		expect(order(o.ed)).toEqual(PAGES);
	});

	it("K95 a slide that is drawn during the drag leaves the line where it is", async () => {
		const o = await sorter();
		drag(o, "p5", 20, 150);
		const was = place(o);
		await o.ed.render();
		expect(line(o)).not.toBeNull();
		expect(place(o)).toEqual(was);
		letGo(o, 20, 150);
		expect(order(o.ed)[0]).toBe("p5");
	});
});

describe("K95 pages that are out of sight", () => {
	it("K95 near the lower edge the sorter scrolls, and the page can go where nothing was seen before", async () => {
		const o = await sorter(180);
		drag(o, "p1", 300, 275);
		await vi.waitFor(() => expect(o.list.scrollTop).toBe(180), { timeout: 4000, interval: 10 });
		expect(o.item("p7").getBoundingClientRect().bottom).toBe(280);
		await wait(40);
		expect(place(o).slice(0, 2)).toEqual([W + 10 - 2, 260]);
		letGo(o, 300, 275);
		expect(order(o.ed)).toEqual(["p2", "p3", "p4", "p5", "p6", "p7", "p1"]);
		o.ed.undo();
		expect(order(o.ed)).toEqual(PAGES);
	});

	it("K95 far below the sorter the page goes to the last row that is seen", async () => {
		const o = await sorter(180);
		drag(o, "p1", 20, 150);
		o.list.dispatchEvent(pointer("pointermove", 20, 5000));
		const [, top = 0] = place(o);
		expect(top).toBeLessThan(180);
		letGo(o, 20, 5000);
		expect(order(o.ed).indexOf("p1")).toBeLessThan(4);
	});
});
