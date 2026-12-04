// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { cleanUp, enter, open, press, role, tick } from "./view-helpers";
import type { EditorInstance } from "../../src/editor/index";

cleanUp();

/* The grid is 17 pixels, as the reference's cases use it: lines at 85, 102, 119 ... 493 ... 765 across,
   and the guides at the slide's centre line (640), edges and the footer zone (y = 660). */
async function grid17(zoom = 1) {
	const h = await open({ zoom });
	await press(h.root, "grid-toggle");
	await press(h.root, "grid-more");
	await enter(h.root, "grid-unit", "px");
	await enter(h.root, "grid-size", "17");
	await press(h.root, "grid-more");
	return h;
}

const ev = (type: string, [x, y]: [number, number], init: PointerEventInit = {}) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, ...init });
const boxOf = (root: Element, id: string) => Array.from(root.querySelectorAll<HTMLElement>(".el[data-id]")).find((n) => n.dataset.id === id) as HTMLElement;
const el = (ed: EditorInstance, id: string) => ed.elements().find((e) => e.id === id) as unknown as { x: number; y: number; w: number; h: number };
const slide = (root: Element) => role(root, "slide") as HTMLElement;

/** Presses an element and drags it by (dx, dy) screen pixels. */
function move(root: Element, id: string, [dx, dy]: [number, number]): void {
	boxOf(root, id).dispatchEvent(ev("pointerdown", [500, 500]));
	slide(root).dispatchEvent(ev("pointermove", [500 + dx, 500 + dy]));
}
/** Drags a handle of the selected element. */
function pull(root: Element, dir: string, [dx, dy]: [number, number]): void {
	(root.querySelector(`[data-role="selection-box"] [data-role="handle"][data-dir="${dir}"]`) as HTMLElement).dispatchEvent(ev("pointerdown", [10, 10]));
	slide(root).dispatchEvent(ev("pointermove", [10 + dx, 10 + dy]));
}

describe("K30 moving snaps the left and top edges to the grid", () => {
	it("K30 both edges snap when both are close to a line", async () => {
		const { ed, root } = await grid17();
		move(root, "t1", [3, 4]);
		expect(el(ed, "t1")).toMatchObject({ x: 102, y: 85 });
	});
	it("K30 the right and bottom edges do not snap: only the left and top do", async () => {
		const { ed, root } = await grid17();
		/* t1 is 300 by 60: left 109 is 7 from 102 and 10 from 119 (too far), right edge 409 is 2 from 408 = 24 x 17 */
		move(root, "t1", [9, -3]);
		expect(el(ed, "t1")).toMatchObject({ x: 109, y: 77 });
	});
	it("K30 only the top edge snaps when the left edge is far from a line", async () => {
		const { ed, root } = await grid17();
		move(root, "t2", [12, 5]);
		/* left 112 is 10 from 102 and 7 from 119: no snap; top 205 is 1 from 204 */
		expect(el(ed, "t2")).toMatchObject({ x: 112, y: 204 });
	});
	it("K30 the snapped position is a whole number even with a grid size that is not", async () => {
		const { ed, root } = await open();
		await press(root, "grid-toggle");
		await press(root, "grid-more");
		(root.querySelector('[data-role="grid-preset"][data-size="10"]') as HTMLElement).click();
		await press(root, "grid-more");
		move(root, "t1", [12, 0]);
		expect(Number.isInteger(el(ed, "t1").x)).toBe(true);
		expect(el(ed, "t1").x).toBe(113);
	});
	it("K30 with snapping off the drag lands exactly where it was taken", async () => {
		const { ed, root } = await grid17();
		await press(root, "grid-snap-toggle");
		move(root, "t1", [3, 4]);
		expect(el(ed, "t1")).toMatchObject({ x: 103, y: 84 });
	});
	it("K30 with the grid hidden nothing snaps, although snapping is on", async () => {
		const { ed, root } = await grid17();
		await press(root, "grid-toggle");
		move(root, "t1", [3, 4]);
		expect(el(ed, "t1")).toMatchObject({ x: 103, y: 84 });
	});
	it("K30 a grid that was never turned on does not snap", async () => {
		const { ed, root } = await open();
		move(root, "t1", [3, 4]);
		expect(el(ed, "t1")).toMatchObject({ x: 103, y: 84 });
	});
	it("K30 the arrow keys do not snap", async () => {
		const { ed, root } = await grid17();
		ed.setSelection(["t1"]);
		ed.handleKey(new KeyboardEvent("keydown", { key: "ArrowRight", cancelable: true }));
		ed.handleKey(new KeyboardEvent("keydown", { key: "ArrowDown", cancelable: true }));
		expect(el(ed, "t1")).toMatchObject({ x: 101, y: 81 });
		expect(boxOf(root, "t1")).toBeTruthy();
	});
	it("K30 shrunk to 50 percent the range is wider (12 slide pixels) and the same pull snaps; at 100 percent it does not", async () => {
		const small = await grid17(0.5);
		move(small.root, "t1", [4, 0]);
		/* 4 screen pixels are 8 slide pixels: 108 is 6 from 102, inside 12 */
		expect(el(small.ed, "t1").x).toBe(102);
		const full = await grid17();
		move(full.root, "t1", [8, 0]);
		expect(el(full.ed, "t1").x).toBe(108);
	});
	it("K30 a shape snaps like a text box", async () => {
		const { ed, root } = await grid17();
		move(root, "s1", [3, 4]);
		/* 563 is 2 from 561 = 33 x 17, 94 is 9 from 85 and 8 from 102: no snap vertically */
		expect(el(ed, "s1").x).toBe(561);
	});
	it("K30 a selection of several moves as one: the group's box snaps and the members keep their places", async () => {
		const { ed, root } = await grid17();
		ed.setSelection(["g1", "g2"]);
		move(root, "g1", [3, 4]);
		/* the group's box starts at 100, 400: 103 snaps to 102, 404 snaps to 408? 404 is 4 from 408 and 13 from 391: 408 */
		expect(el(ed, "g1")).toMatchObject({ x: 102, y: 408 });
		expect(el(ed, "g2")).toMatchObject({ x: 202, y: 428 });
	});
	it("K30 the grid is under the guides: a line near the slide's centre wins over a nearer grid line", async () => {
		const { ed, root } = await grid17();
		/* t1 is 300 wide: its centred left edge is 490; 492 is 2 from it and 1 from the grid line at 493 */
		move(root, "t1", [392, 0]);
		expect(el(ed, "t1").x).toBe(490);
	});
	it("K30 with snapping off the guides still catch", async () => {
		const { ed, root } = await grid17();
		await press(root, "grid-snap-toggle");
		move(root, "t1", [392, 0]);
		expect(el(ed, "t1").x).toBe(490);
	});
	it("K30 the zone's edge is a guide that wins too (the footer's top at 660 against the grid at 663)", async () => {
		const { ed, root } = await grid17();
		/* t1 is 60 high: its bottom touches the zone's top (660) at y = 600; 597 is 3 from that and 2 from the grid line at 595 */
		move(root, "t1", [0, 517]);
		expect(el(ed, "t1").y).toBe(600);
	});
});

describe("K30 resizing snaps every edge that moves", () => {
	it("K30 the east handle snaps the right edge", async () => {
		const { ed, root } = await grid17();
		ed.setSelection(["s1"]);
		pull(root, "e", [3, 0]);
		/* right edge 763 snaps to 765 = 45 x 17 */
		expect(el(ed, "s1")).toMatchObject({ x: 560, w: 205 });
	});
	it("K30 the south handle snaps the bottom edge", async () => {
		const { ed, root } = await grid17();
		ed.setSelection(["s1"]);
		pull(root, "s", [0, -4]);
		/* bottom 206 snaps to 204 = 12 x 17 */
		expect(el(ed, "s1")).toMatchObject({ y: 90, h: 114 });
	});
	it("K30 the west and north handles snap the left and top edge", async () => {
		const { ed, root } = await grid17();
		ed.setSelection(["s1"]);
		pull(root, "nw", [2, -2]);
		/* left 562 snaps to 561, top 88 snaps to 85 */
		expect(el(ed, "s1")).toMatchObject({ x: 561, y: 85 });
	});
	it("K30 a corner snaps both edges it moves and leaves the others", async () => {
		const { ed, root } = await grid17();
		ed.setSelection(["s1"]);
		pull(root, "se", [3, -4]);
		expect(el(ed, "s1")).toMatchObject({ x: 560, y: 90, w: 205, h: 114 });
	});
	it("K30 an edge the handle does not move stays where it was, even when it is off the grid", async () => {
		const { ed, root } = await grid17();
		ed.setSelection(["s1"]);
		pull(root, "e", [3, 5]);
		expect(el(ed, "s1")).toMatchObject({ x: 560, y: 90, h: 120 });
	});
	it("K30 with snapping off, or with the grid hidden, the edge lands exactly", async () => {
		const a = await grid17();
		await press(a.root, "grid-snap-toggle");
		a.ed.setSelection(["s1"]);
		pull(a.root, "se", [3, -4]);
		expect(el(a.ed, "s1")).toMatchObject({ w: 203, h: 116 });
		const b = await grid17();
		await press(b.root, "grid-toggle");
		b.ed.setSelection(["s1"]);
		pull(b.root, "se", [3, -4]);
		expect(el(b.ed, "s1")).toMatchObject({ w: 203, h: 116 });
	});
	it("K30 the slide's right edge and centre line win over the grid when resizing", async () => {
		const a = await grid17();
		a.ed.setSelection(["s1"]);
		pull(a.root, "e", [516, 0]);
		/* 1276 is 4 from the slide's edge at 1280; grid lines are 1275 and 1292 */
		expect(el(a.ed, "s1").w).toBe(720);
		const b = await grid17();
		b.ed.setSelection(["s1"]);
		pull(b.root, "e", [-116, 0]);
		/* 644 is 4 from the centre line at 640 and 1 from the grid line at 646? 38 x 17 = 646: 2 away */
		expect(el(b.ed, "s1").w).toBe(80);
	});
	it("K30 shrunk to 50 percent the same pull snaps; at 100 percent it does not", async () => {
		const small = await grid17(0.5);
		small.ed.setSelection(["s1"]);
		pull(small.root, "e", [-1, 0]);
		/* 1 screen pixel is 2 slide pixels: right edge 758 is 7 from 765 and 10 from 748: 12 reaches 765 only */
		expect(el(small.ed, "s1").w).toBe(205);
		const full = await grid17();
		full.ed.setSelection(["s1"]);
		pull(full.root, "e", [-2, 0]);
		expect(el(full.ed, "s1").w).toBe(198);
	});
	it("K30 the group's corner handle scales the group so that the corner lands on the grid", async () => {
		const { ed, root } = await grid17();
		ed.setSelection(["g1", "g2"]);
		(root.querySelector('[data-role="handle"][data-group][data-dir="se"]') as HTMLElement).dispatchEvent(ev("pointerdown", [10, 10]));
		slide(root).dispatchEvent(ev("pointermove", [17, 10]));
		/* the group's box is 100, 400 to 280, 460; its corner pulled 7 right is at 287, 2 from the line at 289: scale 189 / 180 */
		expect(el(ed, "g1")).toMatchObject({ x: 100, w: 84 });
		expect(el(ed, "g2")).toMatchObject({ x: 205, w: 84 });
		await tick();
	});
});
