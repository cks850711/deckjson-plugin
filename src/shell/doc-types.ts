/* What a DeckDoc (deck-doc.ts) reaches: the file, the timers, the words and questions, and the rest of its
 * dependencies. Apart from the class only to keep that file within its size limit; deck-doc.ts exports them again. */
import type { EditorInstance } from "../editor/index";
import type { DeckLimits, KeptCopy } from "./copy-read";
import type { CopyStore } from "./working-copy";

/** Quiet time after a change before the tab looks at it, and before the working copy is written. */
export const LOOK_MS = 300;
export const COPY_MS = 2000;

export type SaveResult = "saved" | "unchanged" | "cancelled" | "failed";

/** What the tab does about a change of its file outside: nothing, show the file's content again, or go on with its own. */
export type DiskChange = "ignore" | "reload" | "keep";

/** A working copy the person chose to put back. */
export interface Restore {
	readonly deck: unknown;
	readonly baseHash: string;
}

export interface DocFile {
	read(): Promise<ArrayBuffer>;
	write(bytes: ArrayBuffer): Promise<void>;
}

export interface Timers {
	set(fn: () => void, ms: number): unknown;
	clear(handle: unknown): void;
}

/** What the person is told or asked; the words are the shell's (doc-ui.ts). */
export interface DocUi {
	/** `fileUnsafe`: the file may be left half written, because putting the old one back failed too.
	 *  `over`: the reason is that the deck unpacks to more than this ("256 MiB"), so nothing was written. */
	saveFailed(reason: string, fileUnsafe?: boolean, over?: string): void;
	copyFailed(reason: string): void;
	/** This tab holds a change that no working copy keeps: the copy of this deck is another tab's. */
	copyElsewhere?(): void;
	/** The copy found at open cannot be read; `kept` says where it is. */
	copyUnreadable(kept?: KeptCopy): void;
	/** True to put the working copy's edits back into the tab, false to throw them away. */
	askRestore(info: { savedAt: number; stale: boolean }): Promise<boolean>;
	/** True to write over a file that is not the one the edits were made on. */
	askOverwrite(): Promise<boolean>;
	/** The file changed outside while the tab holds unsaved edits: keep the tab's version, or load the file's. */
	askExternal(): Promise<"keep" | "load">;
	/** The tab is to be closed with unsaved edits. Closing the question is "cancel". */
	askLeave(): Promise<"save" | "discard" | "cancel">;
}

export interface DocDeps {
	editor(): EditorInstance | null;
	/** Writes what is typed in a field that was not left into the editor's deck. True when something typed cannot be
	 *  written yet (half a number, characters still being composed). */
	enterTyped?(): boolean;
	file: DocFile;
	copies: CopyStore;
	/** The vault path of the deck, or null when the tab has none. */
	path(): string | null;
	timers: Timers;
	ui: DocUi;
	/** The tab shows (true) or stops showing (false) that it holds edits the file does not. */
	marker(dirty: boolean): void;
	now?(): number;
	limits?: DeckLimits;
}
