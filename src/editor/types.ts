/* What the shell (or a test page standing in for it) hands to DeckJsonEditor.mount(). */
import type { MediaStore } from "../core/io/media-store";
import type { GridSettings } from "../core/model/grid";
import type { Profile } from "../core/model/profile";

/** A picture file being dragged inside the program around the editor (K90). */
export interface DraggedImage {
	/** The file as it is now; null when it cannot be read. */
	read(): Promise<File | null>;
}

/** Things only the shell can do. Every one is optional until an item needs it. */
export interface EditorServices {
	/** Lets the user pick a file; null when cancelled. `accept` is written like <input accept>. */
	pickFile?(accept: string): Promise<File | null>;
	/** What a drag without files over the slide would insert: a picture dragged from a list of files in the
	 *  program around the editor, or null when it is anything else, which is then left to that program (K90).
	 *  Asked on every dragover and once on the drop, so it only looks; the file is read afterwards. */
	draggedImage?(e: DragEvent): DraggedImage | null;
	/** Whether the editor is shown in a window of its own now and not in the main one. The editor does not ask at present. */
	inPopout?(): boolean;
	/** Asks a yes/no question. */
	confirm?(message: string): Promise<boolean>;
	/** Asks for a short text, with `def` filled in; null when cancelled (C01 asks for a map's name). */
	prompt?(message: string, def: string): Promise<string | null>;
	/** Shows a short message to the user. */
	notify?(message: string): void;
	/** Hands a file the editor made (a snapshot picture, a zip of them, K40) to the shell, which decides where
	 *  it goes (Obsidian writes it into the vault). The editor never starts a browser download itself. */
	saveFile?(name: string, data: Blob): Promise<void> | void;
	/** The contents of the videos of all open decks (V01). The deck the editor is given has only their names, and what it
	 *  reads from another file brings its videos here. Without it the videos of a merged deck are lost. */
	readonly media?: MediaStore;
	/** Hands every key of the program to `use` before the program's own shortcuts see it, until the function that is
	 *  returned is called (the slide show, P01). `use` says whether the key was used. Without it the show gets the keys
	 *  that reach its own element. */
	holdKeys?(use: (e: KeyboardEvent) => boolean): () => void;
	/** Opens a web, mail or telephone address that was pressed in the slide show (P01) outside the editor. */
	openLink?(url: string): void;
	/** Writes the deck into its file, as the save shortcut does (K47). With it the toolbar has a save button,
	 *  greyed until setUnsaved() says there is something to save. */
	save?(): void;
	/** The grid settings changed (K30): the shell keeps them and gives them back as `settings.grid` the next
	 *  time an editor is mounted. Called with a copy, after every change and never at mount. */
	saveGrid?(grid: GridSettings): void;
	/** Keeps `profile` as the settings a new deck starts from (K37), or forgets them when null. The shell stores
	 *  it with the plugin's settings and gives it back as `settings.profile`. Returns false when it could not
	 *  be kept; the editor then says so. */
	rememberProfile?(profile: Profile | null): boolean | Promise<boolean>;
}

/** User preferences that are not part of the deck (grid, paste options, ...). The shell stores them;
 *  the editor only reads them. Filled in by the items that add each preference. `grid` (K30) is the
 *  grid's settings as `services.saveGrid` last reported them. */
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
	/** Called after anything that may have changed the deck: a draw, an input, a pointer release, a paste. It says
	 *  "look again", not "it is different": the shell compares what currentDeck() gives with what it last saved.
	 *  Never called after destroy(). */
	onChange?: () => void;
}
