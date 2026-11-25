/* Images and video covers. Crop is stored as el.crop = {l, t, r, b}: the fraction cut from each edge
 * of the original, the same meaning as OOXML srcRect (the cropped area stretches to fill the frame),
 * so canvas and pptx share one set of numbers. Cropping interaction and re-encoding belong to the
 * editor. */
import type { Crop, ImageElement, VideoElement } from "../model/types";
import { el, errorText, settle, type RenderContext } from "./context";
import { setHTML } from "./sanitize";

/** How long to wait for one image to decode before drawing on without it. */
const IMAGE_WAIT_MS = 10000;

export function cropOf(im: Pick<ImageElement, "crop" | "fit" | "natW" | "natH" | "w" | "h">): Crop {
	if (im.crop) {
		const c = im.crop;
		return { l: +c.l || 0, t: +c.t || 0, r: +c.r || 0, b: +c.b || 0 };
	}
	/* Old files have fit: "cover" and no crop: derive it from what cover meant (show the center).
	   Not written back: an image nobody cropped must not grow a new field just by being opened. */
	const { natW = 0, natH = 0, w, h } = im;
	if (im.fit === "cover" && natW > 0 && natH > 0 && w > 0 && h > 0) {
		const s = Math.max(w / natW, h / natH);
		const l = Math.max(0, (natW - w / s) / 2 / natW);
		const t = Math.max(0, (natH - h / s) / 2 / natH);
		return { l, t, r: l, b: t };
	}
	return { l: 0, t: 0, r: 0, b: 0 };
}

export function cropIsEmpty(c: Crop): boolean {
	return !(c.l > 1e-6 || c.t > 1e-6 || c.r > 1e-6 || c.b > 1e-6);
}

/* The visible part must exactly fill the frame: dw * (1 - l - r) = w, so dw = w / (1 - l - r) and
   the image's left edge moves to -dw * l. The .02 floor stops dw from exploding when the four edges
   add up to nearly 1. */
export function imgGeom(im: Pick<ImageElement, "w" | "h">, c: Crop): { dw: number; dh: number; left: number; top: number } {
	const kw = Math.max(0.02, 1 - c.l - c.r);
	const kh = Math.max(0.02, 1 - c.t - c.b);
	const dw = im.w / kw;
	const dh = im.h / kh;
	return { dw, dh, left: -dw * c.l, top: -dh * c.t };
}

/** URL as the parser sees it: leading C0 controls and spaces skipped, tabs and newlines anywhere
 *  removed (WHATWG URL parsing), so " java\tscript:" is still a javascript: URL. */
export function urlForCheck(v: unknown): string {
	const s = String(v).replace(/[\t\n\r]/g, "");
	let i = 0;
	while (i < s.length && s.charCodeAt(i) <= 0x20) i++;
	return s.slice(i);
}

/** Whether an image source from the deck is drawn: page backgrounds, video covers, image elements
 *  and images inside chart options. The deck keeps any string there so that saving gives it back
 *  unchanged, but the slide only loads embedded images. Opening a deck must not make a request:
 *  a web address would tell its owner when and from where the deck was opened, and a path would be
 *  resolved against the host page. The test is a plain prefix with no trimming, so " https:" and
 *  "DATA:image/" fail it too. */
export function isDataImage(v: unknown): v is string {
	return typeof v === "string" && v.startsWith("data:image/");
}

/** The image source to set on an <img>, or "" when it is not an embedded image (script URLs, web
 *  addresses, paths, blob: URLs). */
export function safeSrc(v: unknown): string {
	return isDataImage(v) ? v : "";
}

/** Registers the image so that renderPage() waits until it is decoded (or failed). */
export function track(ctx: RenderContext, img: HTMLImageElement): void {
	const id = ctx.elementId;
	const done = new Promise<void>((resolve, reject) => {
		if (img.complete && img.naturalWidth > 0) resolve();
		img.addEventListener("load", () => resolve());
		img.addEventListener("error", () => reject(new Error("image failed to load")));
	});
	const decoded = typeof img.decode === "function" ? img.decode() : done;
	ctx.pending.push(
		settle(
			ctx,
			decoded.catch((e: unknown) => {
				if (img.getAttribute("src")) ctx.problems.push({ kind: "image", elementId: id, message: errorText(e) });
			}),
			IMAGE_WAIT_MS,
		),
	);
}

export function imageInner(ctx: RenderContext, im: ImageElement): HTMLDivElement {
	const g = imgGeom(im, cropOf(im));
	const wrap = el(ctx, "div", "imgc");
	const img = el(ctx, "img");
	/* Anything else draws the <img> without a source, the same element as an image that failed:
	   nothing is requested and nothing waits for it. */
	const src = safeSrc(im.dataUrl);
	if (src) img.src = src;
	img.style.cssText = `width:${g.dw}px;height:${g.dh}px;left:${g.left}px;top:${g.top}px`;
	if (im.alt) img.alt = im.alt;
	wrap.appendChild(img);
	if (im.round) wrap.classList.add("round");
	if (src) track(ctx, img);
	return wrap;
}

/* A video on the slide is its cover image, or a placeholder when it has none. The play badge and
   the "linked video" / "to insert" tag are editing aids drawn by the editor, never part of the
   slide (snapshots and export leave them out as well). */
export function renderVideoInto(ctx: RenderContext, box: HTMLElement, v: VideoElement): void {
	box.replaceChildren();
	if (isDataImage(v.cover)) {
		const img = el(ctx, "img", "vcover");
		img.src = v.cover;
		img.alt = v.alt || "";
		box.appendChild(img);
		track(ctx, img);
		return;
	}
	const ph = el(ctx, "div", "vph");
	setHTML(ph, ctx.labels.noCoverHtml);
	box.appendChild(ph);
}

/** Duration label "m:ss" of a local video, or "" when unknown. */
export function durText(v: Pick<VideoElement, "src">): string {
	const s = v.src ? +v.src.durationSec : 0;
	if (!(s > 0)) return "";
	return `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
}
