/* Inserting a picture: which files count, how big the picture comes in and where it is put, and the
 * element that is written into the deck. Free of the DOM so it can be tested in Node. As with the
 * other inserted elements the result is written to the deck as it is, not normalized. */
import type { PageElement } from "./types";

/** A picture comes in at half its pixel size, and no larger than this share of the slide. */
const INSERT_SCALE = 0.5;
const SLIDE_SHARE = 0.6;

const INSERTABLE = /^image\/(png|jpeg)$/;

/** The kinds of picture the editor takes from a file picker, a drop or the clipboard. */
export const IMAGE_ACCEPT = "image/png,image/jpeg";

export function isInsertableImageType(type: string): boolean {
	return INSERTABLE.test(type);
}

/** The first file that is a PNG or a JPEG, or null. */
export function pickInsertableImage<T extends { type: string }>(files: readonly T[]): T | null {
	return files.find((f) => isInsertableImageType(f.type)) ?? null;
}

/** Whether pasted html carries a table (a spreadsheet or a web page): the table wins over the
 *  picture that such programs put next to it. */
export function clipboardHasTable(html: string | null | undefined): boolean {
	return !!html && /<table[\s>]/i.test(html);
}

export interface ImageBox {
	x: number;
	y: number;
	w: number;
	h: number;
}

/** Where and how large a picture of `natW` x `natH` pixels goes on a slide of `stage`: half its size,
 *  reduced (never enlarged) to fit 60% of the slide with its ratio kept, centred unless `at` gives
 *  the top-left corner (a drop). Null when the picture has no usable size. The centre is worked out
 *  before the size is rounded, as the reference does. A side that would round to nothing keeps one
 *  pixel, so the picture can still be found and grabbed. */
export function imageBox(natW: number, natH: number, stage: { w: number; h: number }, at?: { x: number; y: number }): ImageBox | null {
	if (!(natW > 0) || !(natH > 0) || !Number.isFinite(natW) || !Number.isFinite(natH)) return null;
	let w = natW * INSERT_SCALE;
	let h = natH * INSERT_SCALE;
	const f = Math.min(1, (stage.w * SLIDE_SHARE) / w, (stage.h * SLIDE_SHARE) / h);
	w *= f;
	h *= f;
	return {
		x: Math.round(at ? at.x : (stage.w - w) / 2),
		y: Math.round(at ? at.y : (stage.h - h) / 2),
		w: Math.max(1, Math.round(w)),
		h: Math.max(1, Math.round(h)),
	};
}

/** The picture element for `dataUrl`, or null when its size is unusable (see imageBox). */
export function newImage(id: string, dataUrl: string, natW: number, natH: number, stage: { w: number; h: number }, at?: { x: number; y: number }): PageElement | null {
	const box = imageBox(natW, natH, stage, at);
	if (!box) return null;
	return { id, type: "image", ...box, natW, natH, dataUrl };
}

/** The factor that takes a side from `current` to the typed `px`, or null when either is not a
 *  positive number (typing a width of 0 or a word changes nothing). */
export function dimFactor(current: number, px: number): number | null {
	if (!(current > 0) || !(px > 0) || !Number.isFinite(current) || !Number.isFinite(px)) return null;
	return px / current;
}
