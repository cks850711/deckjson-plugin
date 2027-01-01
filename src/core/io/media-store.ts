/* The contents of the videos of all open decks, by the name the decks have for them (`media`, media-name.ts).
 *
 * A deck in memory holds only the name. So undo, the clipboard, the comparison with the saved state and the JSON panel
 * carry a short text, and a video pasted or merged into another deck is found by its name when that deck is saved.
 * That needs one store for all decks: whoever mounts the editors makes one and hands it to everything that opens or
 * saves.
 *
 * Nothing is ever taken out. An undo step, the clipboard or a working copy may name a video no open deck shows, and
 * memory is cheaper than a lost video; Blobs are also what the browser may move to the disk. */
import { mediaNameParts } from "../model/media-name";
import { sameBytes } from "./asset";
import type { MediaSink } from "./media";

async function holds(blob: Blob, bytes: Uint8Array): Promise<boolean> {
	return blob.size === bytes.length && sameBytes(new Uint8Array(await blob.arrayBuffer()), bytes);
}

/** What the name of a new video is made of: the first 16 hex digits of its SHA-256. Not assetHash(), which the pictures
 *  have: over a long file it forgets how the file began, so the same film with another title got the same name.
 *  Computed once, when a video is put into a deck; a name that came with a deck is taken as it is. */
export async function mediaHash(bytes: Uint8Array): Promise<string> {
	const sum = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as BufferSource));
	return Array.from(sum.subarray(0, 8), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** What opening a .deck file found out about its videos. */
export interface FileVideos {
	/** Name in the file -> name in the store, for those whose content the file has. */
	readonly names: ReadonlyMap<string, string>;
	/** Name in the file -> name the deck was given, for those whose content it does not have or cannot unpack. */
	readonly missing: ReadonlyMap<string, string>;
	/** The names the deck was given for those that cannot be unpacked. */
	readonly damaged: readonly string[];
}

export class MediaStore {
	private readonly kept = new Map<string, Blob>();
	/** Names of videos whose content is not at hand: nobody else's content may come under them. With each, what its
	 *  content is known by, or "". */
	private readonly reserved = new Map<string, string>();
	/** A reserved name -> the one whose content it has, for a video that is known by its name alone. */
	private readonly stands = new Map<string, string>();
	/** Such names whose own name was free: the first video that comes under it is theirs. */
	private readonly open = new Set<string>();
	private readonly files = new WeakMap<object, FileVideos>();
	/** One at a time: two decks opened together may bring different videos under one name. */
	private chain: Promise<unknown> = Promise.resolve();

	get(name: string): Blob | undefined {
		const other = this.stands.get(name);
		return this.kept.get(name) ?? (other === undefined ? undefined : this.get(other));
	}

	/** The videos of this length, with their names. */
	ofSize(size: number): (readonly [string, Blob])[] {
		return Array.from(this.kept).filter(([, blob]) => blob.size === size);
	}

	/** Keeps a video that came under `name`, and returns the name it has from now on: another one, numbered, when that
	 *  one is a different video's here. The same bytes again get the name they have. */
	put(name: string, bytes: Uint8Array): Promise<string> {
		return this.turn(async () => {
			const at = await this.vacant(name, (there) => holds(there, bytes));
			if (!this.kept.has(at)) this.set(at, new Blob([bytes as BlobPart], { type: mediaNameParts(at)?.mime ?? "" }));
			if (this.open.delete(name)) this.stands.set(name, at);
			return at;
		});
	}

	/** Keeps a video that has no name yet: what inserting one into a deck calls. Null when a deck cannot hold files
	 *  with this ending. */
	async add(bytes: Uint8Array, ext: string): Promise<string | null> {
		const name = `${await mediaHash(bytes)}.${ext.toLowerCase()}`;
		return mediaNameParts(name) ? this.put(name, bytes) : null;
	}

	/** A name like `name` for a video whose content is not at hand, or not surely the one that is here under `name`:
	 *  get() has nothing for it until give() is called, whatever else comes. `content`: what its content is known by, if
	 *  that is known; the same one gets the same name again. */
	reserve(name: string, content = ""): Promise<string> {
		return this.turn(async () => {
			const at = this.awaiting(content) ?? (await this.vacant(name, () => Promise.resolve(false)));
			this.reserved.set(at, content);
			return at;
		});
	}

	/** Says what the content of a reserved name is known by, when that turns out later. */
	expect(reserved: string, content: string): void {
		if (this.reserved.get(reserved) !== "") return;
		this.reserved.set(reserved, content);
		this.stands.delete(reserved);
		this.open.delete(reserved);
	}

	/** The name that is reserved for this content. */
	awaiting(content: string): string | undefined {
		return content ? Array.from(this.reserved).find(([, known]) => known === content)?.[0] : undefined;
	}

	/** Where a deck that is opened in a tab puts its videos. */
	forTab(): MediaSink {
		return { put: (name, bytes) => this.put(name, bytes), hold: (name, damaged) => this.nameFor(name, damaged), opened: (data, videos) => this.opened(data, videos) };
	}

	/** The name a deck gets for a video its file calls `name` and does not have. It is the deck's own from the start, so
	 *  that it need not change when a working copy says later which video it is (expect()). Until then it is whatever has
	 *  that name here, now or later; but not when the name cannot mean one video only: a `damaged` video's, or a numbered
	 *  one, which says nothing outside its file. */
	private async nameFor(name: string, damaged: boolean): Promise<string> {
		const at = await this.reserve(name);
		if (damaged || mediaNameParts(name)?.numbered) return at;
		if (at === name) this.open.add(at);
		else this.stands.set(at, name);
		return at;
	}

	/** No working copy says anything about the videos a file lacks: the names that were free are free again. */
	release(file: FileVideos | undefined): void {
		for (const here of file?.missing.values() ?? []) if (this.open.delete(here)) this.reserved.delete(here);
	}

	/** What the content a name is reserved for is known by. */
	expected(name: string): string | undefined {
		return this.reserved.get(name) || undefined;
	}

	/** The content of the video a name was reserved for has turned up. */
	give(reserved: string, content: Uint8Array | Blob): void {
		if (!this.reserved.delete(reserved)) return;
		this.set(reserved, content instanceof Blob ? content : new Blob([content as BlobPart], { type: mediaNameParts(reserved)?.mime ?? "" }));
	}

	/** Remembers what was found in the file whose bytes `data` is, for as long as `data` is there. */
	opened(data: object, videos: FileVideos): void {
		this.files.set(data, videos);
	}

	openedFrom(data: object): FileVideos | undefined {
		return this.files.get(data);
	}

	private set(name: string, blob: Blob): void {
		this.kept.set(name, blob);
	}

	private turn<T>(run: () => Promise<T>): Promise<T> {
		const next = this.chain.then(run);
		this.chain = next.catch(() => undefined);
		return next;
	}

	/** `name`, or the next number of it that is neither reserved nor has a content `mine` says no to. */
	private async vacant(name: string, mine: (there: Blob) => Promise<boolean>): Promise<string> {
		const parts = mediaNameParts(name);
		if (!parts) throw new Error(`not the name of a video: ${name.slice(0, 80)}`);
		for (let at = name, n = 1; ; n++) {
			const there = this.kept.get(at);
			if (there ? await mine(there) : !this.reserved.has(at)) return at;
			at = `${parts.hash}-${String(n)}.${parts.ext}`;
		}
	}
}
