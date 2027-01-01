/* What the working copies are to the rest of the shell. How they are kept is in working-copy.ts, which exports these
 * again. */
import type { KeepVideos, VideoFiles } from "./copy-videos";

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
}

/** What the tab needs: look for, keep and drop the copy of one deck. */
export interface CopyStore {
	/** The last copy of `path` that was finished. Throws when there is one that cannot be read. From then on that copy
	 *  is the tab's. */
	read(path: string, tab?: object): Promise<WorkingCopy | null>;
	/** `keep`: the videos of its deck. One that cannot be kept is told there; the copy is written all the same. */
	write(copy: WorkingCopy, tab?: object, keep?: KeepVideos): Promise<void>;
	/** With `tab`: only what is its own. */
	clear(path: string, tab?: object): Promise<void>;
	/** The content of the video that the deck of `copy` calls `name`. "same": it is `known`. Null when it was not kept
	 *  or is not whole. */
	video?(copy: WorkingCopy, name: string, known?: Blob): Promise<ArrayBuffer | "same" | null>;
	/** Moves the copy read() looks at out of its place without reading it, so that no later write or clear reaches it;
	 *  read() then finds an earlier one if there is any. Where it is now, or null when there is no deck file to keep.
	 *  Throws when it cannot be moved. */
	setAside?(path: string, tab?: object): Promise<string | null>;
	/** Where the copy of `path` is kept, for telling the person. */
	location?(path: string, tab?: object): string;
	/** Whether the last copy the tab wrote or read is still there as its own. */
	holds?(tab: object): boolean;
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
