/* The life of the editor tab inside a deck view, a class between SavingView (saving-view.ts) and the view in
 * deck-view.ts: the EditorTab is made when the view first reads its file and goes when the view closes or shows
 * another file. It is also what the view offers as one of the tabs of one-tab.ts (F08). */
import type { TFile } from "obsidian";
import type { ObsidianApi } from "./deck-view";
import { EditorTab, type TabSettings } from "./editor-tab";
import type { ShellKit } from "./kit";
import type { DeckTabView } from "./one-tab";
import { savingView } from "./saving-view";
import { editorServices, type TabContext } from "./services";
import type { SettingsStore } from "./settings";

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

/* What the editor is mounted with: its start values from the plugin's settings, and the services (the places it reports
   changes to, and what only the shell can do). `dispose` answers whatever the services still wait for. */
function tabSettings(store: SettingsStore | undefined, kit: ShellKit | undefined, ctx: TabContext): { prefs: TabSettings; dispose: () => void; signal: () => AbortSignal } | undefined {
	if (!store && !kit) return undefined;
	const { services, dispose, signal } = editorServices(store, kit, ctx);
	return { prefs: { settings: () => store?.editorSettings() ?? {}, services, unloaded: () => kit?.disposed() ?? false }, dispose, signal };
}

export function tabView(api: ObsidianApi, viewType: string) {
	return class TabView extends savingView(api, viewType) implements DeckTabView {
		private disposeServices: (() => void) | null = null;
		private readonly idPrefix = `deckjson-v${LOAD_TAG}-${String(++viewsMade)}`;

		abandonServices(): void {
			this.disposeServices?.();
		}

		/** Reads `file` into the view's editor, making the editor tab the first time. */
		protected async showDeck(file: TFile): Promise<void> {
			if (!this.tab) {
				const made = tabSettings(api.settings, api.kit, { doc: () => this.contentEl.ownerDocument, deckPath: () => this.file?.path ?? null, asking: () => this.endShow() });
				this.disposeServices = made?.dispose ?? null;
				this.tab = new EditorTab(editorRoot(this.contentEl), {
					lang: api.getLanguage(),
					idPrefix: this.idPrefix,
					isActive: () => this.app.workspace.getActiveViewOfType(TabView) === this,
					readFile: () => this.app.vault.readBinary(this.file ?? file),
					hasTwin: () => api.tabs?.hasTwin(this) ?? false,
				}, made?.prefs, made ? this.docsFor(made.signal) : undefined);
			}
			await this.tab.open();
		}

		loadDeck(): void {
			if (this.file) void this.showDeck(this.file);
		}

		retryIfFailed(): void {
			if (this.tab?.failed) void this.tab.open();
		}

		override async onUnloadFile(file: TFile): Promise<void> {
			await this.tab?.shutdown();
			this.tab?.close();
			this.disposeServices?.();
			await super.onUnloadFile(file);
		}

		override async onClose(): Promise<void> {
			/* Given up at once: the deck may be opened again while this view is still writing its working copy. */
			api.tabs?.release(this);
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
