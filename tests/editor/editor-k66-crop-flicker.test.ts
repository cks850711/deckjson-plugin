// @vitest-environment happy-dom
/* K66: pulling the frame of a picture in crop mode drew the page again on every move, and the faded picture
 * and the thirds were missing until each draw had ended, so the picture flickered. What is drawn now stays
 * the same nodes through the drag, only moved. */
import { describe, expect, it } from "vitest";
import { boxOf, cleanUpEditors, cropping, dbl, el, open, ptr, role, slideOf, tick, type Rec } from "./crop-helpers";

cleanUpEditors();

describe("K66 pulling the crop frame", () => {
	it("K66 keeps the drawn picture, window and thirds, moves them on every step and crops as before", async () => {
		const { ed, root } = await open();
		await dbl(root, "a");
		const box = boxOf(root, "a");
		const parts = () => ["crop-image", "crop-window"].map((r) => box.querySelector(`[data-role="${r}"]`));
		const first = parts();
		expect(first.every(Boolean)).toBe(true);
		const img = () => (box.querySelector('[data-role="crop-window"] img') as HTMLElement).style.cssText;
		const before = img();
		const handle = root.querySelector('[data-role="handle"][data-dir="nw"], [data-dir="nw"]') as HTMLElement;
		expect(handle).toBeTruthy();
		handle.dispatchEvent(ptr("pointerdown", [100, 100]));
		const seen = new Set([before]);
		for (const d of [20, 40, 60]) {
			slideOf(root).dispatchEvent(ptr("pointermove", [100 + d, 100 + d]));
			await tick();
			expect(boxOf(root, "a")).toBe(box);
			expect(parts()).toEqual(first);
			seen.add(img());
		}
		expect(seen.size).toBe(4);
		slideOf(root).dispatchEvent(ptr("pointerup", [160, 160]));
		await tick();
		expect(cropping(ed)).toBe("a");
		expect(el(ed, "a")).toMatchObject({ x: 160, y: 160, w: 300, h: 180 });
		expect((el(ed, "a").crop as Rec).l).toBeCloseTo(60 / 360, 3);
		expect(role(boxOf(root, "a"), "crop-window")).toBeTruthy();
	});
});
