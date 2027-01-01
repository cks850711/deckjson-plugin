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
import { assetHash, sameBytes } from "./asset";

async function holds(blob: Blob, bytes: Uint8Array): Promise<boolean> {
	return blob.size === bytes.length && sameBytes(new Uint8Array(await blob.arrayBuffer()), bytes);
}

export class MediaStore {
	private readonly kept = new Map<string, Blob>();
	/** One at a time: two decks opened together may bring different videos under one name. */
	private chain: Promise<unknown> = Promise.resolve();

	get(name: string): Blob | undefined {
		return this.kept.get(name);
	}

	/** Keeps a video that came under `name`, and returns the name it has from now on: another one, numbered, when that
	 *  one is a different video's here. The same bytes again get the name they have. */
	put(name: string, bytes: Uint8Array): Promise<string> {
		const next = this.chain.then(() => this.place(name, bytes));
		this.chain = next.catch(() => undefined);
		return next;
	}

	/** Keeps a video that has no name yet. Null when a deck cannot hold files with this ending. */
	add(bytes: Uint8Array, ext: string): Promise<string | null> {
		const name = `${assetHash(bytes)}.${ext.toLowerCase()}`;
		return mediaNameParts(name) ? this.put(name, bytes) : Promise.resolve(null);
	}

	private async place(name: string, bytes: Uint8Array): Promise<string> {
		const parts = mediaNameParts(name);
		if (!parts) throw new Error(`not the name of a video: ${name.slice(0, 80)}`);
		let at = name;
		for (let n = 0, there = this.kept.get(at); there; there = this.kept.get(at)) {
			if (await holds(there, bytes)) return at;
			at = `${parts.hash}${n ? `-${String(n)}` : ""}.${parts.ext}`;
			n++;
		}
		this.kept.set(at, new Blob([bytes as BlobPart], { type: parts.mime }));
		return at;
	}
}
