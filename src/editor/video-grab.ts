/* Getting a cover for a video (K36): one frame grabbed from a local file, or a picture drawn for a
 * connected video and for a file that gives no frame. Both are made on a canvas here: nothing is
 * fetched, so a connected video has no thumbnail from the video site (the page never reaches out for
 * a picture it does not control).
 *
 * The file is played from an object URL of the person's own file, in a video element that is never
 * put on the page; only the one frame goes into the deck, the file itself is not read into memory.
 * What counts as a good frame, and where it is taken, are the rules in core/model/video.ts. */
import { coverSize, GRAB_MAX_W, GRAB_QUALITY, GRAB_TIMEOUT_MS, grabSize, grabTime, hasLitPixels, videoMeta } from "../core/model/video";
import { checkVideo, setVideo } from "../core/io/play-video";
import type { VideoSource } from "../core/model/types";
import type { EditorInstance } from "./instance";

export interface Grabbed {
	meta: VideoSource;
	/** A JPEG data URL, or null when the frame came out empty or could not be drawn. */
	cover: string | null;
}

/** A dark picture with a play triangle, and under it `label` when there is one. */
export function drawFallbackCover(ed: EditorInstance, w: number, h: number, label?: string): string {
	const size = coverSize(w, h);
	const cv = ed.doc.createElement("canvas");
	cv.width = size.w;
	cv.height = size.h;
	const c = cv.getContext("2d");
	if (!c) return "";
	c.fillStyle = "#20242c";
	c.fillRect(0, 0, cv.width, cv.height);
	const r = Math.min(cv.width, cv.height) * 0.16;
	const cx = cv.width / 2;
	const cy = cv.height / 2 - (label ? 8 : 0);
	c.fillStyle = "rgba(255,255,255,.82)";
	c.beginPath();
	c.moveTo(cx - r * 0.5, cy - r);
	c.lineTo(cx + r * 0.75, cy);
	c.lineTo(cx - r * 0.5, cy + r);
	c.closePath();
	c.fill();
	if (label) {
		c.fillStyle = "rgba(255,255,255,.7)";
		c.font = `${String(Math.max(11, Math.round(cv.height * 0.06)))}px sans-serif`;
		c.textAlign = "center";
		c.fillText(label.slice(0, 40), cx, cy + r + Math.round(cv.height * 0.12));
	}
	return cv.toDataURL("image/png");
}

/** The record of `file` and a frame of it. Null when the browser cannot open the file (or takes
 *  longer than GRAB_TIMEOUT_MS), and for a list of addresses, which the browser is not given at all (play-video.ts);
 *  a file that opens but gives no picture has a record and no cover. */
export async function grabVideoFrame(ed: EditorInstance, file: File): Promise<Grabbed | null> {
	/* The window the grab starts in, to the end: the tab may be moved to another one meanwhile. */
	const { win, doc } = ed;
	return (await checkVideo(file)) ? grabFrom(ed, win, doc, file) : null;
}

function grabFrom(ed: EditorInstance, win: EditorInstance["win"], doc: Document, file: File): Promise<Grabbed | null> {
	return new Promise((resolve) => {
		const v = doc.createElement("video");
		v.preload = "metadata";
		v.muted = true;
		v.playsInline = true;
		let done = false;
		let url: string | null = null;
		const timer = win.setTimeout(() => finish(null), GRAB_TIMEOUT_MS);
		function finish(out: Grabbed | null): void {
			if (done) return;
			done = true;
			win.clearTimeout(timer);
			if (url !== null) win.URL.revokeObjectURL(url);
			v.removeAttribute("src");
			resolve(out);
		}
		v.onerror = () => finish(null);
		v.onloadedmetadata = () => {
			const meta = videoMeta(file.name, v.duration, v.videoWidth, v.videoHeight);
			if (!meta.natW || !meta.natH) return finish({ meta, cover: null });
			v.onseeked = () => {
				try {
					const size = grabSize(meta.natW, meta.natH);
					const cv = ed.doc.createElement("canvas");
					cv.width = Math.min(GRAB_MAX_W, size.w);
					cv.height = size.h;
					const c = cv.getContext("2d", { willReadFrequently: true });
					if (!c) return finish({ meta, cover: null });
					c.drawImage(v, 0, 0, cv.width, cv.height);
					const lit = hasLitPixels(c.getImageData(0, 0, cv.width, cv.height).data);
					finish({ meta, cover: lit ? cv.toDataURL("image/jpeg", GRAB_QUALITY) : null });
				} catch {
					finish({ meta, cover: null });
				}
			};
			v.currentTime = grabTime(meta.durationSec, v.duration);
		};
		url = setVideo(win, v, file, file.name);
		if (url === null) finish(null);
	});
}
