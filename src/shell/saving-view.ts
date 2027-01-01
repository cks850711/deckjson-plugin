/* The saving half of a deck tab's Obsidian view (W05), a base class for the view in deck-view.ts: Mod+S, the
 * title mark for unsaved edits, and what the tab's DeckDoc needs from the vault (the file, the working copies, the
 * dialogs, the timers). Without `api.docs` and `api.kit` it registers nothing and the tab only reads. */
import type { FileView, TFile } from "obsidian";
import type { MediaStore } from "../core/io/media-store";
import { endPresent } from "../editor/index";
import type { Timers } from "./deck-doc";
import { docUi } from "./doc-ui";
import { addExportButton, runExport } from "./export-run";
import type { SettingsStore } from "./settings";
import type { EditorTab, TabDocs } from "./editor-tab";
import { registerSaveKey } from "./editor-keys";
import { installGuards, type GuardHost } from "./view-guards";
import type { ShellKit } from "./kit";
import type { DeckTabs } from "./one-tab";
import type { CopyStore } from "./working-copy";

export interface SavingApi {
	readonly FileView: typeof FileView;
	readonly kit?: ShellKit;
	/** The export setting is read from here at each export; without it the defaults are used. */
	readonly settings?: Pick<SettingsStore, "value">;
	/** Saving and working copies. Needs `kit` too (the questions and notices); without both the view only reads. */
	readonly docs?: {
		readonly copies: CopyStore;
		readonly timers: Timers;
		/** One for all tabs (V01): a video pasted from one deck into another is found there. */
		readonly media?: MediaStore;
	};
	/** Keeps a deck to one tab (F08); without it every opening makes its own. */
	readonly tabs?: DeckTabs;
}

/** What the view gives to the tab's saving: the app's vault, the file and window as they are at each call. */
interface DocsView {
	app: { vault: { readBinary(f: TFile): Promise<ArrayBuffer>; modifyBinary(f: TFile, data: ArrayBuffer): Promise<void> } };
	file(): TFile | null;
	doc(): Document;
	mark(dirty: boolean): void;
	endShow(): void;
}

function docsOf(api: SavingApi, view: DocsView, signal: () => AbortSignal): TabDocs | undefined {
	const { docs, kit } = api;
	if (!docs || !kit) return undefined;
	const fileOrThrow = (): TFile => {
		const file = view.file();
		if (!file) throw new Error("this tab has no file");
		return file;
	};
	const path = () => view.file()?.path ?? null;
	return {
		file: { read: () => view.app.vault.readBinary(fileOrThrow()), write: (bytes) => view.app.vault.modifyBinary(fileOrThrow(), bytes) },
		copies: docs.copies,
		media: docs.media,
		timers: docs.timers,
		ui: docUi(kit, path, () => {
			view.endShow(); // it would cover the question
			return { doc: view.doc(), signal: signal() };
		}),
		path,
		marker: (dirty) => view.mark(dirty),
	};
}

export function savingView(api: SavingApi, viewType: string) {
	return class SavingView extends api.FileView {
		protected tab: EditorTab | null = null;
		private unsaved = false;
		private readonly exporting = { on: false };

		getViewType(): string {
			return viewType;
		}

		/** The tab's title carries a dot while edits are not in the file. */
		override getDisplayText(): string {
			const name = super.getDisplayText();
			return this.unsaved ? `\u25CF ${name}` : name;
		}

		/** Writes the deck into its file when it differs from it (Mod+S, the Save command). */
		async save(): Promise<void> {
			await this.tab?.save();
		}

		/** Mod+S, and the header button of the export (F07). */
		protected registerSave(): void {
			if (api.docs && api.kit && this.scope) registerSaveKey(this.scope, () => void this.save());
			addExportButton(this, api.kit, () => void this.exportPptx());
		}

		/** Exports the deck the tab holds now as a .pptx where the export setting says (F07). Not the file; nothing is saved. */
		exportPptx(): Promise<void> {
			return runExport(api, this.exporting, { deck: this.tab?.currentDeck() ?? null, deckPath: this.file?.path ?? null, doc: this.contentEl.ownerDocument });
		}

		/** T03: asks before this tab is closed or shows another file with unsaved edits; follows changes of the file made outside. */
		protected registerGuards(): void {
			if (api.docs && api.kit) installGuards(this as unknown as GuardHost, api.tabs);
		}

		/** What the tab needs to save and keep working copies; `signal` ends the tab's questions when it goes away. */
		protected docsFor(signal: () => AbortSignal): TabDocs | undefined {
			return docsOf(api, { app: this.app, file: () => this.file, doc: () => this.contentEl.ownerDocument, mark: (dirty) => this.mark(dirty), endShow: () => this.endShow() }, signal);
		}

		protected endShow(): void {
			if (this.tab?.editor) endPresent(this.tab.editor);
		}

		private mark(dirty: boolean): void {
			this.unsaved = dirty;
			/* Obsidian redraws the tab header from getDisplayText() when asked; the method is not in the typings. */
			(this.leaf as unknown as { updateHeader?(): void }).updateHeader?.();
		}
	};
}
