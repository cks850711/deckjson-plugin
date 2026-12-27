// @vitest-environment happy-dom
/* K84: in crop mode the picture goes the way the pointer goes, also when it is turned, flipped or both. */
import { describe, expect, it } from "vitest";
import { cropOf, imgGeom } from "../../src/core/render/media";
import type { ImageElement } from "../../src/core/model/types";
import { boxOf, cleanUpEditors, dbl, dragOn, el, open, ptr, role, slideOf, tick } from "./crop-helpers";

cleanUpEditors();

/** Where the middle of the whole picture is on the slide: laid in its frame, flipped, then turned about the
 *  frame's middle, in the order the drawing does it. */
function middle(im: ImageElement): [number, number] {
	const g = imgGeom(im, cropOf(im));
	const x = (g.left + g.dw / 2 - im.w / 2) * (im.flipH ? -1 : 1);
	const y = (g.top + g.dh / 2 - im.h / 2) * (im.flipV ? -1 : 1);
	const a = ((Number(im.rot) || 0) * Math.PI) / 180;
	return [im.x + im.w / 2 + x * Math.cos(a) - y * Math.sin(a), im.y + im.h / 2 + x * Math.sin(a) + y * Math.cos(a)];
}

const CROP = { l: 0.25, t: 0.25, r: 0.25, b: 0.25 };

describe("K84 dragging inside the frame while cropping", () => {
	it.each([
		["neither turned nor flipped", {}],
		["flipped left to right", { flipH: true }],
		["flipped upside down", { flipV: true }],
		["flipped both ways", { flipH: true, flipV: true }],
		["on its side", { rot: 90 }],
		["on its head", { rot: 180 }],
		["turned by 37 degrees", { rot: 37 }],
		["turned the other way", { rot: -120 }],
		["on its side and flipped", { rot: 270, flipH: true }],
		["turned by 37 degrees and flipped upside down", { rot: 37, flipV: true }],
		["turned and flipped both ways", { rot: 215, flipH: true, flipV: true }],
		["in a group", { rot: 30, flipH: true, groupId: "g" }],
	])("K84 a picture %s follows the pointer", async (_what, how) => {
		const { ed, root } = await open();
		Object.assign(el(ed, "a"), { crop: { ...CROP }, ...how });
		if ("groupId" in how) Object.assign(el(ed, "t"), { groupId: "g" });
		await dbl(root, "a");
		const now = () => el(ed, "a") as unknown as ImageElement;
		const from = middle(now());
		const { x, y, w, h } = now();
		dragOn(root, boxOf(root, "a"), [280, 220], [320, 200]);
		await tick();
		const to = middle(now());
		expect(to[0] - from[0]).toBeCloseTo(40, 1);
		expect(to[1] - from[1]).toBeCloseTo(-20, 1);
		expect(now()).toMatchObject({ x, y, w, h });
	});

	it("K84 the picture shown during the drag moves the same way, in one undo step", async () => {
		const { ed, root } = await open();
		Object.assign(el(ed, "a"), { crop: { ...CROP }, flipH: true });
		await dbl(root, "a");
		const before = structuredClone(el(ed, "a"));
		const left = () => parseFloat((role(root, "crop-image") as HTMLElement).style.left);
		const at = left();
		boxOf(root, "a").dispatchEvent(ptr("pointerdown", [280, 220]));
		slideOf(root).dispatchEvent(ptr("pointermove", [300, 220]));
		slideOf(root).dispatchEvent(ptr("pointermove", [320, 220]));
		/* Its box is mirrored: further left in there is further right on the slide. */
		expect(left() - at).toBeCloseTo(-40, 1);
		slideOf(root).dispatchEvent(ptr("pointerup", [320, 220]));
		ed.undo();
		await tick();
		expect(el(ed, "a")).toEqual(before);
	});
});
