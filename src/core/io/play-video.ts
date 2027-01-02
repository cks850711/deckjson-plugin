/* The one way to give a video element something to play. The content decides, never the name or the type it came with:
 * a browser also plays lists of addresses (HLS, a text that begins with "#EXTM3U"), whatever they are called, and then
 * asks other servers for what they name. An MP4 or QuickTime file can be such a list too (video-boxes.ts). For the
 * caller either is a video that cannot be decoded; its content is left alone.
 *
 * Nothing else in src/ may make an object URL or set where a video plays from (tests/review/play-video.test.ts). */
import { videoType } from "../model/media-name";
import { leadsElsewhere } from "./video-boxes";

/** How the texts begin that tell a player where to go: HLS, DASH and other XML, SMIL, ASX, PLS and the two of QuickTime.
 *  Chrome 159 follows only the first, and only from the first byte on; other players are less strict. */
const LISTS = ["#ext", "<?xml", "<mpd", "<smil", "<asx", "[playlist]", "rtsptext", "smiltext"];

/** More than any of them needs after a byte order mark and white space. */
const HEAD = 4096;

/** Whether what begins with `head` is a list of addresses. Zeros are left out, so a text in UTF-16 reads like any other. */
export function beginsAsList(head: Uint8Array): boolean {
	const text = Array.from(head, (b) => String.fromCharCode(b)).join("").replace(/\0/g, "");
	const start = text.replace(/^(?:\xef\xbb\xbf|\xff\xfe|\xfe\xff|\s)+/, "").slice(0, 16).toLowerCase();
	return LISTS.some((list) => start.startsWith(list)) || (head.length === HEAD && start === "");
}

const checked = new WeakMap<Blob, boolean>();

/** Reads how `blob` begins and, of an MP4 or QuickTime file, what it says about other places, and says whether it may be
 *  played. False as well when it cannot be read. */
export async function checkVideo(blob: Blob): Promise<boolean> {
	const known = checked.get(blob);
	if (known !== undefined) return known;
	try {
		const ok = !beginsAsList(new Uint8Array(await blob.slice(0, HEAD).arrayBuffer())) && !(await leadsElsewhere(blob));
		checked.set(blob, ok);
		return ok;
	} catch {
		return false;
	}
}

/** Lets `node` play `blob`, and returns the address made for it in `win`, to be given back with revokeObjectURL(). Its
 *  type follows from the ending of `name`. Null, and nothing done, unless checkVideo() has said yes to this very blob. */
export function setVideo(win: { readonly URL: Pick<typeof URL, "createObjectURL"> }, node: { src: string }, blob: Blob, name: string): string | null {
	if (!checked.get(blob)) return null;
	const type = videoType(name);
	const url = win.URL.createObjectURL(blob.type === type ? blob : blob.slice(0, blob.size, type));
	node.src = url;
	return url;
}
