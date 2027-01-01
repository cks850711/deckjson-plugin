/* What the working copies are to the rest of the shell. How they are kept is in working-copy.ts, which exports these
 * again. */
import type { FoundVideo, KeepVideos, KnownVideos, VideoFiles } from "./copy-videos";

export interface WorkingCopy {
	/** Vault path of the deck the edits belong to. */
	readonly path: string;
	/** Milliseconds since 1970 when the copy was written. */
	readonly savedAt: number;
	/** Fingerprint of the deck file as it was when the edits started (hash.ts); what "the file changed since" is judged against. */
	readonly baseHash: string;
	/** The edited deck as a .deck file, without its videos. */
	readonly bytes: ArrayBuffer;
	/** The files its videos are in, beside the copies (V01). Filled in by the store. */
	readonly videos?: VideoFiles;
	/** The files of those that were not there, or could not be looked at, when the copy was written. Filled in by the store. */
	readonly awaited?: VideoFiles;
	/** The files of the videos the deck file itself names and does not have, by their names in that file; they may be
	 *  others than in the deck of this copy. */
	readonly lacks?: VideoFiles;
	/** Nothing in it is unsaved: it is only kept for videos the deck file does not have and nobody could read when it
	 *  was saved. Nobody is asked about it. */
	readonly saved?: boolean;
}

/** What the tab needs: look for, keep and drop the copy of one deck. */
export interface CopyStore {
	/** The last copy of `path` that was finished. Throws when there is one that cannot be read. From then on that copy
	 *  is the tab's. */
	read(path: string, tab?: object): Promise<WorkingCopy | null>;
	/** `keep`: the videos of its deck. One that cannot be kept is told there; the copy is written all the same. `apart`: not
	 *  at its path, where something is that is not to be touched. */
	write(copy: WorkingCopy, tab?: object, keep?: KeepVideos, apart?: boolean): Promise<void>;
	/** With `tab`: only what is its own. */
	clear(path: string, tab?: object): Promise<void>;
	/** The video that the deck of `copy` calls `name`, looked for among the `known` ones too. Throws when it is there and
	 *  cannot be read now. */
	video?(copy: Pick<WorkingCopy, "videos" | "awaited">, name: string, known: KnownVideos): Promise<FoundVideo>;
	/** Moves the copy read() looks at out of its place without reading it, so that no later write or clear reaches it;
	 *  read() then finds an earlier one if there is any. Where it is now, or null when there is no deck file to keep.
	 *  Throws when it cannot be moved. */
	setAside?(path: string, tab?: object): Promise<string | null>;
	/** Where the copy of `path` is kept, for telling the person. */
	location?(path: string, tab?: object): string;
	/** Whether the last copy the tab wrote or read is still there as its own. */
	holds?(tab: object): boolean;
	/** The path the tab's copy is under: another one than its deck's when that was taken. */
	place?(tab: object): string | undefined;
	/** The tab is done with its deck: its copy is anyone's who opens the deck. */
	release?(tab: object): Promise<void>;
}

/** What the store asks of the plugin and tells it. */
export interface CopyHost {
	/** Whether the vault has no file at a path. */
	free?(path: string): boolean;
	/** While a deck was renamed, a copy kept for `path` turned out to be damaged and is now at `at`. */
	kept?(path: string, at: string): void;
}
