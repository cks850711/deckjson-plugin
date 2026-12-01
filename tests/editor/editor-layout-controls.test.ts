// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { cleanUp, deck, el, enter, open, order, pick, press, role, slide, tick, value } from "./layout-helpers";

cleanUp();

describe("K16 angle, flip, opacity and order", () => {
	it("K16 an angle typed is held to 0 up to 360 and the field shows it", async () => {
		const { root, ed } = await open();
		await pick(root, "s1");
		await enter(root, "rotation", "45");
		expect(el(ed, "s1").rot).toBe(45);
		await enter(root, "rotation", "-30");
		expect(el(ed, "s1").rot).toBe(330);
		await enter(root, "rotation", "400");
		expect(el(ed, "s1").rot).toBe(40);
		expect(value(root, "rotation")).toBe("40");
	});

	it("K16 the 90 degree button turns clockwise and four presses come back", async () => {
		const { root, ed } = await open();
		await pick(root, "s2");
		for (let i = 0; i < 4; i++) {
			await press(root, "rotate-90");
			expect(el(ed, "s2").rot).toBe([120, 210, 300, 30][i]);
		}
	});

	it("K16 each flip turns on by itself, and pressing it again writes false, as the reference does", async () => {
		const { root, ed } = await open();
		await pick(root, "s1");
		await press(root, "flip-h");
		expect(el(ed, "s1")).toMatchObject({ flipH: true });
		expect(el(ed, "s1").flipV).toBeUndefined();
		expect(role(root, "flip-h")?.classList.contains("dje-on")).toBe(true);
		await press(root, "flip-v");
		await press(root, "flip-h");
		expect(el(ed, "s1")).toMatchObject({ flipH: false, flipV: true });
		expect(role(root, "flip-h")?.classList.contains("dje-on")).toBe(false);
	});

	it("K16 opacity is a range input; 40 is written, 100 removes the setting, and one drag is one undo step", async () => {
		const { root, ed } = await open();
		await pick(root, "s1");
		const o = role<HTMLInputElement>(root, "opacity");
		expect([o?.type, o?.min, o?.max, o?.value]).toEqual(["range", "0", "100", "100"]);
		await slide(root, "opacity", 40, [90, 60]);
		expect(el(ed, "s1").opacity).toBe(40);
		expect(root.textContent).toContain("40%");
		const box = root.querySelector<HTMLElement>('.el[data-id="s1"]');
		expect(box?.style.opacity).toBe("0.4");
		await slide(root, "opacity", 100);
		expect("opacity" in el(ed, "s1") && el(ed, "s1").opacity !== undefined).toBe(false);
		ed.undo();
		await tick();
		expect(el(ed, "s1").opacity).toBe(40);
		ed.undo();
		await tick();
		expect(el(ed, "s1").opacity).toBeUndefined();
	});

	it("K16 opacity 0 is kept, and the slider shows what an element has when selected", async () => {
		const { root, ed } = await open();
		await pick(root, "t1");
		await slide(root, "opacity", 0);
		expect(el(ed, "t1").opacity).toBe(0);
		await pick(root, "s1");
		expect(value(root, "opacity")).toBe("100");
		await pick(root, "t1");
		expect(value(root, "opacity")).toBe("0");
	});

	it("K16 front and back move to the ends, forward and backward one step, and at an end do nothing and leave no undo step", async () => {
		const { root, ed } = await open();
		await pick(root, "s1");
		await press(root, "order-front");
		expect(order(ed)).toEqual(["t1", "s2", "l1", "tb1", "im1", "s1"]);
		await press(root, "order-forward");
		expect(order(ed)).toEqual(["t1", "s2", "l1", "tb1", "im1", "s1"]);
		await press(root, "order-backward");
		expect(order(ed)).toEqual(["t1", "s2", "l1", "tb1", "s1", "im1"]);
		await press(root, "order-back");
		expect(order(ed)).toEqual(["s1", "t1", "s2", "l1", "tb1", "im1"]);
		await press(root, "order-backward");
		expect(order(ed)[0]).toBe("s1");
		ed.undo();
		await tick();
		expect(order(ed)).toEqual(["t1", "s2", "l1", "tb1", "s1", "im1"]);
	});

	it("K16 the deck keeps its element ids in the new order after an undo of a move to the front", async () => {
		const { root, ed } = await open();
		await pick(root, "t1");
		await press(root, "order-front");
		ed.undo();
		await tick();
		expect(order(ed)).toEqual(deck.pages[0]?.elements.map((e) => e.id));
	});
});
