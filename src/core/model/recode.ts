/* Re-encoding pictures at a lower resolution, free of the DOM (K35). Base64 only wraps the bytes, it
 * does not shrink them; what shrinks a picture is drawing it smaller. So a size is "the shown size of
 * the picture times 1.5, 2 or 3", never more than the original. The encoder itself (canvas) is in
 * the editor; the rules about what to ask of it and what to do with the answer are here.
 *
 * Only PNG and JPEG are produced: the target is a pptx, and newer formats would bet on the reader's
 * Office version. A picture with transparent pixels stays PNG, any other becomes JPEG. */
import { cropOf } from "../render/media";
import type { Deck, ImageElement, Page, PageElement } from "./types";

export const RECODE_QUALITY = 0.82;

export interface RecodePreset {
	key: "web" | "std" | "print";
	/** Target pixels as a multiple of the shown size. */
	mul: number;
	/** The equivalent resolution, for people who know PowerPoint's compression options. */
	ppi: number;
	/** Source text of the name (goes through the language pack). */
	label: string;
}

export const RECODE_PRESETS: readonly RecodePreset[] = [
	{ key: "web", mul: 1.5, ppi: 144, label: "投影用" },
	{ key: "std", mul: 2, ppi: 192, label: "標準" },
	{ key: "print", mul: 3, ppi: 288, label: "列印用" },
];

type Frame = Pick<ImageElement, "crop" | "fit" | "natW" | "natH" | "w" | "h">;

/** The pixels a picture needs: its shown size times `mul`. The frame only shows the crop window, so
 *  the original needs the window's share of it (cut away half and twice the pixels are needed). */
export function recodeTarget(el: Frame, mul: number): [number, number] {
	const c = cropOf(el);
	const vw = Math.max(0.02, 1 - c.l - c.r);
	const vh = Math.max(0.02, 1 - c.t - c.b);
	return [Math.round((el.w / vw) * mul), Math.round((el.h / vh) * mul)];
}

/** A size is off when it would not make the picture smaller: the original has no known size, or is
 *  not larger than the target in both directions. The same test as recodeSize's, so a button is never
 *  left on that cannot do anything. */
export function presetDisabled(natW: number | undefined, natH: number | undefined, tw: number, th: number): boolean {
	return !(natW !== undefined && natW > 0) || !(natH !== undefined && natH > 0) || tw >= natW || th >= natH;
}

/** The size to draw at: enough for both directions of the target (the larger need decides, so a frame
 *  that was stretched unevenly stays sharp), and null when that is not smaller than the original. */
export function recodeSize(natW: number, natH: number, maxW: number, maxH: number): { w: number; h: number } | null {
	const s = Math.min(1, Math.max(maxW / natW, maxH / natH));
	if (s >= 1) return null;
	return { w: Math.max(1, Math.round(natW * s)), h: Math.max(1, Math.round(natH * s)) };
}

export const recodedType = (alpha: boolean): "image/png" | "image/jpeg" => (alpha ? "image/png" : "image/jpeg");

/** Whether sampled RGBA pixels have any that is not nearly opaque. */
export function hasAlpha(rgba: ArrayLike<number>): boolean {
	for (let i = 3; i < rgba.length; i += 4) if ((rgba[i] ?? 255) < 250) return true;
	return false;
}

/** A result is kept only when it is smaller than what it replaces (a small, already optimised PNG can
 *  come out larger). */
export const isSmaller = (outLength: number, inLength: number): boolean => outLength < inLength;

export function dataUrlBytes(url: string): number {
	return url ? Math.round(((url.length - (url.indexOf(",") + 1)) * 3) / 4) : 0;
}

export function fmtBytes(n: number): string {
	if (n < 1024) return `${n} B`;
	return n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`;
}

/** The saving as a whole percentage of the old total. */
export const savedPercent = (before: number, after: number): number => Math.round((1 - after / before) * 100);

/** The alt text of a picture or video: trimmed, and an empty one takes the key away. */
export function setAlt(el: { alt?: string }, text: string): void {
	const v = text.trim();
	if (v) el.alt = v;
	else delete el.alt;
}

/** What a batch works on: pictures of this page, of the whole deck (the master's too), the background
 *  of this page, the backgrounds of all pages. Backgrounds are kept apart from pictures on purpose:
 *  they are the largest and the audience sees them all the time, so whether to compress them is a
 *  separate decision. */
export type BatchScope = "page" | "deck" | "pagebg" | "deckbg";
export const BATCH_SCOPES: readonly BatchScope[] = ["page", "deck", "pagebg", "deckbg"];

/** One thing a batch can shrink; each carries how to read, write and size itself. */
export interface RecodeTarget {
	get(): string;
	set(url: string, natW: number, natH: number): void;
	target(mul: number): [number, number];
}

const isPicture = (e: PageElement): e is ImageElement => e.type === "image" && !!e.dataUrl;

function pictureTarget(el: ImageElement): RecodeTarget {
	return {
		get: () => el.dataUrl,
		set: (url, w, h) => {
			el.dataUrl = url;
			el.natW = w;
			el.natH = h;
		},
		target: (mul) => recodeTarget(el, mul),
	};
}

function backgroundTarget(page: Page, stage: { w: number; h: number }): RecodeTarget {
	return {
		get: () => page.bgImage ?? "",
		set: (url) => void (page.bgImage = url),
		target: (mul) => [Math.round(stage.w * mul), Math.round(stage.h * mul)],
	};
}

export function collectTargets(deck: Deck, page: Page, scope: BatchScope): RecodeTarget[] {
	if (scope === "pagebg") return page.bgImage ? [backgroundTarget(page, deck.stage)] : [];
	if (scope === "deckbg") return deck.pages.filter((p) => p.bgImage).map((p) => backgroundTarget(p, deck.stage));
	const els = scope === "deck" ? [...deck.pages.flatMap((p) => p.elements), ...(deck.master?.elements ?? [])] : page.elements;
	return els.filter(isPicture).map(pictureTarget);
}
