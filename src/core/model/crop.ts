/* Cropping a picture, free of the DOM (K34). The stored crop is `{ l, t, r, b }`, the fraction cut off
 * each edge of the original (OOXML srcRect). What a person does is easier to think about as a view: how
 * much of the picture the window shows (vw, vh, as fractions of the whole picture) and where its centre
 * is (cx, cy). Panning and zooming work on the view and write it back as four edges.
 *
 * The view may be larger than the picture or move off it: that is a deliberate blank margin, so edges
 * may be negative. Two floors only: at least a tenth of the window must lie on the picture (or the
 * picture is lost from sight), and the window is between a twentieth and CROP_MAX times the picture. */
import { CROP_MAX } from "./constants";
import type { Crop } from "./types";

/** At least this share of the window must overlap the picture. */
export const CROP_KEEP = 0.1;
/** One notch of the wheel changes the window by this factor. */
export const CROP_ZOOM = 1.08;
/** The window is never smaller than this share of the picture. */
export const MIN_SPAN = 0.05;

export interface CropView {
	vw: number;
	vh: number;
	cx: number;
	cy: number;
}

/** Where the whole picture lies on the slide (its own, unclipped box), and the window it is seen through. */
export interface ImageFix {
	ix: number;
	iy: number;
	dw: number;
	dh: number;
}

export interface Frame {
	x: number;
	y: number;
	w: number;
	h: number;
}

export const r5 = (n: number): number => +n.toFixed(5);

export function cropView(c: Crop): CropView {
	const vw = 1 - c.l - c.r;
	const vh = 1 - c.t - c.b;
	return { vw, vh, cx: c.l + vw / 2, cy: c.t + vh / 2 };
}

/** The edge that keeps at least CROP_KEEP of a window `span` wide on the picture. */
const clampEdge = (v: number, span: number): number => Math.min(1 - span * CROP_KEEP, Math.max(span * CROP_KEEP - span, v));

/** Whether every edge is (almost) zero: the whole picture is shown. */
export const isWhole = (c: Crop): boolean => Math.abs(c.l) < 1e-4 && Math.abs(c.t) < 1e-4 && Math.abs(c.r) < 1e-4 && Math.abs(c.b) < 1e-4;

/** Four edges to store; none at all when the whole picture is shown. */
function edges(l: number, t: number, r: number, b: number): Crop | null {
	if (isWhole({ l, t, r, b })) return null;
	return { l: r5(l), t: r5(t), r: r5(r), b: r5(b) };
}

/** The crop of a view (clamped as described above), or null when it shows the whole picture. */
export function cropOfView(v: CropView): Crop | null {
	const vw = Math.min(CROP_MAX, Math.max(MIN_SPAN, v.vw));
	const vh = Math.min(CROP_MAX, Math.max(MIN_SPAN, v.vh));
	const l = clampEdge(v.cx - vw / 2, vw);
	const t = clampEdge(v.cy - vh / 2, vh);
	return edges(l, t, 1 - l - vw, 1 - t - vh);
}

/** The view after one wheel notch: both axes change by the same factor, so a stretched window stays as
 *  stretched; the factor is held so that neither axis leaves its limits. Scrolling down (positive) shows more. */
export function zoomedView(v: CropView, deltaY: number): CropView {
	const s = deltaY > 0 ? CROP_ZOOM : 1 / CROP_ZOOM;
	let k = Math.min(s, CROP_MAX / v.vw, CROP_MAX / v.vh);
	k = Math.max(k, MIN_SPAN / v.vw, MIN_SPAN / v.vh);
	return { ...v, vw: v.vw * k, vh: v.vh * k };
}

/** A distance on the slide, as it is along the picture's own width and height (K84). A picture is drawn flipped
 *  first and turned after that, so this takes the turn back first. */
export function alongPicture(dx: number, dy: number, el: { rot?: number; flipH?: unknown; flipV?: unknown }): [number, number] {
	const a = ((Number(el.rot) || 0) * Math.PI) / 180;
	const x = a ? dx * Math.cos(a) + dy * Math.sin(a) : dx;
	const y = a ? dy * Math.cos(a) - dx * Math.sin(a) : dy;
	return [el.flipH ? -x : x, el.flipV ? -y : y];
}

/** The view after the picture was dragged by (dx, dy) slide pixels, along its own width and height, under a window
 *  of w x h pixels. The distance counts on the whole picture's size on the slide, not the frame's. */
export function pannedView(v: CropView, dx: number, dy: number, w: number, h: number): CropView {
	return { ...v, cx: v.cx - dx / (w / v.vw), cy: v.cy - dy / (h / v.vh) };
}

/** The crop and frame after the frame was pulled to `frame` while the picture stayed where it was. The
 *  window may be pulled out past the picture, but not so far that a tenth of it leaves the picture; then
 *  the frame is put back to what was kept. */
export function fixedFrameCrop(frame: Frame, fix: ImageFix): { crop: Crop | null; frame: Frame } {
	const vw = Math.min(CROP_MAX, Math.max(MIN_SPAN, frame.w / fix.dw));
	const vh = Math.min(CROP_MAX, Math.max(MIN_SPAN, frame.h / fix.dh));
	const l = clampEdge((frame.x - fix.ix) / fix.dw, vw);
	const t = clampEdge((frame.y - fix.iy) / fix.dh, vh);
	return {
		crop: edges(l, t, 1 - l - vw, 1 - t - vh),
		frame: { x: Math.round(fix.ix + l * fix.dw), y: Math.round(fix.iy + t * fix.dh), w: Math.max(4, Math.round(vw * fix.dw)), h: Math.max(4, Math.round(vh * fix.dh)) },
	};
}

interface Cropped {
	crop?: Crop;
	fit?: "cover";
}

/** Writes the crop (or removes the key for none). The old `fit` field leaves for good: the crop is all
 *  that is read from now on. */
export function setCrop(el: Cropped, crop: Crop | null): void {
	if (crop) el.crop = crop;
	else delete el.crop;
	delete el.fit;
}

/** "Full": no crop, and the frame as high as the picture's own ratio says for its width (a picture
 *  without its own size keeps its height). */
export function clearCrop(el: Cropped & { w: number; h: number; natW?: number; natH?: number }): void {
	setCrop(el, null);
	if (el.natW && el.natH) el.h = Math.max(4, Math.round((el.w * el.natH) / el.natW));
}
