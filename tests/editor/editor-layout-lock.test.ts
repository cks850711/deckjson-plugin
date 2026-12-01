// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { check, cleanUp, el, open, pick } from "./layout-helpers";

cleanUp();

const ev = (type: string, x: number, y: number) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1 });

/** Presses the east handle of the selection and drags it 60 px to the right. */
function dragEast(root: Element): void {
	const h = root.querySelector<HTMLElement>('[data-role="selection-box"] [data-role="handle"][data-dir="e"]');
	if (!h) throw new Error("no handle");
	h.dispatchEvent(ev("pointerdown", 10, 10));
	(root.querySelector('[data-role="slide"]') as HTMLElement).dispatchEvent(ev("pointermove", 70, 10));
}

describe("K16 the panel's lock and font sync are the ones dragging a handle uses", () => {
	it("K16 without the lock an edge handle changes the width only", async () => {
		const { root, ed } = await open();
		await pick(root, "t1");
		dragEast(root);
		expect(el(ed, "t1")).toMatchObject({ w: 360, h: 60 });
	});

	it("K16 with the lock switched on in the panel an edge handle also changes the height, and with font sync the font size", async () => {
		const { root, ed } = await open();
		await pick(root, "t1");
		await check(root, "ratio-lock", true);
		await check(root, "font-sync", true);
		dragEast(root);
		expect(el(ed, "t1")).toMatchObject({ w: 360, h: 72 });
		expect(JSON.stringify(el(ed, "t1").paras)).toContain('"sizePt":21.6');
	});
});
