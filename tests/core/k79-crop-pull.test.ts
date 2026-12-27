/* K79: pulling one side of the crop frame. What is checked is what a person sees: where points of the picture and
 * of the frame lie on the slide, worked out here from the drawing's own rule (flip, then turn, about the middle). */
import { describe, expect, it } from "vitest";
import { pullCropEdges, type CropPicture } from "../../src/core/model/crop-pull";
import { CROP_MAX } from "../../src/core/model/constants";
import type { HandleDir } from "../../src/core/model/selection";
import type { Crop } from "../../src/core/model/types";

const NONE: Crop = { l: 0, t: 0, r: 0, b: 0 };
const pic = (extra: Partial<CropPicture> = {}): CropPicture => ({ x: 100, y: 100, w: 400, h: 200, rot: 0, flipH: false, flipV: false, crop: NONE, ...extra });
const pull = (p: CropPicture, dir: HandleDir, to: { w?: number; h?: number }) => {
	const r = pullCropEdges(p, dir, { w: to.w ?? p.w, h: to.h ?? p.h });
	return { ...r, after: { ...p, ...r.frame, crop: r.crop ?? NONE } };
};

/** Where the point (u, v) of the frame lies on the slide; 0 0 is its top left corner as it is turned. */
function frameAt(p: CropPicture, u: number, v: number): [number, number] {
	const a = (p.rot * Math.PI) / 180;
	const dx = (u - 0.5) * p.w;
	const dy = (v - 0.5) * p.h;
	return [p.x + p.w / 2 + dx * Math.cos(a) - dy * Math.sin(a), p.y + p.h / 2 + dx * Math.sin(a) + dy * Math.cos(a)];
}
/** Where the point (u, v) of the whole picture lies on the slide. */
function pictureAt(p: CropPicture, u: number, v: number): [number, number] {
	const across = (u - p.crop.l) / (1 - p.crop.l - p.crop.r);
	const down = (v - p.crop.t) / (1 - p.crop.t - p.crop.b);
	return frameAt(p, p.flipH ? 1 - across : across, p.flipV ? 1 - down : down);
}
const near = (a: [number, number], b: [number, number], by = 0.05): void => {
	expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThanOrEqual(by);
};

describe("K79 one side of the frame", () => {
	it("K79 each side cuts its own edge and leaves the other three and the opposite side as they were", () => {
		expect(pull(pic(), "e", { w: 300 })).toMatchObject({ frame: { x: 100, y: 100, w: 300, h: 200 }, crop: { l: 0, t: 0, r: 0.25, b: 0 } });
		expect(pull(pic(), "w", { w: 300 })).toMatchObject({ frame: { x: 200, y: 100, w: 300, h: 200 }, crop: { l: 0.25, t: 0, r: 0, b: 0 } });
		expect(pull(pic(), "s", { h: 150 })).toMatchObject({ frame: { x: 100, y: 100, w: 400, h: 150 }, crop: { l: 0, t: 0, r: 0, b: 0.25 } });
		expect(pull(pic(), "n", { h: 150 })).toMatchObject({ frame: { x: 100, y: 150, w: 400, h: 150 }, crop: { l: 0, t: 0.25, r: 0, b: 0 } });
	});

	it("K79 the edges that are not pulled keep their value to the last digit, and a frame off the pixels its place", () => {
		const crop = { l: 0.123456789, t: 0.2, r: 0.1, b: 0.0300001 };
		const r = pull(pic({ y: 80.25, h: 200.5, crop }), "e", { w: 350 });
		expect(r.crop).toMatchObject({ l: 0.123456789, t: 0.2, b: 0.0300001 });
		expect(r.frame).toEqual({ x: 100, y: 80.25, w: 350, h: 200.5 });
	});

	it("K79 pulled back to the whole picture there is no crop left", () => {
		const cut = pull(pic(), "w", { w: 300 }).after;
		expect(pull(cut, "w", { w: 400 })).toMatchObject({ frame: { x: 100, y: 100, w: 400, h: 200 }, crop: null });
	});

	it("K79 pulled past the picture there is a blank margin, and the picture still stays where it is", () => {
		const r = pull(pic(), "e", { w: 500 });
		expect(r.crop).toEqual({ l: 0, t: 0, r: -0.25, b: 0 });
		near(pictureAt(r.after, 1, 0), [500, 100]);
	});
});

describe("K79 turned and flipped pictures", () => {
	const DIRS: HandleDir[] = ["n", "e", "s", "w", "ne", "nw", "se", "sw"];
	it("K79 the picture stays where it is and so does the opposite side, whatever the turn and the flips", () => {
		const crop = { l: 0.1, t: 0.2, r: 0.15, b: 0.05 };
		for (const rot of [0, 30, 90, 200, -45]) for (const flipH of [false, true]) for (const flipV of [false, true]) for (const dir of DIRS) {
			const p = pic({ rot, flipH, flipV, crop });
			const { after } = pull(p, dir, { w: 330, h: 160 });
			const label = `${dir} ${String(rot)} ${String(flipH)} ${String(flipV)}`;
			expect([after.w, after.h], label).toEqual([/[ew]/.test(dir) ? 330 : 400, /[ns]/.test(dir) ? 160 : 200]);
			/* A frame's corner is stored in whole pixels: at a slant that is up to 0.71 px off. */
			const by = rot % 90 ? 0.75 : 0.05;
			for (const [u, v] of [[0, 0], [1, 0], [0.3, 1]] as const) near(pictureAt(after, u, v), pictureAt(p, u, v), by);
			const u = dir.includes("e") ? 0 : 1;
			const v = dir.includes("s") ? 0 : 1;
			near(frameAt(after, u, v), frameAt(p, u, v), by);
		}
	});
});

describe("K79 how far a side goes", () => {
	it("K79 the frame shows at least a twentieth of the picture and at most CROP_MAX times it", () => {
		expect(pull(pic(), "e", { w: 16 })).toMatchObject({ frame: { x: 100, w: 20 }, crop: { l: 0, r: 0.95 } });
		expect(pull(pic(), "w", { w: 16 })).toMatchObject({ frame: { x: 480, w: 20 }, crop: { l: 0.95, r: 0 } });
		expect(pull(pic(), "s", { h: 9000 })).toMatchObject({ frame: { y: 100, h: 200 * CROP_MAX }, crop: { b: 1 - CROP_MAX } });
	});

	it("K79 with a blank margin on the other side the side stops where a tenth of the frame is still picture", () => {
		const p = pic({ crop: { l: -0.45, t: 0, r: 0, b: 0 }, w: 580 }); // the whole picture is 400 wide
		const { frame, crop } = pull(p, "e", { w: 20 });
		expect(frame).toMatchObject({ x: 100, w: 200 });
		expect(crop).toMatchObject({ l: -0.45, r: 0.95 });
	});

	it("K79 a crop beyond the limits, from another program, does not jump when a side is touched", () => {
		const p = pic({ crop: { l: 0.49, t: 0, r: 0.49, b: 0 } });
		expect(pull(p, "e", { w: 400 })).toMatchObject({ frame: { x: 100, w: 400 }, crop: { l: 0.49, r: 0.49 } });
		const broken = pull(pic({ crop: { l: 0.7, t: 0, r: 0.6, b: 0 } }), "e", { w: 380 });
		expect(Object.values(broken.frame).every(Number.isFinite)).toBe(true);
		expect(broken.crop?.l).toBe(0.7);
	});
});
