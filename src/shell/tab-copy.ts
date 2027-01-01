/* What a tab knows about its working copy, and how it is written and removed (W05; apart from deck-doc.ts to keep that
 * file within its size limit). ⚠ Everything asked of the copies passes the tab along: the path may be another deck's by
 * now (working-copy.ts). */
import { deckToBytes } from "../core/io/container";
import type { KeepVideos } from "./copy-videos";
import { toBuffer } from "./deck-write";
import type { DocDeps } from "./doc-types";

export class TabCopy {
	/** A copy of this deck may be on disk. */
	known = false;
	/** The deck the copy on disk was last written from; null when that is not known. */
	from: unknown = null;

	constructor(private readonly d: Pick<DocDeps, "copies" | "path" | "now">, private readonly tab: object) {}

	forget(): void {
		this.known = false;
		this.from = null;
	}

	/** `saved`: the deck is in the file, and the copy is only there for its videos. */
	async write(first: string, deck: object, baseHash: string, keep: KeepVideos | undefined, saved = false): Promise<void> {
		const bytes = toBuffer(await deckToBytes(deck));
		/* The path as it is now: a rename while the bytes were being made has moved the copy already (F12). */
		const path = this.d.path() ?? first;
		await this.d.copies.write({ path, savedAt: this.d.now?.() ?? Date.now(), baseHash, bytes, ...(saved ? { saved } : {}) }, this.tab, keep);
		this.known = true;
		this.from = deck;
	}

	async clear(path: string): Promise<void> {
		await this.d.copies.clear(path, this.tab);
		this.forget();
	}

	/** What the copy was written from, if that is still there as the tab's. */
	get current(): unknown {
		return this.d.copies.holds?.(this.tab) === false ? null : this.from;
	}
}
