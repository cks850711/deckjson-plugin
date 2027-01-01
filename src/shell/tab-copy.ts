/* What a tab knows about its working copy, and how it is written and removed (W05; apart from deck-doc.ts to keep that
 * file within its size limit). ⚠ Everything asked of the copies passes the tab along: the path may be another deck's by
 * now (working-copy.ts). */
import { deckToBytes } from "../core/io/container";
import type { KeepVideos } from "./copy-videos";
import { toBuffer } from "./deck-write";
import type { DocDeps } from "./doc-types";
import type { DocVideos } from "./doc-videos";

/** A tab whose deck is in its file: that deck, and the tab's place for a copy. "other": another tab keeps it. "stuck":
 *  it has a copy nobody can read, which is not to be touched. */
export interface SavedState {
	readonly deck: unknown;
	readonly baseHash: string;
	readonly slot: "own" | "other" | "stuck";
}

export class TabCopy {
	/** A copy of this deck may be on disk. */
	known = false;
	/** The deck the copy on disk was last written from; null when that is not known. */
	from: unknown = null;
	/** That copy is not under the path of the deck. */
	private apart = false;

	constructor(private readonly d: Pick<DocDeps, "copies" | "path" | "now">, private readonly tab: object, private readonly videos: DocVideos) {}

	forget(): void {
		this.known = this.apart = false;
		this.from = null;
	}

	/** `saved`: the deck is in the file, and the copy is only there for its videos; `apart`: see CopyStore.write(). */
	async write(first: string, deck: object, baseHash: string, keep: KeepVideos | undefined, saved = false, apart = false): Promise<void> {
		const bytes = toBuffer(await deckToBytes(deck));
		/* The path as it is now: a rename while the bytes were being made has moved the copy already (F12). */
		const path = this.d.path() ?? first;
		await this.d.copies.write({ path, savedAt: this.d.now?.() ?? Date.now(), baseHash, bytes, ...(saved ? { saved } : {}) }, this.tab, keep, apart);
		this.known = true;
		this.apart = (this.d.copies.place?.(this.tab) ?? path) !== path;
		this.from = deck;
	}

	/** Whether settle() has something to do for a tab whose deck `saved` is in the file. */
	unsettled(saved: unknown): boolean {
		return this.videos.owes() ? this.from !== saved : this.known;
	}

	/** THE place where a working copy goes or stays (V01), for a deck that is in its file: after a save, back at the saved
	 *  state, closed, given up, not put back. While the deck owes a video a copy is there, whether or not this tab has
	 *  written one before, has the place to itself, or failed the last time. */
	async settle(given: string, current: () => SavedState | null): Promise<void> {
		const s = current();
		const keep = s && (await this.videos.owed(s.deck));
		const now = current();
		if (!s || now?.deck !== s.deck) return; // saved again meanwhile, or another file is shown: that has its own turn
		const path = this.d.path() ?? given; // the deck may have been renamed meanwhile (F12)
		if (keep) {
			if (this.from !== s.deck) await this.write(path, s.deck as object, s.baseHash, keep, true, s.slot === "stuck");
		} else if (s.slot === "own" || this.from !== null) {
			await this.d.copies.clear(path, this.tab);
			this.forget();
		}
	}

	/** Where the copy is that settle() left for the videos of `saved`. */
	keptFor(saved: unknown): "here" | "apart" | "no" {
		return this.from !== saved ? "no" : this.apart ? "apart" : "here";
	}

	/** What the copy was written from, if that is still there as the tab's. */
	get current(): unknown {
		return this.d.copies.holds?.(this.tab) === false ? null : this.from;
	}
}
