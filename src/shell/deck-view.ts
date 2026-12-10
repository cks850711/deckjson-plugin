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
import { EditorTab, type TabSettings } from "./editor-tab";
import { registerEditorKeys } from "./editor-keys";
import { savingView, type SavingApi } from "./saving-view";
import type { ShellKit } from "./kit";
import { editorServices, type TabContext } from "./services";
import type { SettingsStore } from "./settings";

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

/* Obsidian adds onWindowMigrated to every node; a host without it (a test DOM) just never tells the view. */
function onMigrated(el: HTMLElement, fn: () => void): () => void {
	const node: Partial<Pick<HTMLElement, "onWindowMigrated">> = el;
	return node.onWindowMigrated?.call(el, fn) ?? (() => undefined);
}

/* selectionchange only fires on the document the selection is in, so the view listens on the document
   its content is in now. A tab dragged into a pop-out window brings its DOM over to that window's
   document (Obsidian then calls onWindowMigrated): the listener for the new document is added then. The
   one on the old document stays but ignores the event, since a listener registered with registerDomEvent
   can only be taken off when the view unloads. One listener per document, however often it is told. */
class SelectionWatch {
	private readonly docs = new Set<Document>();
	private stopMigration: (() => void) | null = null;

	constructor(
		private readonly view: Component,
		private readonly content: () => HTMLElement,
		private readonly onChange: () => void,
	) {}

	start(): void {
		this.follow();
		this.stopMigration ??= onMigrated(this.content(), () => this.follow());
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

/* What the editor is mounted with: its start values from the plugin's settings, and the services (the places it reports
   changes to, and what only the shell can do). `dispose` answers whatever the services still wait for. */
function tabSettings(store: SettingsStore | undefined, kit: ShellKit | undefined, ctx: TabContext): { prefs: TabSettings; dispose: () => void; signal: () => AbortSignal } | undefined {
	if (!store && !kit) return undefined;
	const { services, dispose, signal } = editorServices(store, kit, ctx);
	return { prefs: { settings: () => store?.editorSettings() ?? {}, services }, dispose, signal };
}

export function createDeckViewClass(api: ObsidianApi) {
	return class DeckEditorView extends savingView(api, VIEW_TYPE_DECK) {
		private disposeServices: (() => void) | null = null;
		private readonly idPrefix = `deckjson-v${LOAD_TAG}-${String(++viewsMade)}`;
		private readonly selection = new SelectionWatch(this, () => this.contentEl, () => this.tab?.handleSelectionChange());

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
			this.selection.start();
			if (!this.tab) {
				const made = tabSettings(api.settings, api.kit, { doc: () => this.contentEl.ownerDocument, deckPath: () => this.file?.path ?? null });
				this.disposeServices = made?.dispose ?? null;
				this.tab = new EditorTab(editorRoot(this.contentEl), {
					lang: api.getLanguage(),
					idPrefix: this.idPrefix,
					isActive: () => this.app.workspace.getActiveViewOfType(DeckEditorView) === this,
					readFile: () => this.app.vault.readBinary(this.file ?? file),
				}, made?.prefs, made ? this.docsFor(made.signal) : undefined);
			}
			await this.tab.open();
		}

		override async onUnloadFile(file: TFile): Promise<void> {
			await this.tab?.shutdown();
			this.tab?.close();
			this.disposeServices?.();
			await super.onUnloadFile(file);
		}

		override async onClose(): Promise<void> {
			this.selection.stop();
			await this.tab?.shutdown();
			this.tab?.close();
			this.disposeServices?.();
			this.disposeServices = null;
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
