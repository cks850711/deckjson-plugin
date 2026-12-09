/* Drawing a picture smaller and encoding it again (K35). This is the only thing in the editor that
 * throws bytes of the original away, so it runs only when a person presses a button, never on save.
 * What to ask for and what to do with the answer are the rules in core/model/recode.ts.
 *
 * The scaling goes in steps of at most half: one drawImage from 4032 pixels straight to 800 only
 * samples bilinearly, which drops thin lines and text first. The halving costs a few more draws and
 * makes a clear difference on screenshots. */
import { hasAlpha, isSmaller, RECODE_QUALITY, recodedType, recodeSize } from "../core/model/recode";
import { isDataImage } from "../core/render/media";
import type { EditorInstance } from "./instance";

export interface Recoded {
	dataUrl: string;
	natW: number;
	natH: number;
}

/** The one place that sets a source on an Image here. The deck keeps any string as a picture's
 *  dataUrl or a page's bgImage, but only an embedded image is ever loaded: a web address would tell
 *  its owner who looked at the deck, and the slide itself already refuses it (safeSrc). */
function load(ed: EditorInstance, url: string): Promise<HTMLImageElement> {
	return new Promise((resolve, reject) => {
		if (!isDataImage(url)) {
			reject(new Error("the picture is not embedded in the deck"));
			return;
		}
		const img = new ed.win.Image();
		img.onload = () => resolve(img);
		img.onerror = () => reject(new Error("the picture could not be decoded"));
		img.src = url;
	});
}

function canvasOf(ed: EditorInstance, w: number, h: number, read = false): { cv: HTMLCanvasElement; cx: CanvasRenderingContext2D } {
	const cv = ed.doc.createElement("canvas");
	cv.width = w;
	cv.height = h;
	const cx = cv.getContext("2d", read ? { willReadFrequently: true } : undefined);
	if (!cx) throw new Error("no canvas available");
	cx.imageSmoothingQuality = "high";
	return { cv, cx };
}

function downscale(ed: EditorInstance, img: HTMLImageElement, w: number, h: number): HTMLCanvasElement {
	let cur = canvasOf(ed, img.naturalWidth, img.naturalHeight);
	cur.cx.drawImage(img, 0, 0);
	while (cur.cv.width > w * 2) {
		const next = canvasOf(ed, Math.max(w, Math.round(cur.cv.width / 2)), Math.max(h, Math.round(cur.cv.height / 2)));
		next.cx.drawImage(cur.cv, 0, 0, next.cv.width, next.cv.height);
		cur = next;
	}
	if (cur.cv.width !== w || cur.cv.height !== h) {
		const last = canvasOf(ed, w, h);
		last.cx.drawImage(cur.cv, 0, 0, w, h);
		cur = last;
	}
	return cur.cv;
}

/** Whether the picture has transparent pixels, judged from a 64 by 64 sample: a cut-out picture has a
 *  band of them along its edge, which a sample that size does not miss, and reading every pixel of
 *  a 4000 by 3000 picture would take 48 MB. */
function transparent(ed: EditorInstance, img: HTMLImageElement): boolean {
	const s = canvasOf(ed, Math.min(64, img.naturalWidth), Math.min(64, img.naturalHeight), true);
	s.cx.drawImage(img, 0, 0, s.cv.width, s.cv.height);
	return hasAlpha(s.cx.getImageData(0, 0, s.cv.width, s.cv.height).data);
}

/** The picture drawn to cover `maxW` by `maxH`, or null when that would not make it smaller (it is
 *  not larger than that, or the new bytes are no fewer). Throws when the picture cannot be decoded. */
export async function recodeImage(ed: EditorInstance, url: string, maxW: number, maxH: number): Promise<Recoded | null> {
	const img = await load(ed, url);
	const size = recodeSize(img.naturalWidth, img.naturalHeight, maxW, maxH);
	if (!size) return null;
	const cv = downscale(ed, img, size.w, size.h);
	const out = cv.toDataURL(recodedType(transparent(ed, img)), RECODE_QUALITY);
	return isSmaller(out.length, url.length) ? { dataUrl: out, natW: size.w, natH: size.h } : null;
}
