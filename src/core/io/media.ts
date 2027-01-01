/* The videos of a .deck container: `assets/<name>`, stored as they are, for the local video elements that say `media`.
 * Older builds and the reference app leave that field alone when they open such a file.
 *
 * Not part of `assetMode`, which is about pictures: those are put back into the deck as text when it is opened, a video
 * goes to the store (media-store.ts) and the deck keeps its name. A video that is not in the container, or cannot be
 * unpacked, is no error: the deck opens, and its name stays, so the video is there again when its content turns up. */
import type JSZip from "jszip";
import { DeckError } from "../model/errors";
import { isMediaName, mediaNameParts } from "../model/media-name";
import { arr, isObj } from "../model/util";
import { ASSET_DIR } from "./asset";
import type { MediaStore } from "./media-store";
import { readCapped, type Budget } from "./zip-read";

/** `reserve` and `opened` may be missing where nothing is saved afterwards. `hold` is what a tab has instead of `reserve`:
 *  a name for every video the file lacks (MediaStore.forTab()). */
export type MediaSink = Pick<MediaStore, "put"> & Partial<Pick<MediaStore, "reserve" | "opened">> & { hold?(name: string, damaged: boolean): Promise<string> };
export type MediaSource = Pick<MediaStore, "get">;

/** The video elements that name their content, on the pages and the master. */
export function mediaSlots(deck: unknown): { media: string }[] {
	if (!isObj(deck)) return [];
	const lists = [...arr(deck.pages), deck.master].map((p) => (isObj(p) ? arr(p.elements) : []));
	return lists.flat().filter((el) => isObj(el) && el.type === "video" && el.mode !== "online" && isMediaName(el.media)) as { media: string }[];
}

/** The names of all videos in `deck`, each once, in the order they come. */
export const mediaNames = (deck: unknown): string[] => Array.from(new Set(mediaSlots(deck).map((slot) => slot.media)));

/** What is to be written into the container of `deck`. One the store does not have is left out: its name stays in the
 *  deck, and the file opens as any other. */
export async function mediaFiles(deck: unknown, from: MediaSource | undefined): Promise<Map<string, Uint8Array>> {
	const files = new Map<string, Uint8Array>();
	for (const name of mediaNames(deck)) {
		const blob = from?.get(name);
		if (blob) files.set(name, new Uint8Array(await blob.arrayBuffer()));
	}
	return files;
}

/* JSZip keeps how an entry is packed to itself; the public type has no word for it. */
const isStored = (entry: JSZip.JSZipObject): boolean => (entry as unknown as { _data?: { compression?: { magic?: string } } })._data?.compression?.magic === "\x00\x00";

/** Moves the videos of an opened container to `to`, and gives the deck the names they have there. `data` is what the
 *  container was read from: what was found is remembered for it.
 *
 *  An entry that is stored comes out as long as it is in the file, so it does not count against `packed`, which guards
 *  against what unpacks to far more than the file. All of them together are held to the size of the file: a directory
 *  can name the same bytes many times. */
export async function takeMedia(deck: unknown, zip: JSZip, data: object & { byteLength: number }, packed: Budget, to: MediaSink): Promise<void> {
	const stored: Budget = { total: data.byteLength, left: data.byteLength };
	const names = new Map<string, string>();
	const missing = new Map<string, string>();
	const damaged: string[] = [];
	for (const name of mediaNames(deck)) {
		const entry = zip.file(ASSET_DIR + name);
		const bytes = entry && (await unpacked(entry, isStored(entry) ? stored : packed));
		if (bytes) {
			names.set(name, await to.put(name, bytes));
			continue;
		}
		/* In a tab it gets a name of its own before anyone sees the deck: what it stands for can turn out later, and then only
		   the content is filled in, because the deck must not change under the person's hands. Elsewhere the name is enough to
		   find the video in the store when it can only mean that one: not when the file has a damaged one of its own, or when
		   it is numbered, which says nothing outside this file. */
		const unsure = entry !== null || mediaNameParts(name)?.numbered;
		const at = (await (to.hold ? to.hold(name, entry !== null) : unsure && to.reserve?.(name))) || name;
		missing.set(name, at);
		if (entry) damaged.push(at);
	}
	for (const slot of mediaSlots(deck)) slot.media = names.get(slot.media) ?? missing.get(slot.media) ?? slot.media;
	to.opened?.(data, { names, missing, damaged });
}

/** Null for an entry that is damaged. */
async function unpacked(entry: JSZip.JSZipObject, budget: Budget): Promise<Uint8Array | null> {
	try {
		return await readCapped(entry, budget.total, budget);
	} catch (e) {
		if (e instanceof DeckError) throw e;
		return null;
	}
}
