/* What a local video is called in a deck: `media`, the name of its file in the container's assets folder, which is the
 * beginning of its SHA-256 (or whatever 16 digits another program gave it), a number when two videos share it, and one of four endings. The name is looked up
 * in a zip and is part of what a working copy says it needs, so nothing else gets through: no path, no address. */

const MIME: Readonly<Record<string, string>> = { mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", webm: "video/webm" };

/** The type of a video file by the ending of its name; "" for an ending a deck cannot hold. */
export function videoType(file: string): string {
	const ext = file.slice(file.lastIndexOf(".") + 1).toLowerCase();
	return Object.keys(MIME).includes(ext) ? (MIME[ext] ?? "") : "";
}

const NAME = /^([0-9a-f]{16})(-\d{1,6})?\.(mp4|m4v|mov|webm)$/;

export const isMediaName = (v: unknown): v is string => typeof v === "string" && NAME.test(v);

/** The hash and the ending of a name, and whether it is a numbered one; null when it is none. */
export function mediaNameParts(name: string): { hash: string; numbered: boolean; ext: string; mime: string } | null {
	const m = NAME.exec(name);
	const [, hash = "", number, ext = ""] = m ?? [];
	return m ? { hash, numbered: number !== undefined, ext, mime: MIME[ext] ?? "" } : null;
}
