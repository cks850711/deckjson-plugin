/* The videos of a deck that is open in a tab, or is made from a working copy (V01): where each one's content is looked
 * for, and what the person is told when it is nowhere. The deck has only names; the contents are in the store all tabs
 * share (media-store.ts), in the .deck file, and beside the working copy (copy-videos.ts). */
import { deckToBytes } from "../core/io/container";
import { mediaNames, mediaSlots } from "../core/io/media";
import { MediaStore } from "../core/io/media-store";
import { readCopyDeck, type DeckLimits } from "./copy-read";
import type { CopyStore, WorkingCopy } from "./copy-types";
import type { KeepVideos } from "./copy-videos";
import { toBuffer } from "./deck-write";
import type { DocDeps } from "./doc-types";

export { MediaStore };

/** Fetches the videos `deck` names, which was read from `copy`, into the store, and gives the deck their names there.
 *
 *  Looked for in the store first, where the .deck file has put its own when the tab opened it, then beside the copy.
 *  What the store has under the name only counts when the copy does not say that its video is another one. A video that
 *  is in neither place keeps its name, and so does one that cannot be read just now, after `failed` was told. */
async function bringBack(copies: Pick<CopyStore, "video">, media: MediaStore, copy: WorkingCopy, deck: unknown, failed: (e: unknown) => void): Promise<void> {
	const named = new Map<string, string>();
	for (const slot of mediaSlots(deck)) {
		let name = named.get(slot.media);
		if (name === undefined) {
			name = slot.media;
			try {
				const found = await copies.video?.(copy, name, media.get(name));
				if (found && found !== "same") name = await media.put(name, new Uint8Array(found));
			} catch (e) {
				failed(e);
			}
			named.set(slot.media, name);
		}
		slot.media = name;
	}
}

/** The bytes of `copy` as a .deck file that stands for itself: with its videos in it. Throws when one of them is there
 *  and cannot be read just now: the copy would be removed after this, and the video with it. */
export async function asFile(copies: Pick<CopyStore, "video">, media: MediaStore, copy: WorkingCopy, limits?: DeckLimits): Promise<ArrayBuffer> {
	const deck = await readCopyDeck(copy.bytes, limits);
	if (mediaNames(deck).length === 0) return copy.bytes;
	await bringBack(copies, media, copy, deck, (e) => {
		throw e;
	});
	return toBuffer(await deckToBytes(deck as object, { media }));
}

/** What one tab does about the videos of its deck. */
export class DocVideos {
	/** The names the person was told about: once for each is enough. */
	private readonly told = new Set<string>();
	private failed = false;
	/** The copy the deck was put back from: a video of it that could not be read then is asked for again. */
	private from: WorkingCopy | null = null;

	constructor(private readonly d: Pick<DocDeps, "copies" | "media" | "ui">) {}

	/** Tells about the videos of `deck` whose content is nowhere. */
	check(deck: unknown): void {
		const { media, ui } = this.d;
		if (!media) return;
		const lost = mediaNames(deck).filter((name) => !media.get(name) && !this.told.has(name));
		for (const name of lost) this.told.add(name);
		if (lost.length > 0) ui.videosMissing?.(lost.length);
	}

	/** What the working copy of `deck` needs; undefined when it has no videos. */
	async keep(deck: unknown): Promise<KeepVideos | undefined> {
		const { media, ui } = this.d;
		await this.gather(deck);
		const names = media ? mediaNames(deck) : [];
		if (names.length === 0) return undefined;
		return {
			videos: names.map((name) => ({ name, blob: media?.get(name) ?? null })),
			failed: (why) => {
				if (!this.failed) ui.videoNotKept?.(why);
				this.failed = true;
			},
		};
	}

	/** The videos of a copy that is put back. */
	async bringBack(copy: WorkingCopy, deck: unknown): Promise<void> {
		const { copies, media } = this.d;
		if (!media) return;
		this.from = copy;
		await bringBack(copies, media, copy, deck, (e) => console.error("[deckjson] cannot fetch a video of the working copy", e));
	}

	/** Before `deck` is written somewhere: another try for what could not be fetched, and a word about what is nowhere. */
	async gather(deck: unknown): Promise<void> {
		const { copies, media } = this.d;
		for (const name of media && this.from ? mediaNames(deck) : []) {
			if (!media || !this.from || media.get(name)) continue;
			const found = await copies.video?.(this.from, name).catch(() => null);
			if (found && found !== "same") await media.put(name, new Uint8Array(found));
		}
		this.check(deck);
	}
}
