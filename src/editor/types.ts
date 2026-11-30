/* What the shell (or a test page standing in for it) hands to DeckJsonEditor.mount(). */

/** Things only the shell can do. Every one is optional until an item needs it. */
export interface EditorServices {
	/** Lets the user pick a file; null when cancelled. `accept` is written like <input accept>. */
	pickFile?(accept: string): Promise<File | null>;
	/** Asks a yes/no question. */
	confirm?(message: string): Promise<boolean>;
	/** Shows a short message to the user. */
	notify?(message: string): void;
}

/** User preferences that are not part of the deck (grid, paste options, ...). The shell stores them;
 *  the editor only reads them. Filled in by the items that add each preference. */
export type EditorSettings = Readonly<Record<string, unknown>>;

export interface MountOptions {
	/** Deck JSON as read from the file. The editor normalizes its own copy and never mutates this. */
	deck: unknown;
	/** Interface language (BCP 47); Chinese for any "zh" code, English otherwise. */
	lang?: string;
	/** Prefix for ids the renderer creates; unique per open deck. */
	idPrefix?: string;
	/** View zoom: 1 draws one slide pixel per CSS pixel. */
	zoom?: number;
	settings?: EditorSettings;
	services?: EditorServices;
	/** Take the keyboard focus when the editor is ready, so a paste reaches it (default true). A shell that
	 *  mounts a tab in the background passes false. */
	focus?: boolean;
}
