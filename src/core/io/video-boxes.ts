/* Whether an MP4 or QuickTime file sends its player to another place. Such a file is a row of boxes (4 bytes of size, 4 of
 * name, content). The movie box, `moov`, may hold a list of addresses instead of a movie (`rmra`, a reference movie), and
 * may say that the content of a track stands in another file (`dref`). WebKit, which Obsidian has on iPhone and iPad,
 * goes to the addresses of the first kind as soon as a video element gets the file; Chrome 159 goes to neither.
 *
 * The movie box can stand anywhere, so the whole row is walked, reading only how each box begins. Only the movie box is
 * read whole, and it is searched byte by byte, not box by box: a player that reads a broken or odd one in another way
 * than this file does finds nothing that was not seen here. */

/** The reference movie with its two inner boxes, and a packed movie box, whose content cannot be seen. */
const REFUSED: ReadonlySet<string> = new Set(["rmra", "rmda", "rdrf", "cmov"]);

/** What an MP4 or QuickTime file may begin with. */
const FIRST: ReadonlySet<string> = new Set(["ftyp", "styp", "moov", "moof", "mdat", "wide", "free", "skip", "pnot", "uuid", "sidx", "meta", "udta"]);

/** More than the movie boxes of any real video: one of several hours has a few million bytes. Searched at most, too. */
const SEARCHED = 64 * 1024 * 1024;

/** A file in pieces of one second has two boxes for each, so this is well over an hour of them. */
const BOXES = 10_000;

/** A track has one or two entries in its list of files. Lists that lie in each other are read again and again, so without
 *  an end to it a small file could keep the program busy for hours. */
const ENTRIES = 10_000;

/** Read at once, so that a row of small boxes does not take one read each. */
const WINDOW = 4096;

interface Box {
	type: string;
	end: number;
}

const u32 = (b: Uint8Array, at: number): number => (b[at] ?? 0) * 0x1000000 + (((b[at + 1] ?? 0) << 16) | ((b[at + 2] ?? 0) << 8) | (b[at + 3] ?? 0));
const nameAt = (b: Uint8Array, at: number): string => String.fromCharCode(...b.subarray(at, at + 4));
const readAll = async (blob: Blob): Promise<Uint8Array> => new Uint8Array(await blob.arrayBuffer());

/** Gives the box that begins at `at`; its end is NaN when its size makes no sense or is more than the file has. */
function boxReader(blob: Blob): (at: number) => Promise<Box> {
	let from = 0;
	let bytes = new Uint8Array(0) as Uint8Array;
	return async (at) => {
		const need = Math.min(at + 16, blob.size);
		if (at < from || need > from + bytes.length) {
			bytes = await readAll(blob.slice(at, at + WINDOW));
			from = at;
		}
		const i = at - from;
		const short = u32(bytes, i);
		const long = short === 1;
		const size = short === 0 ? blob.size - at : long ? u32(bytes, i + 8) * 0x100000000 + u32(bytes, i + 12) : short;
		const ok = size >= (long ? 16 : 8) && at + size <= blob.size;
		return { type: nameAt(bytes, i + 4), end: ok ? at + size : NaN };
	};
}

/** Whether the list of files at `at` (the content of a `dref`, up to `end`) names any but the file it stands in: the last
 *  bit of an entry says "this one". A list that cannot be read counts as one that does, and so does one that goes on when
 *  the entries that are `left` for all lists of the file are used up. */
function namesFile(b: Uint8Array, at: number, end: number, left: { entries: number }): boolean {
	const count = u32(b, at + 4);
	let p = at + 8;
	for (let n = 0; n < count || p + 12 <= end; n++) {
		if (left.entries-- <= 0) return true;
		const size = u32(b, p);
		if (size < 12 || p + size > end || !((b[p + 11] ?? 0) & 1)) return true;
		p += size;
	}
	return false;
}

/** Whether `b` has, at any depth, a box that sends the player elsewhere. Four bytes that only look like its name (in a
 *  table of numbers, say) are told apart by the size before them. */
function sendsElsewhere(b: Uint8Array): boolean {
	const left = { entries: ENTRIES };
	for (let i = 4; i + 4 <= b.length; i++) {
		/* r, c or d, after a size that is not above SEARCHED. */
		if ((b[i] !== 0x72 && b[i] !== 0x63 && b[i] !== 0x64) || (b[i - 4] ?? 0) >= 4) continue;
		const name = nameAt(b, i);
		if (REFUSED.has(name)) return true;
		if (name !== "dref") continue;
		const long = u32(b, i - 4) === 1;
		const size = u32(b, long ? i + 8 : i - 4);
		if (namesFile(b, long ? i + 12 : i + 4, size ? Math.min(i - 4 + size, b.length) : b.length, left)) return true;
	}
	return false;
}

/** Whether playing `blob` could make a browser ask another place for something, as far as the boxes of MP4 and QuickTime
 *  go. Always false for a file of another kind. Rejects when the file cannot be read. */
export async function leadsElsewhere(blob: Blob): Promise<boolean> {
	const box = boxReader(blob);
	let first: string | null = null;
	let movie = false;
	let left = SEARCHED;
	for (let at = 0, n = 0; at + 8 <= blob.size; n++) {
		/* WebKit takes the first movie box only. Without one this far, nobody knows what comes: it does read on. */
		if (n === BOXES) return !movie;
		const { type, end } = await box(at);
		first ??= type;
		if (REFUSED.has(type)) return true;
		if (Number.isNaN(end)) break;
		if (type === "moov") {
			left -= end - at;
			if (left < 0 || sendsElsewhere(await readAll(blob.slice(at, end)))) return true;
			movie = true;
		}
		at = end;
	}
	if (movie || first === null || !FIRST.has(first)) return false;
	/* Begins like a video, and the walk came to no movie box: nothing should play it. What a player makes of it all the
	 * same is not known, so all of it is searched. */
	return blob.size > SEARCHED || sendsElsewhere(await readAll(blob));
}
