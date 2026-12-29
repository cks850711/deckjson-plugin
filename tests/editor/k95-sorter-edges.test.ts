// @vitest-environment happy-dom
/* K94, K95: the slide sorter when its rows move by themselves. The tab gets narrower during a drag, the bar of the
 * first section is scrolled out of sight, and the first click of a double-click brings a page into sight. */
import { Window } from "happy-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { followWindow } from "../../src/editor/index";
import { click, deck, H, items, key, layOut, open, order, pointer, press, role, STEP_X, STEP_Y, TOP, W, wait, type Opened } from "./sorter-helpers";

const PAGES = ["p1", "p2", "p3", "p4", "p5", "p6", "p7"];
const on = (o: Opened) => o.root.querySelector(".dje-sorting") !== null;
const line = (o: Opened) => role(o.root, "page-drop-line");
const lineAt = (o: Opened) => [line(o).style.left, line(o).style.top].map((v) => Number.parseFloat(v));

/** Stands in for the browser's observer: it reports when a test says so. */
class FakeObserver {
	static live = new Set<FakeObserver>();
	target: Element | null = null;
	constructor(readonly run: () => void) {}
	observe(t: Element): void {
		this.target = t;
		FakeObserver.live.add(this);
	}
	disconnect(): void {
		FakeObserver.live.delete(this);
	}
}
const watching = (n: Element) => [...FakeObserver.live].filter((w) => w.target === n);
const real = window.ResizeObserver;
beforeEach(() => {
	window.ResizeObserver = FakeObserver as unknown as typeof ResizeObserver;
});
afterEach(() => {
	window.ResizeObserver = real;
	FakeObserver.live.clear();
});

function grab(o: Opened, id: string, x: number, y: number): void {
	const b = o.item(id).getBoundingClientRect();
	o.item(id).dispatchEvent(pointer("pointerdown", b.left + W / 2, b.top + H / 2));
	o.list.dispatchEvent(pointer("pointermove", x, y));
}

describe("K95 the tab gets another width during a drag", () => {
	/** Two pages in a row from now on, without sections, and the observers are told. */
	function narrow(o: Opened): void {
		vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
			const i = items(o.root).indexOf(this as HTMLElement);
			const [x, y, w, h] = this === o.list ? [0, TOP, 2 * STEP_X, 1000] : i < 0 ? [0, 0, 0, 0] : [(i % 2) * STEP_X, TOP + Math.floor(i / 2) * STEP_Y, W, H];
			return { left: x, top: y, right: x + w, bottom: y + h, width: w, height: h, x, y } as DOMRect;
		});
		for (const w of watching(o.list)) w.run();
	}

	it("K95 the line goes where the pointer is now, and the page lands on it", async () => {
		const plain = deck();
		for (const p of plain.pages) delete (p as { section?: string }).section;
		const o = await open({ deck: plain });
		click(o.button);
		layOut(o);
		grab(o, "p1", STEP_X + 150, TOP + STEP_Y + 50);
		expect(lineAt(o)).toEqual([STEP_X + W + 10 - 2, STEP_Y]); // behind p5
		narrow(o);
		expect(lineAt(o)).toEqual([STEP_X + W + 10 - 2, STEP_Y]); // the same place, now behind p4
		o.list.dispatchEvent(pointer("pointerup", STEP_X + 150, TOP + STEP_Y + 50));
		expect(order(o.ed)).toEqual(["p2", "p3", "p4", "p1", "p5", "p6", "p7"]);
	});

	it("K95 nothing is watched before and after a drag, nor in the list", async () => {
		const o = await open();
		layOut(o);
		grab(o, "p1", 20, 300);
		expect(line(o)).not.toBeNull();
		expect(watching(o.list)).toHaveLength(0);
		o.list.dispatchEvent(pointer("pointercancel", 20, 300));
		click(o.button);
		expect(watching(o.list)).toHaveLength(0);
		grab(o, "p1", 20, 300);
		expect(watching(o.list)).toHaveLength(1);
		key(o.ed, "Escape");
		expect(watching(o.list)).toHaveLength(0);
	});
});

describe("K95 the bar of the first section is out of sight", () => {
	it("K95 the line before the first page is at the upper edge of what is seen, and the page lands there", async () => {
		const d = deck();
		Object.assign(d.pages[0] as object, { section: "A" });
		const o = await open({ deck: d });
		click(o.button);
		layOut(o, 180);
		o.list.scrollTop = 50;
		/* In the left half of p1, and not so near the edge that the list scrolls. */
		grab(o, "p2", 20, 170);
		expect(lineAt(o)).toEqual([0, 50]);
		o.list.dispatchEvent(pointer("pointerup", 20, 170));
		expect(order(o.ed)).toEqual(["p2", "p1", ...PAGES.slice(2)]);
	});
});

describe("K94 a page that is only partly in sight", () => {
	/** 150 pixels are in sight: the first row, and of p4 to p6 the upper 10. */
	async function cut(): Promise<Opened> {
		const o = await open();
		click(o.button);
		layOut(o, 150);
		return o;
	}
	const whole = (o: Opened, id: string) => {
		const seen = o.list.getBoundingClientRect();
		const b = o.item(id).getBoundingClientRect();
		return b.top >= seen.top && b.bottom <= seen.bottom;
	};

	it("K94 the first click does not move the pages away from under a double-click", async () => {
		const o = await cut();
		press(o.item("p5"), STEP_X + 50, 245);
		expect(o.ed.pageId).toBe("p5");
		expect(o.list.scrollTop).toBe(0);
		await wait(200);
		press(o.item("p5"), STEP_X + 50, 245);
		await wait(350);
		expect(o.list.scrollTop).toBe(0);
		o.item("p5").dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
		expect(on(o)).toBe(false);
		expect(o.ed.pageId).toBe("p5");
		o.list.scrollTop = 0;
		await wait(600);
		expect(o.list.scrollTop).toBe(0); // nothing is left waiting
	});

	it("K94 after a single click the page comes into sight", async () => {
		const o = await cut();
		press(o.item("p5"), STEP_X + 50, 245);
		await vi.waitFor(() => expect(whole(o, "p5")).toBe(true), { timeout: 2000 });
		expect(on(o)).toBe(true);
	});

	it("K94 an arrow does not wait, and who turns the wheel meanwhile is not taken back", async () => {
		const o = await cut();
		press(o.item("p5"), STEP_X + 50, 245);
		key(o.ed, "ArrowRight");
		expect(whole(o, "p6")).toBe(true);
		o.list.scrollTop = 0;
		press(o.item("p4"), 50, 245);
		o.list.dispatchEvent(new WheelEvent("wheel", { bubbles: true }));
		await wait(600);
		expect(o.list.scrollTop).toBe(0);
	});

	it("K94 nor does a tab that goes to another window meanwhile", async () => {
		const o = await cut();
		press(o.item("p5"), STEP_X + 50, 245);
		const other = new Window().document as unknown as Document;
		other.body.appendChild(other.adoptNode(o.root));
		followWindow(o.ed);
		expect(whole(o, "p5")).toBe(true);
	});

	it("K94 in the list a click brings the page into sight at once", async () => {
		const o = await open();
		layOut(o, 150);
		press(o.item("p5"), STEP_X + 50, 245);
		expect(whole(o, "p5")).toBe(true);
	});
});
