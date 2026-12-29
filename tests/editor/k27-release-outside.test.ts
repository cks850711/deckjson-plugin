// @vitest-environment happy-dom
/* K27: a row of the layer panel is pressed and let go outside the list before the drag has begun. The press is
 * over then: neither a move without a button nor a click on another row changes the order. */
import { describe, expect, it } from "vitest";
import { cleanUp, layout, open, openPanel, order, role, rows, tick } from "./layers-helpers";

cleanUp();

const ev = (type: string, y: number, buttons: number) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: 20, clientY: y, pointerId: 1, pointerType: "mouse", button: type === "pointermove" ? -1 : 0, buttons });
const ORDER = ["a", "b", "c", "d", "g1", "g2", "h", "k", "t", "v"];

/** Presses the row of "a" (the last one) and slides out sideways. */
async function pressed() {
	const { ed, root } = await open();
	await openPanel(root);
	layout(root);
	const list = role(root, "layers-list") as HTMLElement;
	rows(root)[9]?.dispatchEvent(ev("pointerdown", 385, 1));
	list.dispatchEvent(ev("pointermove", 386, 1));
	return { ed, root, list };
}

describe("K27 a press that ends outside the list", () => {
	it.each([true, false])("K27 a click on another row after that moves nothing (let go over the slide: %s)", async (seen) => {
		const { ed, root, list } = await pressed();
		if (seen) role(root, "slide")?.dispatchEvent(ev("pointerup", 386, 0));
		list.dispatchEvent(ev("pointermove", 200, 0));
		expect(root.querySelector(".dje-layer-over-top, .dje-layer-over-bottom, .dje-layer-dragging")).toBeNull();
		rows(root)[2]?.dispatchEvent(ev("pointerdown", 175, 1));
		rows(root)[2]?.dispatchEvent(ev("pointerup", 175, 0));
		await tick();
		expect(order(ed)).toEqual(ORDER);
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K27 without capture, a drag let go over the slide moves nothing", async () => {
		const { ed, root, list } = await pressed();
		list.setPointerCapture = () => {
			throw new Error("refused");
		};
		list.dispatchEvent(ev("pointermove", 105, 1));
		expect(root.querySelector(".dje-layer-over-top")).not.toBeNull();
		role(root, "slide")?.dispatchEvent(ev("pointerup", 105, 0));
		expect(root.querySelector(".dje-layer-over-top, .dje-layer-dragging")).toBeNull();
		await tick();
		expect(order(ed)).toEqual(ORDER);
	});

	it("K27 sliding out and back with the button held still drags the row", async () => {
		const { ed, root, list } = await pressed();
		role(root, "slide")?.dispatchEvent(ev("pointermove", 386, 1));
		list.dispatchEvent(ev("pointermove", 105, 1));
		list.dispatchEvent(ev("pointerup", 105, 0));
		await tick();
		expect(order(ed)).toEqual([...ORDER.slice(1), "a"]);
	});
});
