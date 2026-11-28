/* A `.deck` file opened in a tab: Obsidian's file view around one EditorTab (editor-tab.ts). One
 * view per tab, so two tabs each have their own editor. The view only reads the file; nothing here
 * writes it (saving is a later stage).
 *
 * The classes it extends come in as `api` instead of an import of "obsidian", whose package has no
 * code to load outside Obsidian: that keeps this file testable in Node with stand-ins. main.ts
 * passes the real ones. */
import type { Component, FileView, Plugin, Scope, TFile, WorkspaceLeaf } from "obsidian";
import { EditorTab } from "./editor-tab";
import { registerEditorKeys } from "./editor-keys";

export const VIEW_TYPE_DECK = "deckjson-editor";
export const DECK_EXT = "deck";

/** The parts of the Obsidian API the view needs. */
export interface ObsidianApi {
	readonly FileView: typeof FileView;
	readonly Scope: typeof Scope;
	getLanguage(): string;
}

/* A prefix of its own for each tab's ids; the load tag separates tabs drawn before a reload of the
   plugin from those drawn after. */
const LOAD_TAG = Date.now().toString(36);
let viewsMade = 0;

/* The editor gets an element of its own inside the view's content, so the view's classes and
   whatever Obsidian puts there stay apart from the editor's. */
function editorRoot(contentEl: HTMLElement): HTMLElement {
	const root = contentEl.ownerDocument.createElement("div");
	contentEl.replaceChildren(root);
	return root;
}

/* selectionchange only fires on the document, so the view listens there (the document of its own
   window: a pop-out window has one of its own) and passes it on while it is the active tab. */
function watchSelection(view: Component, doc: Document, onChange: () => void): Document {
	view.registerDomEvent(doc, "selectionchange", onChange);
	return doc;
}

export function createDeckViewClass(api: ObsidianApi) {
	return class DeckEditorView extends api.FileView {
		private tab: EditorTab | null = null;
		private readonly idPrefix = `deckjson-v${LOAD_TAG}-${String(++viewsMade)}`;
		private watching: Document | null = null;

		constructor(leaf: WorkspaceLeaf) {
			super(leaf);
			this.navigation = true;
			this.scope = new api.Scope(this.app.scope);
			registerEditorKeys(this.scope, (e) => this.tab?.handleKey(e) ?? false);
		}

		getViewType(): string {
			return VIEW_TYPE_DECK;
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
			if (this.watching !== this.contentEl.ownerDocument) this.watching = watchSelection(this, this.contentEl.ownerDocument, () => this.tab?.handleSelectionChange());
			const tab = this.tab ?? (this.tab = new EditorTab(editorRoot(this.contentEl), {
				lang: api.getLanguage(),
				idPrefix: this.idPrefix,
				isActive: () => this.app.workspace.getActiveViewOfType(DeckEditorView) === this,
				readFile: () => this.app.vault.readBinary(this.file ?? file),
			}));
			await tab.open();
		}

		override async onUnloadFile(file: TFile): Promise<void> {
			this.tab?.close();
			await super.onUnloadFile(file);
		}

		override async onClose(): Promise<void> {
			this.tab?.close();
			this.tab = null;
			this.contentEl.replaceChildren();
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
	try {
		plugin.registerExtensions([DECK_EXT], VIEW_TYPE_DECK);
	} catch (e) {
		console.error(`[deckjson] cannot open .${DECK_EXT} files in the editor`, e);
	}
}
