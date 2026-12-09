import { describe, expect, it } from "vitest";
import { clearCrop, cropOfView, cropView, fixedFrameCrop, pannedView, setCrop, zoomedView } from "../../src/core/model/crop";

describe("K34 the crop as a view onto the picture", () => {
	it("K34 an uncropped picture is seen whole, centred", () => {
		expect(cropView({ l: 0, t: 0, r: 0, b: 0 })).toEqual({ vw: 1, vh: 1, cx: 0.5, cy: 0.5 });
	});

	it("K34 a crop is the part of the picture left after cutting each edge", () => {
		const v = cropView({ l: 0.25, t: 0.1, r: 0.25, b: 0.2 });
		expect(v.vw).toBeCloseTo(0.5);
		expect(v.vh).toBeCloseTo(0.7);
		expect(v.cx).toBeCloseTo(0.5);
		expect(v.cy).toBeCloseTo(0.45);
	});

	it("K34 a view written back gives the four edges, to five decimals", () => {
		const c = cropOfView({ vw: 0.5, vh: 0.7, cx: 0.5, cy: 0.45 });
		expect(c).toEqual({ l: 0.25, t: 0.1, r: 0.25, b: 0.2 });
		expect(cropOfView({ vw: 1 / 3, vh: 1 / 3, cx: 0.5, cy: 0.5 })).toEqual({ l: 0.33333, t: 0.33333, r: 0.33333, b: 0.33333 });
	});

	it("K34 a view that shows the whole picture is no crop at all", () => {
		expect(cropOfView({ vw: 1, vh: 1, cx: 0.5, cy: 0.5 })).toBeNull();
	});

	it("K34 the whole-picture view moved aside is still a crop (blank margin is kept)", () => {
		const c = cropOfView({ vw: 1, vh: 1, cx: 0.9, cy: 0.5 });
		expect(c).toEqual({ l: 0.4, t: 0, r: -0.4, b: 0 });
	});
});

describe("K34 panning", () => {
	const start = cropView({ l: 0.25, t: 0.1, r: 0.25, b: 0.2 });

	it("K34 dragging right shows more of the left; the distance is measured on the whole picture, not the frame", () => {
		/* Frame 300 x 280 shows half the width: the whole picture is 600 wide, so 60 px is a tenth of it. */
		const v = pannedView(start, 60, 0, 300, 280);
		expect(v.cx).toBeCloseTo(0.4);
		expect(v.cy).toBeCloseTo(0.45);
		expect(v.vw).toBe(start.vw);
	});

	it("K34 dragging down shows more of the top", () => {
		/* The picture is 280 / 0.7 = 400 high. */
		expect(pannedView(start, 0, 40, 300, 280).cy).toBeCloseTo(0.35);
	});

	it("K34 dragging far stops where a tenth of the window still lies on the picture", () => {
		const c = cropOfView(pannedView(start, -5000, -5000, 300, 280));
		expect(c).not.toBeNull();
		/* Window 0.5 wide: its left edge may reach 1 - 0.05 at most. */
		expect(c?.l).toBeCloseTo(0.95);
		expect(c?.t).toBeCloseTo(1 - 0.07);
		const back = cropOfView(pannedView(start, 5000, 5000, 300, 280));
		expect(back?.l).toBeCloseTo(0.05 - 0.5);
		expect(back?.t).toBeCloseTo(0.07 - 0.7);
	});
});

describe("K34 zooming with the wheel", () => {
	const whole = cropView({ l: 0, t: 0, r: 0, b: 0 });

	it("K34 scrolling up zooms in by 1.08 a notch and keeps the centre", () => {
		const v = zoomedView(whole, -100);
		expect(v.vw).toBeCloseTo(1 / 1.08);
		expect(v.vh).toBeCloseTo(1 / 1.08);
		expect(v.cx).toBe(0.5);
		expect(v.cy).toBe(0.5);
	});

	it("K34 scrolling down zooms out and shows blank margin past the picture", () => {
		const v = zoomedView(whole, 100);
		expect(v.vw).toBeCloseTo(1.08);
		expect(cropOfView(v)).toEqual({ l: -0.04, t: -0.04, r: -0.04, b: -0.04 });
	});

	it("K34 zooming in stops at a twentieth of the picture and zooming out at three times", () => {
		let v = whole;
		for (let i = 0; i < 80; i++) v = zoomedView(v, -100);
		expect(v.vw).toBeCloseTo(0.05);
		expect(v.vh).toBeCloseTo(0.05);
		v = whole;
		for (let i = 0; i < 80; i++) v = zoomedView(v, 100);
		expect(v.vw).toBeCloseTo(3);
		expect(v.vh).toBeCloseTo(3);
	});

	it("K34 both axes zoom by the same factor, so a stretched window keeps its stretch", () => {
		const v = zoomedView(cropView({ l: 0, t: 0, r: 0.5, b: 0 }), -100);
		expect(v.vw / v.vh).toBeCloseTo(0.5);
	});
});

describe("K34 pulling the frame", () => {
	/* A picture 600 x 400 lying at (100, 50); the frame is the window onto it. */
	const fix = { ix: 100, iy: 50, dw: 600, dh: 400 };

	it("K34 the picture stays put and the crop follows the frame", () => {
		const r = fixedFrameCrop({ x: 160, y: 90, w: 300, h: 200 }, fix);
		expect(r.frame).toEqual({ x: 160, y: 90, w: 300, h: 200 });
		expect(r.crop).toEqual({ l: 0.1, t: 0.1, r: 0.4, b: 0.4 });
	});

	it("K34 a frame pulled out past the picture leaves a blank margin (negative edges)", () => {
		const r = fixedFrameCrop({ x: 40, y: 50, w: 660, h: 400 }, fix);
		expect(r.crop?.l).toBeCloseTo(-0.1);
		expect(r.crop?.r).toBeCloseTo(0);
		expect(r.frame).toEqual({ x: 40, y: 50, w: 660, h: 400 });
	});

	it("K34 a frame pulled so far that less than a tenth lies on the picture is put back, and the frame with it", () => {
		const r = fixedFrameCrop({ x: 690, y: 50, w: 300, h: 400 }, fix);
		expect(r.frame.x).toBe(Math.round(100 + 600 * (1 - 0.5 * 0.1)));
		expect(r.crop?.l).toBeCloseTo(1 - 0.5 * 0.1);
	});

	it("K34 a frame that matches the picture exactly is no crop", () => {
		expect(fixedFrameCrop({ x: 100, y: 50, w: 600, h: 400 }, fix).crop).toBeNull();
	});
});

describe("K34 writing and clearing the crop on a picture", () => {
	it("K34 a crop is written, an empty one deletes the key, and the old fit key always goes", () => {
		const el: { crop?: { l: number; t: number; r: number; b: number }; fit?: "cover" } = { fit: "cover" };
		setCrop(el, { l: 0.1, t: 0, r: 0.1, b: 0 });
		expect(el).toEqual({ crop: { l: 0.1, t: 0, r: 0.1, b: 0 } });
		setCrop(el, null);
		expect(el).toEqual({});
	});

	it("K34 Full clears the crop and takes the frame's height from the picture's own ratio", () => {
		const el: { w: number; h: number; natW?: number; natH?: number; crop?: { l: number; t: number; r: number; b: number }; fit?: "cover" } = { w: 360, h: 100, natW: 1200, natH: 800, crop: { l: 0.2, t: 0, r: 0.2, b: 0 }, fit: "cover" };
		clearCrop(el);
		expect(el).toEqual({ w: 360, h: 240, natW: 1200, natH: 800 });
	});

	it("K34 Full leaves the height alone when the picture's own size is unknown", () => {
		const el: { w: number; h: number; natW?: number; natH?: number; crop?: { l: number; t: number; r: number; b: number } } = { w: 200, h: 100, crop: { l: 0.2, t: 0, r: 0.2, b: 0 } };
		clearCrop(el);
		expect(el).toEqual({ w: 200, h: 100 });
	});

	it("K34 Full never makes the frame lower than 4", () => {
		const el = { w: 10, h: 100, natW: 1000, natH: 10 };
		clearCrop(el);
		expect(el.h).toBe(4);
	});
});
