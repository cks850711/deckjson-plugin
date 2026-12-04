/* Snapshots (K40): the rules for pictures of the slides that need no document. A page becomes one
 * PNG or JPEG named after the deck and the page number; all pages go into a zip. The reference
 * implementation names the files as below, so the pictures of a deck keep their names when it moves
 * between the two. */

export type SnapFormat = "png" | "jpeg";

/** The resolutions the dialog offers: the picture is the stage's size times one of these. */
export const SNAP_SCALES = [1, 2, 3] as const;
export type SnapScale = (typeof SNAP_SCALES)[number];

export const DEFAULT_SNAP_FORMAT: SnapFormat = "png";
export const DEFAULT_SNAP_SCALE: SnapScale = 2;

export const snapFormat = (v: unknown): SnapFormat => (v === "jpeg" ? "jpeg" : DEFAULT_SNAP_FORMAT);

export function snapScale(v: unknown): SnapScale {
	const n = Number(v);
	return SNAP_SCALES.find((s) => s === n) ?? DEFAULT_SNAP_SCALE;
}

/** The file extension: a JPEG is a .jpg. */
export const snapExt = (f: SnapFormat): string => (f === "jpeg" ? "jpg" : "png");

/** What a title may not hold when it becomes a file name: path separators and the characters
 *  Windows refuses. Control characters go too. */
function safeTitle(title: unknown): string {
	if (typeof title !== "string") return "";
	return Array.from(title)
		.map((ch) => (ch.charCodeAt(0) < 32 || '\\/:*?"<>|'.includes(ch) ? "_" : ch))
		.join("")
		.trim();
}

/** The picture of one page: `<title>-<page number>.<ext>`, the number counted from 1 and not padded. */
export const snapFileName = (title: unknown, pageIndex: number, format: SnapFormat): string => `${safeTitle(title) || "slide"}-${String(pageIndex + 1)}.${snapExt(format)}`;

/** A picture inside the zip: the number is padded to two digits so the files sort in page order. */
export const snapEntryName = (title: unknown, pageIndex: number, format: SnapFormat): string => `${safeTitle(title) || "slide"}-${String(pageIndex + 1).padStart(2, "0")}.${snapExt(format)}`;

export const snapZipName = (title: unknown): string => `${safeTitle(title) || "slides"}-snapshots.zip`;

/** The size of the picture in whole pixels. */
export const snapPixels = (stage: { w: number; h: number }, scale: number): { w: number; h: number } => ({ w: Math.round(stage.w * scale), h: Math.round(stage.h * scale) });
