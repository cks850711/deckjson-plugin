/* Pulling sides of the crop frame (K79), free of the DOM. The picture stays where it is on the slide; the sides that
 * are pulled cut it, or leave a blank margin outside it, and the other sides are not touched at all.
 *
 * It works along the picture's own width and height, so a turned or flipped picture needs nothing special but two
 * things: a flipped one shows its left edge on the right, and the middle moves along the turned axes. The corners of
 * a picture that is neither turned nor flipped go through fixedFrameCrop (crop.ts), which works from the picture's
 * place on the slide and gives the same numbers as the reference implementation. */
import { CROP_MAX } from "./constants";
import { CROP_KEEP, MIN_SPAN, isWhole, r5, type Frame } from "./crop";
import type { HandleDir } from "./selection";
import type { Crop } from "./types";

/** A picture as it was when the drag began. `crop` is what is shown now, all zero for the whole picture. */
export interface CropPicture extends Frame {
	rot: number;
	flipH: boolean;
	flipV: boolean;
	crop: Crop;
}

/** One axis: the cut that is pulled and the size of the frame, for a wanted size. `kept` is the cut at the other end. */
function pullAxis(kept: number, pulled: number, size: number, want: number): { cut: number; size: number } {
	const span = Math.max(0.02, 1 - kept - pulled); // as it is drawn (imgGeom)
	const whole = size / span;
	/* With the other end fixed, a blank margin there sets how small the frame may get: a tenth of it has to be
	   picture. A crop that is beyond the limits already is let be, or it would jump at the first touch. */
	const min = Math.min(span, Math.max(MIN_SPAN, -kept / (1 - CROP_KEEP)));
	const max = Math.max(span, Math.min(CROP_MAX, (1 - kept) / CROP_KEEP));
	/* Whole pixels first and the cut from them: the other way round the picture would shift by the rounding. */
	const px = Math.max(1, Math.round(Math.min(max, Math.max(min, want / whole)) * whole));
	return { cut: r5(1 - kept - px / whole), size: px };
}

/** The crop and the frame after the handle `dir` was pulled until the frame would be `to` large. Only the size along
 *  the pulled sides is read. The crop is null when the whole picture is shown. */
export function pullCropEdges(from: CropPicture, dir: HandleDir, to: { w: number; h: number }): { crop: Crop | null; frame: Frame } {
	const crop = { ...from.crop };
	let { w, h } = from;
	/* How far the middle moves along the picture's own axes. */
	let mx = 0;
	let my = 0;
	if (/[ew]/.test(dir)) {
		const right = dir.includes("e");
		const [pulled, kept] = right !== from.flipH ? (["r", "l"] as const) : (["l", "r"] as const);
		const a = pullAxis(crop[kept], crop[pulled], w, to.w);
		crop[pulled] = a.cut;
		mx = ((right ? 1 : -1) * (a.size - w)) / 2;
		w = a.size;
	}
	if (/[ns]/.test(dir)) {
		const low = dir.includes("s");
		const [pulled, kept] = low !== from.flipV ? (["b", "t"] as const) : (["t", "b"] as const);
		const a = pullAxis(crop[kept], crop[pulled], h, to.h);
		crop[pulled] = a.cut;
		my = ((low ? 1 : -1) * (a.size - h)) / 2;
		h = a.size;
	}
	const turn = (from.rot * Math.PI) / 180;
	const x = from.x + from.w / 2 + mx * Math.cos(turn) - my * Math.sin(turn) - w / 2;
	const y = from.y + from.h / 2 + mx * Math.sin(turn) + my * Math.cos(turn) - h / 2;
	/* Whole pixels, as every resize gives, but a side that did not move keeps its fraction. */
	const px = (v: number, was: number): number => (Math.abs(v - was) < 1e-6 ? was : Math.round(v) + 0);
	return { crop: isWhole(crop) ? null : crop, frame: { x: px(x, from.x), y: px(y, from.y), w, h } };
}
