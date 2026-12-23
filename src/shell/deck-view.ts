/* A `.deck` file opened in a tab: Obsidian's file view around one EditorTab (editor-tab.ts). One
 * view per tab, so two tabs each have their own editor. Without `api.docs` the view only reads the file; with it
 * (W05, saving-view.ts) the view also saves (Mod+S in the tab's Scope, the Save command), marks the tab title
 * while edits are unsaved, and keeps a working copy of them.
 *
 * The classes it extends come in as `api` instead of an import of "obsidian", whose package has no
 * code to load outside Obsidian: that keeps this file testable in Node with stand-ins. main.ts
 * passes the real ones. */
import type { Component, FileView, Plugin, Scope, TFile, WorkspaceLeaf } from "obsidian";
import { dialogStringsFor } from "./dialog-i18n";
import { registerEditorKeys } from "./editor-keys";
import type { SavingApi } from "./saving-view";
import type { ShellKit } from "./kit";
import type { SettingsStore } from "./settings";
import { tabView } from "./tab-view";

export const VIEW_TYPE_DECK = "deckjson-editor";
export const DECK_EXT = "deck";

/** The parts of the Obsidian API the view needs. */
export interface ObsidianApi extends SavingApi {
	readonly FileView: typeof FileView;
	readonly Scope: typeof Scope;
	getLanguage(): string;
	/** The plugin's settings; without it the editor starts from its own defaults and keeps nothing. */
	readonly settings?: SettingsStore;
	/** The dialogs, notices and vault the editor's services are built from (W04); without it the editor gets only
	 *  what the settings give (the grid and the new-deck defaults) and its file, dialog and message features say so. */
	readonly kit?: ShellKit;
	/** The caller registers the `.deck` extension itself (claim-deck.ts, T06), also taking it from another plugin. */
	readonly claimsExtension?: boolean;
}

/* Obsidian adds onWindowMigrated to every node; a host without it (a test DOM) just never tells the view. */
function onMigrated(el: HTMLElement, fn: () => void): () => void {
	const node: Partial<Pick<HTMLElement, "onWindowMigrated">> = el;
	return node.onWindowMigrated?.call(el, fn) ?? (() => undefined);
}

/* selectionchange only fires on the document the selection is in, so the view listens on the document
   its content is in now. A tab dragged into a pop-out window brings its DOM over to that window's
   document (Obsidian then calls onWindowMigrated): the listener for the new document is added then. The
   one on the old document stays but ignores the event, since a listener registered with registerDomEvent
   can only be taken off when the view unloads. One listener per document, however often it is told.
   The same call tells the editor to follow the tab into the new window (T10). */
class WindowWatch {
	private readonly docs = new Set<Document>();
	private stopMigration: (() => void) | null = null;

	constructor(
		private readonly view: Component,
		private readonly content: () => HTMLElement,
		private readonly onChange: () => void,
		private readonly onMoved: () => void,
	) {}

	start(): void {
		this.follow();
		this.stopMigration ??= onMigrated(this.content(), () => {
			this.follow();
			this.onMoved();
		});
	}

	stop(): void {
		this.stopMigration?.();
		this.stopMigration = null;
	}

	private follow(): void {
		const doc = this.content().ownerDocument;
		if (this.docs.has(doc)) return;
		this.docs.add(doc);
		this.view.registerDomEvent(doc, "selectionchange", () => {
			if (this.content().ownerDocument === doc) this.onChange();
		});
	}
}

export function createDeckViewClass(api: ObsidianApi) {
	return class DeckEditorView extends tabView(api, VIEW_TYPE_DECK) {
		private readonly windows = new WindowWatch(this, () => this.contentEl, () => this.tab?.handleSelectionChange(), () => this.tab?.windowChanged());

		constructor(leaf: WorkspaceLeaf) {
			super(leaf);
			this.navigation = true;
			this.scope = new api.Scope(this.app.scope);
			registerEditorKeys(this.scope, (e) => this.tab?.handleKey(e) ?? false);
			this.registerSave();
			this.registerGuards();
		}

		override getIcon(): string {
			return "presentation";
		}

		override canAcceptExtension(extension: string): boolean {
			return extension === DECK_EXT;
		}

		override async onLoadFile(file: TFile): Promise<void> {
			await super.onLoadFile(file);
			this.contentEl.classList.add("deckjson-view");
			this.windows.start();
			/* Another tab has this deck: this one reads nothing, not even the working copy, and is closed (one-tab.ts). */
			if (!this.tab && api.tabs?.claim(this) === false) return;
			await this.showDeck(file);
		}

		override async onClose(): Promise<void> {
			this.windows.stop();
			await super.onClose();
		}
	};
}

/** Makes Obsidian open `.deck` files in the editor view until the plugin unloads. Obsidian
 *  refuses a second registration of an extension with an exception; that is reported, not thrown,
 *  so the rest of the plugin (the embeds) still loads. */
export function registerDeckView(plugin: Plugin, api: ObsidianApi): void {
	const View = createDeckViewClass(api);
	plugin.registerView(VIEW_TYPE_DECK, (leaf) => new View(leaf));
	if (api.docs && api.kit) {
		const name = dialogStringsFor(api.kit.lang()).saveCommand;
		plugin.addCommand({
			id: "save",
			name,
			checkCallback: (checking) => {
				const view = plugin.app.workspace.getActiveViewOfType(View);
				if (view && !checking) void view.save();
				return view !== null;
			},
		});
	}
	if (api.claimsExtension) return;
	try {
		plugin.registerExtensions([DECK_EXT], VIEW_TYPE_DECK);
	} catch (e) {
		console.error(`[deckjson] cannot open .${DECK_EXT} files in the editor`, e);
	}
}
