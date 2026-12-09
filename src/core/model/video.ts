/* Inserting a video (K36): the frame it comes in with, the numbers for the frame that is grabbed
 * from a local file, and the element that is written into the deck. Free of the DOM so it can be
 * tested in Node. As with pictures the result is written to the deck as it is, not normalized.
 *
 * The bytes of a video never go into the deck: a connected video is only an address, a local video
 * is a name, a length and a size plus one cover picture. */
import type { PageElement, VideoSource } from "./types";
import { text } from "./util";

/** What the file picker is asked for when a video file is wanted. */
export const VIDEO_ACCEPT = "video/*";
/** A grabbed frame is saved as JPEG at this quality, at most this wide. */
export const GRAB_QUALITY = 0.82;
export const GRAB_MAX_W = 1280;
/** A file the browser cannot open is given up on after this long. */
export const GRAB_TIMEOUT_MS = 8000;

const FRAME_SHARE = 0.5;
const NAME_MAX = 120;

export interface Box {
	x: number;
	y: number;
	w: number;
	h: number;
}

/** The frame a video comes in with: half the slide wide, as high as its ratio says (16:9 when it
 *  does not say), in the middle. The frame is not cut to the slide, so a very tall video runs over. */
export function videoFrame(natW: number, natH: number, stage: { w: number; h: number }): Box {
	const w = Math.round(stage.w * FRAME_SHARE);
	const h = Math.round(w * (natW && natH ? natH / natW : 9 / 16));
	return { x: Math.round((stage.w - w) / 2), y: Math.round((stage.h - h) / 2), w, h };
}

/** The size of the placeholder cover that is drawn for a frame of `w` by `h`: never smaller than 160 by 90. */
export function coverSize(w: number, h: number): { w: number; h: number } {
	return { w: Math.max(160, Math.round(w)), h: Math.max(90, Math.round(h)) };
}

/** The size of a grabbed frame: the video's own, at most GRAB_MAX_W wide. */
export function grabSize(natW: number, natH: number): { w: number; h: number } {
	const w = Math.min(GRAB_MAX_W, natW);
	return { w, h: Math.round((w * natH) / natW) };
}

/** Where in the video the frame is taken: a tenth of the way in (by the length rounded to whole
 *  seconds, as recorded), not before 0.1 seconds and not within 0.1 seconds of the real end. */
export function grabTime(durationSec: number, duration: number): number {
	return Math.min(Math.max(0.1, (durationSec || 1) * 0.1), Math.max(0.1, (duration || 1) - 0.1));
}

/** The record of a local video. A length that is not a finite number is 0. */
export function videoMeta(name: string, duration: number, natW: number, natH: number): VideoSource {
	return { name: text(name).slice(0, NAME_MAX), durationSec: Number.isFinite(duration) ? Math.round(duration) : 0, natW: natW || 0, natH: natH || 0 };
}

/** Whether a grabbed frame has a picture in it. Some codecs seek without an error and draw nothing,
 *  so about 200 samples of the RGBA data are looked at and more than two must be lit (red, green
 *  and blue adding up to more than 36). */
export function hasLitPixels(data: ArrayLike<number>): boolean {
	const step = Math.max(4, Math.floor(data.length / 4 / 200) * 4);
	let lit = 0;
	for (let i = 0; i < data.length; i += step) if ((data[i] ?? 0) + (data[i + 1] ?? 0) + (data[i + 2] ?? 0) > 36) lit++;
	return lit > 2;
}

/** A connected video: 640 by 360 on a 1280 slide, in the middle, with the drawn cover. */
export function newOnlineVideo(id: string, embed: string, cover: string, stage: { w: number; h: number }): PageElement {
	return { id, type: "video", mode: "online", embed, cover, ...videoFrame(16, 9, stage) };
}

/** A local video: a frame of its own ratio, its record and its cover. */
export function newLocalVideo(id: string, src: VideoSource, cover: string, stage: { w: number; h: number }): PageElement {
	return { id, type: "video", mode: "local", src, cover, ...videoFrame(src.natW, src.natH, stage) };
}
