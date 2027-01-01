/* One open `.deck` tab: reads the file, hands the deck to the editor and takes the editor away
 * again. Everything it needs from Obsidian is passed in, so it runs in a test DOM; deck-view.ts is
 * the thin Obsidian view around it.
 *
 * Without `docs` the tab only reads: the only thing it can ask of the file is readFile(), and there is no write path
 * and no working copy (T05). With `docs` (W05) it also keeps a DeckDoc (deck-doc.ts) for the file: the marker for
 * unsaved edits, saving, and the working copy with its offer to restore when the deck is opened. */
import { deckFromBytes } from "../core/io/container";
import type { Deck } from "../core/model/types";
import { chosenView, enterTyped, followWindow, mount, openView, setUnsaved, typedUnfinished, typedWaiting, type ChosenView, type EditorInstance } from "../editor/index";
import type { EditorServices, EditorSettings } from "../editor/types";
import { DeckDoc, type DocDeps, type SaveResult } from "./deck-doc";
import { stringsFor } from "./i18n";
import { keepClearOfStatusBar, type StatusBarRoom } from "./status-bar-room";

export interface TabHost {
	/** Obsidian's interface language as its full code (for example "zh-TW"). */
	readonly lang: string;
	/** Prefix for the ids the slide defines; unique per tab. */
	readonly idPrefix: string;
	/** Whether this tab's view is the active one: keys and selection changes are only for it. */
	isActive(): boolean;
	readFile(): Promise<ArrayBuffer>;
	/** True when another tab already has this deck (one-tab.ts could not keep it to one): the working copy is that
	 *  tab's, so this one does not ask about it and cannot throw it away. */
	hasTwin?(): boolean;
}

/** What the plugin's settings give the editor. Kept apart from TabHost: the host is everything the tab can
 *  reach for the file, and a test holds it to read-only (T05). */
export interface TabSettings {
	/** The user's preferences the editor starts from, asked for each time an editor is mounted. */
	settings(): EditorSettings;
	/** What only the shell can do for the editor (keeping the grid settings, the new-deck defaults, ...). */
	readonly services: EditorServices;
	/** True once the plugin is unloading: no editor is mounted after that. */
	unloaded?(): boolean;
}

/** What a tab needs besides reading, to save and keep working copies: DocDeps without the editor and what is typed in it, which the tab itself supplies. */
export type TabDocs = Omit<DocDeps, "editor" | "enterTyped" | "hasTwin">;

export class EditorTab {
	private ed: EditorInstance | null = null;
	private readonly doc: DeckDoc | null;
	private pending: Promise<void> = Promise.resolve();
	/** Bumped by every open() and close(): a read or mount that finishes under an old number is dropped. */
	private turn = 0;
	private broken = false;
	/** Whether another tab had the deck when this one first read it. Kept while the tab has this file: reading it
	 *  again (a change outside) must not take the copy away from the tab that had it first. */
	private second: boolean | null = null;
	/** The zoom or fit the person chose on this file, kept while the editor is mounted again (K30). */
	private view: ChosenView | null = null;
	/** Room for Obsidian's status bar over the tab's corner; watched while the tab has an editor. */
	private room: StatusBarRoom | null = null;

	constructor(
		private readonly root: HTMLElement,
		private readonly host: TabHost,
		private readonly prefs?: TabSettings,
		private readonly docs?: TabDocs,
	) {
		/* The mark in the tab title and the editor's save button follow the same flag. */
		const marker = (dirty: boolean) => {
			docs?.marker(dirty);
			if (this.ed) setUnsaved(this.ed, dirty);
		};
		this.doc = docs ? new DeckDoc({ ...docs, editor: () => this.ed, enterTyped: () => this.enterTyped(), marker, hasTwin: () => host.hasTwin?.() ?? false }) : null;
	}

	/** Whether the tab shows that the deck could not be read, in place of an editor. */
	get failed(): boolean {
		return this.broken;
	}

	/** Resolves when what open() started in the background is over: the question about an unsaved copy, and putting it back. */
	get settled(): Promise<void> {
		return this.pending;
	}

	get dirty(): boolean {
		return this.doc?.isDirty ?? false;
	}

	/** The fingerprint of the file as this tab last read or wrote it; null without `docs`. */
	get knownDiskHash(): string | null {
		return this.doc?.knownDiskHash ?? null;
	}

	/** Writes the deck into the file when it is different from it (Mod+S, the Save command, the toolbar button). */
	save(): Promise<SaveResult> {
		this.enterTyped();
		return this.doc ? this.doc.save() : Promise.resolve("unchanged");
	}

	/** Whether the editor holds edits the file does not, looked at now; text in a field that was not left counts. */
	get hasUnsaved(): boolean {
		const doc = this.doc;
		return !!doc && (doc.hasChanges() || (!!this.ed && typedWaiting(this.ed)));
	}

	/** Before the tab is closed or shows another file: asks what to do with unsaved edits. True when leaving may go ahead. */
	confirmLeave(): Promise<boolean> {
		this.enterTyped();
		return this.doc ? this.doc.confirmLeave() : Promise.resolve(true);
	}

	/* A field writes into the deck only when it is left; before the deck is saved, asked about or copied, what is
	   typed in one is entered. Not part of currentDeck(), which runs at every pause in typing. */
	private enterTyped(): boolean {
		if (!this.ed || !this.doc) return false;
		enterTyped(this.ed);
		return typedUnfinished(this.ed);
	}

	/** The vault says the file was modified: shows the file again, or asks first when the tab has unsaved edits (T03). */
	async onDiskChanged(): Promise<void> {
		if ((await this.doc?.externalChange()) === "reload") await this.open();
	}

	/** The tab's window is closing: whatever is being asked about the file is answered by nobody (deck-doc.ts). */
	abandonQuestions(): void {
		this.doc?.abandon();
	}

	/** The app is quitting: the working copy is brought up to date and the tab goes on; null when there is nothing to do. */
	flushCopy(): Promise<void> | null {
		this.enterTyped();
		return this.doc?.flush() ?? null;
	}

	/** Before the tab goes away or shows another file: brings the working copy up to date. Call it before close(). */
	async shutdown(): Promise<void> {
		this.enterTyped();
		/* Not waiting for `pending`: it may be a question the person has not answered, and ending the doc is what makes its answer count for nothing. */
		await this.doc?.shutdown();
	}

	/** The deck as the editor holds it now (edits not yet saved and text still being typed included); null when no editor is mounted. */
	currentDeck(): Deck | null {
		return this.ed?.currentDeck() ?? null;
	}

	get editor(): EditorInstance | null {
		return this.ed;
	}

	/** Loads the file into this tab, replacing what it showed. A deck that cannot be read leaves a
	 *  message in its place. */
	async open(): Promise<void> {
		const mine = ++this.turn;
		this.broken = false;
		this.unmount();
		try {
			const bytes = await this.host.readFile();
			const deck = await deckFromBytes(bytes, {}, this.docs?.media?.forTab());
			if (mine !== this.turn || !(await this.mountDeck(deck, mine))) return;
			if (this.doc) {
				const second = (this.second ??= this.host.hasTwin?.() ?? false);
				this.doc.begin(bytes, second);
				this.pending = second ? Promise.resolve() : this.offerRestore(mine);
			}
		} catch (e) {
			if (mine !== this.turn) return;
			this.showError(e instanceof Error ? e.message : String(e));
		}
	}

	/** Whether what was started as `mine` is to draw nothing: the tab was closed or reopened, or the plugin is
	 *  unloading. A slide drawn after that would put back the stylesheets the unload takes out. */
	private stale(mine: number): boolean {
		return mine !== this.turn || (this.prefs?.unloaded?.() ?? false);
	}

	/** Mounts the editor on `deck`; false when it is not wanted any more (a new editor is dropped). */
	private async mountDeck(deck: unknown, mine: number): Promise<boolean> {
		if (this.stale(mine)) return false;
		/* Only the active tab takes the focus: a tab restored in the background must not steal it. */
		const { host, prefs } = this;
		const media = this.docs?.media;
		const ed = await mount(this.root, {
			deck,
			lang: host.lang,
			idPrefix: host.idPrefix,
			focus: host.isActive(),
			onChange: () => this.doc?.changed(),
			...(prefs ? { settings: prefs.settings() } : {}),
			services: { ...prefs?.services, ...(media ? { media } : {}), ...(this.doc ? { save: () => void this.save() } : {}) },
		});
		if (this.stale(mine)) {
			ed.destroy();
			return false;
		}
		this.ed = ed;
		followWindow(ed); // the tab may have been moved while the first page was being drawn
		setUnsaved(ed, this.doc?.isDirty ?? false); // a change made before this editor replaced the last one
		(this.room ??= keepClearOfStatusBar(this.root)).measure();
		openView(ed, this.view);
		return true;
	}

	/** Asks about an unsaved copy of this deck; when it is to be put back, the editor is mounted again on the copy's
	 *  deck, on the first page that was changed (F13). That answer is the only thing that replaces the editor here. */
	private async offerRestore(mine: number): Promise<void> {
		const doc = this.doc;
		const r = await doc?.offer(() => void (this.stale(mine) || this.unmount()));
		if (doc && !r && !this.ed && !this.stale(mine)) return this.open(); // the copy could not be taken up
		/* Disabling the plugin closes the question, which counts as "restore": the copy stays for the next time. */
		if (!doc || !r || this.stale(mine)) return;
		try {
			this.unmount();
			if (!(await this.mountDeck(r.deck, mine))) return;
			doc.restored(r);
		} catch (e) {
			if (mine !== this.turn) return;
			/* A copy that cannot be shown is kept aside (F09); then the file is what there is to show. */
			if (await doc.restoreFailed(e)) await this.open();
			else if (mine === this.turn) this.showError(e instanceof Error ? e.message : String(e));
			return;
		}
		/* Not in the try: the copy is in the editor, and trouble with the page must not have it moved aside. */
		const changed = this.ed?.deck.pages[doc.changedPage()]?.id;
		if (changed !== undefined) this.ed?.openPage(changed);
	}

	/** Takes the editor away and empties the tab. */
	close(): void {
		this.turn++;
		this.second = null;
		this.unmount();
		this.view = null;
		this.room?.stop();
		this.room = null;
	}

	/** A key Obsidian's Scope received; true when the editor used it. */
	handleKey(e: KeyboardEvent): boolean {
		return this.host.isActive() && this.ed !== null && this.ed.handleKey(e);
	}

	handleSelectionChange(): void {
		if (this.host.isActive()) this.ed?.handleSelectionChange();
	}

	/** The tab's DOM is in another window now (T10): the editor and the status bar watch follow it. */
	windowChanged(): void {
		if (!this.ed) return;
		followWindow(this.ed);
		this.room?.stop();
		(this.room = keepClearOfStatusBar(this.root)).measure();
	}

	private unmount(): void {
		if (this.ed) this.view = chosenView(this.ed);
		this.ed?.destroy();
		this.ed = null;
		this.root.replaceChildren();
		this.root.classList.remove("deckjson-root", "deckjson-editor");
	}

	private showError(reason: string): void {
		this.broken = true;
		const msg = this.root.ownerDocument.createElement("div");
		msg.className = "deckjson-view-error";
		msg.textContent = stringsFor(this.host.lang).failed(reason);
		this.root.replaceChildren(msg);
	}
}
