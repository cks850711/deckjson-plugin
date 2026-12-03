// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { cleanUp, el, open, pick, press, role, tab, tick } from "./layout-helpers";

cleanUp();

/* tb1 is a 3 x 3 table at (100, 300), every column 100 wide and every row 30 tall. happy-dom has no
   layout, so the handles follow the model's row heights; the test slide sits at the page origin, so
   client coordinates equal slide ones. */
const BOX = '[data-role="selection-box"]';
const all = (root: Element, r: string): HTMLElement[] => Array.from(root.querySelectorAll<HTMLElement>(`${BOX} [data-role="${r}"]`));
const grip = (root: Element, r: string, i: number): HTMLElement => {
	const n = all(root, r).find((x) => x.dataset.index === String(i));
	if (!n) throw new Error(`no ${r} ${String(i)}`);
	return n;
};
const ev = (type: string, [x, y]: [number, number]) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1 });
const slideOf = (root: Element) => root.querySelector('[data-role="slide"]') as HTMLElement;
const sizes = (ed: Parameters<typeof el>[0], key: "colW" | "rowH"): number[] => el(ed, "tb1")[key] as number[];

/** Presses a handle, moves the pointer by (dx, dy) in the given steps and lets go. */
async function pull(root: Element, handle: HTMLElement, dx: number, dy: number, steps = 1): Promise<void> {
	handle.dispatchEvent(ev("pointerdown", [0, 0]));
	for (let s = 1; s <= steps; s++) slideOf(root).dispatchEvent(ev("pointermove", [(dx * s) / steps, (dy * s) / steps]));
	slideOf(root).dispatchEvent(ev("pointerup", [dx, dy]));
	await tick();
	await tick();
}

/** Presses and releases a grey area, then the click that follows, as a mouse does. */
async function kick(area: HTMLElement): Promise<void> {
	area.dispatchEvent(ev("pointerdown", [150, 290]));
	area.dispatchEvent(ev("pointerup", [150, 290]));
	area.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
	await tick();
}

describe("K19 the handles of a selected table", () => {
	it("K19 a selected table has a width handle per column, a height handle per row and a delete area for each, inside the selection box", async () => {
		const { root } = await open();
		expect(all(root, "table-col-handle")).toHaveLength(0);
		await pick(root, "tb1");
		for (const r of ["table-col-handle", "table-row-handle", "table-col-delete", "table-row-delete"]) {
			expect(all(root, r).map((n) => n.dataset.index)).toEqual(["0", "1", "2"]);
		}
		/* Not the role "handle": that one belongs to the eight resize handles. */
		expect(all(root, "handle").map((n) => n.dataset.dir).sort()).toEqual(["e", "n", "ne", "nw", "s", "se", "sw", "w"]);
	});

	it("K19 the handles sit on the right edge of each column and the bottom edge of each row, the delete areas between them", async () => {
		const { root } = await open();
		await pick(root, "tb1");
		expect(all(root, "table-col-handle").map((n) => n.style.left)).toEqual(["100px", "200px", "300px"]);
		expect(all(root, "table-row-handle").map((n) => n.style.top)).toEqual(["30px", "60px", "90px"]);
		expect(all(root, "table-col-delete").map((n) => [n.style.left, n.style.width])).toEqual([["6px", "88px"], ["106px", "88px"], ["206px", "88px"]]);
		expect(all(root, "table-row-delete").map((n) => [n.style.top, n.style.height])).toEqual([["5px", "20px"], ["35px", "20px"], ["65px", "20px"]]);
	});

	it("K19 other elements have none of these handles", async () => {
		const { root } = await open();
		await pick(root, "s1");
		expect(all(root, "table-col-handle")).toHaveLength(0);
		expect(all(root, "table-row-delete")).toHaveLength(0);
	});

	it("K19 a table with one column has no column delete areas, one with one row no row delete areas", async () => {
		const { ed, root } = await open();
		await pick(root, "tb1");
		for (const i of [1, 1]) {
			await kick(grip(root, "table-col-delete", i));
		}
		expect(sizes(ed, "colW")).toEqual([100]);
		expect(all(root, "table-col-delete")).toHaveLength(0);
		expect(all(root, "table-col-handle")).toHaveLength(1);
		expect(all(root, "table-row-delete")).toHaveLength(3);
	});
});

describe("K19 dragging a width or height handle", () => {
	it("K19 dragging a column handle changes only that column", async () => {
		const { ed, root } = await open();
		await pick(root, "tb1");
		await pull(root, grip(root, "table-col-handle", 1), 40, 0);
		expect(sizes(ed, "colW")).toEqual([100, 140, 100]);
		expect(sizes(ed, "rowH")).toEqual([30, 30, 30]);
		await pull(root, grip(root, "table-col-handle", 0), -30, 0);
		expect(sizes(ed, "colW")).toEqual([70, 140, 100]);
	});

	it("K19 dragging a row handle changes only that row", async () => {
		const { ed, root } = await open();
		await pick(root, "tb1");
		await pull(root, grip(root, "table-row-handle", 1), 0, 25);
		expect(sizes(ed, "rowH")).toEqual([30, 55, 30]);
		expect(sizes(ed, "colW")).toEqual([100, 100, 100]);
	});

	it("K19 a column stops at 16 px and a row at 12 px", async () => {
		const { ed, root } = await open();
		await pick(root, "tb1");
		await pull(root, grip(root, "table-col-handle", 1), -500, 0);
		await pull(root, grip(root, "table-row-handle", 1), 0, -500);
		expect(sizes(ed, "colW")).toEqual([100, 16, 100]);
		expect(sizes(ed, "rowH")).toEqual([30, 12, 30]);
	});

	it("K19 a whole drag is one undo step, however many moves it had", async () => {
		const { ed, root } = await open();
		await pick(root, "tb1");
		await pull(root, grip(root, "table-col-handle", 1), 40, 0, 5);
		expect(sizes(ed, "colW")).toEqual([100, 140, 100]);
		ed.undo();
		await tick();
		expect(sizes(ed, "colW")).toEqual([100, 100, 100]);
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K19 pressing a handle and letting go without moving changes nothing and leaves no undo step", async () => {
		const { ed, root } = await open();
		await pick(root, "tb1");
		await pull(root, grip(root, "table-col-handle", 1), 0, 0, 0);
		expect(sizes(ed, "colW")).toEqual([100, 100, 100]);
		expect(ed.history.canUndo()).toBe(false);
		expect(ed.selIds).toEqual(["tb1"]);
	});

	it("K19 the right edge of a column sticks to the centre line of the slide within 6 px", async () => {
		const { ed, root } = await open();
		await pick(root, "tb1");
		/* The last column's right edge is at 400; the centre line is at 640, so 240 away: set up a wide table first. */
		await pull(root, grip(root, "table-col-handle", 2), 236, 0);
		expect(sizes(ed, "colW")).toEqual([100, 100, 340]);
		await pull(root, grip(root, "table-col-handle", 2), -10, 0);
		expect(sizes(ed, "colW")).toEqual([100, 100, 330]);
	});

	it("K19 the handles are drawn again where the columns and rows now are", async () => {
		const { root } = await open();
		await pick(root, "tb1");
		await pull(root, grip(root, "table-col-handle", 0), 40, 0);
		expect(all(root, "table-col-handle").map((n) => n.style.left)).toEqual(["140px", "240px", "340px"]);
		expect(all(root, "table-col-delete")[0]?.style.width).toBe("128px");
	});
});

describe("K19 deleting with the grey areas", () => {
	it("K19 clicking a column's grey area deletes that column and keeps the other widths", async () => {
		const { ed, root } = await open();
		await pick(root, "tb1");
		await pull(root, grip(root, "table-col-handle", 0), 20, 0);
		await kick(grip(root, "table-col-delete", 1));
		expect(sizes(ed, "colW")).toEqual([120, 100]);
		expect(ed.selIds).toEqual(["tb1"]);
		expect(all(root, "table-col-handle")).toHaveLength(2);
	});

	it("K19 clicking a row's grey area deletes that row, and one undo brings it back", async () => {
		const { ed, root } = await open();
		await pick(root, "tb1");
		await kick(grip(root, "table-row-delete", 0));
		expect(sizes(ed, "rowH")).toEqual([30, 30]);
		expect((el(ed, "tb1").cells as { text: string }[][]).map((r) => r[0]?.text)).toEqual(["10", "20"]);
		ed.undo();
		await tick();
		expect(sizes(ed, "rowH")).toEqual([30, 30, 30]);
	});

	it("K19 pressing a grey area does not start a marquee or change the selection", async () => {
		const { ed, root } = await open();
		await pick(root, "tb1");
		const area = grip(root, "table-col-delete", 1);
		area.dispatchEvent(ev("pointerdown", [150, 290]));
		area.dispatchEvent(ev("pointerup", [150, 290]));
		expect(ed.selIds).toEqual(["tb1"]);
		expect(ed.drag).toBeNull();
	});
});

describe("K19 the table panel", () => {
	it("K19 a table has a layout tab and a table tab (K20 adds a cells tab)", async () => {
		const { root } = await open();
		await pick(root, "tb1");
		expect(Array.from(root.querySelectorAll<HTMLElement>('[data-role="prop-tab"]')).map((n) => n.dataset.tab)).toEqual(["layout", "structure", "cells"]);
	});

	it("K19 plus column and plus row add a column and a row like the last one, each as one undo step", async () => {
		const { ed, root } = await open();
		await pick(root, "tb1");
		await tab(root, "structure");
		await press(root, "table-add-col");
		expect(sizes(ed, "colW")).toEqual([100, 100, 100, 100]);
		expect((el(ed, "tb1").cells as unknown[][]).map((r) => r.length)).toEqual([4, 4, 4]);
		await press(root, "table-add-row");
		expect(sizes(ed, "rowH")).toEqual([30, 30, 30, 30]);
		expect(all(root, "table-col-handle")).toHaveLength(4);
		expect(all(root, "table-row-handle")).toHaveLength(4);
		ed.undo();
		await tick();
		expect(sizes(ed, "rowH")).toEqual([30, 30, 30]);
		expect(sizes(ed, "colW")).toEqual([100, 100, 100, 100]);
		ed.undo();
		await tick();
		expect(sizes(ed, "colW")).toEqual([100, 100, 100]);
	});

	it("K19 the buttons are on the table tab, not on the layout tab, and fit rows is on the layout tab", async () => {
		const { root } = await open();
		await pick(root, "tb1");
		expect(role(root, "table-add-col")).toBeNull();
		expect(role(root, "table-fit-rows")).not.toBeNull();
		await tab(root, "structure");
		expect(role(root, "table-add-col")).not.toBeNull();
		expect(role(root, "table-add-row")).not.toBeNull();
		expect(role(root, "table-fit-rows")).toBeNull();
	});
});

/* In happy-dom nothing has a height. A row that is drawn at 1 px is the one being measured for
   "fit rows": it gets the height its content would need; everything else stays 0. */
function fakeContentHeights(heights: number[]): () => void {
	const proto = HTMLTableRowElement.prototype;
	Object.defineProperty(proto, "offsetHeight", {
		configurable: true,
		get(this: HTMLTableRowElement) {
			return this.style.height === "1px" ? (heights[Array.from(this.parentElement?.children ?? []).indexOf(this)] ?? 0) : 0;
		},
	});
	return () => void delete (proto as { offsetHeight?: number }).offsetHeight;
}

describe("K19 fitting the rows to their content", () => {
	let restore = (): void => undefined;
	afterEach(() => restore());

	it("K19 every row becomes its content's height plus 10 px, shorter or taller than before", async () => {
		restore = fakeContentHeights([14, 50, 1]);
		const { ed, root } = await open();
		await pick(root, "tb1");
		await press(root, "table-fit-rows");
		await tick();
		expect(sizes(ed, "rowH")).toEqual([24, 60, 12]);
	});

	it("K19 fitting twice adds only one undo step", async () => {
		restore = fakeContentHeights([14, 50, 20]);
		const { ed, root } = await open();
		await pick(root, "tb1");
		await press(root, "table-fit-rows");
		await tick();
		await press(root, "table-fit-rows");
		await tick();
		expect(sizes(ed, "rowH")).toEqual([24, 60, 30]);
		ed.undo();
		await tick();
		expect(sizes(ed, "rowH")).toEqual([30, 30, 30]);
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K19 rows that already fit leave no undo step", async () => {
		restore = fakeContentHeights([20, 20, 20]);
		const { ed, root } = await open();
		await pick(root, "tb1");
		await press(root, "table-fit-rows");
		await tick();
		expect(sizes(ed, "rowH")).toEqual([30, 30, 30]);
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K19 measuring leaves nothing behind on the slide", async () => {
		restore = fakeContentHeights([14, 50, 20]);
		const { root } = await open();
		await pick(root, "tb1");
		const before = root.querySelectorAll(".el").length;
		await press(root, "table-fit-rows");
		await tick();
		expect(root.querySelectorAll(".el").length).toBe(before);
		expect(root.querySelectorAll(".measuring")).toHaveLength(0);
	});
});
