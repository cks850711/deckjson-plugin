/* One open `.deck` tab: reads the file, hands the deck to the editor and takes the editor away
 * again. Everything it needs from Obsidian is passed in, so it runs in a test DOM; deck-view.ts is
 * the thin Obsidian view around it.
 *
 * The tab only reads. The only thing it can ask of the file is readFile(); there is no write path
 * and no working copy (saving belongs to a later stage). */
import { deckFromBytes } from "../core/io/container";
import { mount, type EditorInstance } from "../editor/index";
import type { EditorServices, EditorSettings } from "../editor/types";
import { stringsFor } from "./i18n";

export interface TabHost {
	/** Obsidian's interface language as its full code (for example "zh-TW"). */
	readonly lang: string;
	/** Prefix for the ids the slide defines; unique per tab. */
	readonly idPrefix: string;
	/** Whether this tab's view is the active one: keys and selection changes are only for it. */
	isActive(): boolean;
	readFile(): Promise<ArrayBuffer>;
}

/** What the plugin's settings give the editor. Kept apart from TabHost: the host is everything the tab can
 *  reach for the file, and a test holds it to read-only (T05). */
export interface TabSettings {
	/** The user's preferences the editor starts from, asked for each time an editor is mounted. */
	settings(): EditorSettings;
	/** What only the shell can do for the editor (keeping the grid settings, the new-deck defaults, ...). */
	readonly services: EditorServices;
}

export class EditorTab {
	private ed: EditorInstance | null = null;
	/** Bumped by every open() and close(): a read or mount that finishes under an old number is dropped. */
	private turn = 0;

	constructor(
		private readonly root: HTMLElement,
		private readonly host: TabHost,
		private readonly prefs?: TabSettings,
	) {}

	get editor(): EditorInstance | null {
		return this.ed;
	}

	/** Loads the file into this tab, replacing what it showed. A deck that cannot be read leaves a
	 *  message in its place. */
	async open(): Promise<void> {
		const mine = ++this.turn;
		this.unmount();
		try {
			const deck = await deckFromBytes(await this.host.readFile());
			if (mine !== this.turn) return;
			/* Only the active tab takes the focus: a tab restored in the background must not steal it. */
			const { host, prefs } = this;
			const ed = await mount(this.root, {
				deck,
				lang: host.lang,
				idPrefix: host.idPrefix,
				focus: host.isActive(),
				...(prefs ? { settings: prefs.settings(), services: prefs.services } : {}),
			});
			if (mine !== this.turn) {
				ed.destroy();
				return;
			}
			this.ed = ed;
		} catch (e) {
			if (mine !== this.turn) return;
			this.showError(e instanceof Error ? e.message : String(e));
		}
	}

	/** Takes the editor away and empties the tab. */
	close(): void {
		this.turn++;
		this.unmount();
	}

	/** A key Obsidian's Scope received; true when the editor used it. */
	handleKey(e: KeyboardEvent): boolean {
		return this.host.isActive() && this.ed !== null && this.ed.handleKey(e);
	}

	handleSelectionChange(): void {
		if (this.host.isActive()) this.ed?.handleSelectionChange();
	}

	private unmount(): void {
		this.ed?.destroy();
		this.ed = null;
		this.root.replaceChildren();
		this.root.classList.remove("deckjson-root", "deckjson-editor");
	}

	private showError(reason: string): void {
		const msg = this.root.ownerDocument.createElement("div");
		msg.className = "deckjson-view-error";
		msg.textContent = stringsFor(this.host.lang).failed(reason);
		this.root.replaceChildren(msg);
	}
}
