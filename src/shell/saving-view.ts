/* The saving half of a deck tab's Obsidian view (W05), a base class for the view in deck-view.ts: Mod+S, the
 * title mark for unsaved edits, and what the tab's DeckDoc needs from the vault (the file, the working copies, the
 * dialogs, the timers). Without `api.docs` and `api.kit` it registers nothing and the tab only reads. */
import type { FileView, TFile } from "obsidian";
import type { Timers } from "./deck-doc";
import { docUi } from "./doc-ui";
import type { EditorTab, TabDocs } from "./editor-tab";
import { registerSaveKey } from "./editor-keys";
import { installGuards, type GuardHost } from "./view-guards";
import type { ShellKit } from "./kit";
import type { CopyStore } from "./working-copy";

export interface SavingApi {
	readonly FileView: typeof FileView;
	readonly kit?: ShellKit;
	/** Saving and working copies. Needs `kit` too (the questions and notices); without both the view only reads. */
	readonly docs?: {
		readonly copies: CopyStore;
		readonly timers: Timers;
	};
}

export function savingView(api: SavingApi, viewType: string) {
	return class SavingView extends api.FileView {
		protected tab: EditorTab | null = null;
		private unsaved = false;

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

		protected registerSave(): void {
			if (api.docs && api.kit && this.scope) registerSaveKey(this.scope, () => void this.save());
		}

		/** T03: asks before this tab is closed or shows another file with unsaved edits; follows changes of the file made outside. */
		protected registerGuards(): void {
			if (api.docs && api.kit) installGuards(this as unknown as GuardHost);
		}

		/** What the tab needs to save and keep working copies; `signal` ends the tab's questions when it goes away. */
		protected docsFor(signal: () => AbortSignal): TabDocs | undefined {
			const { docs, kit } = api;
			if (!docs || !kit) return undefined;
			const path = () => this.file?.path ?? null;
			const where = () => ({ doc: this.contentEl.ownerDocument, signal: signal() });
			return {
				file: { read: () => this.app.vault.readBinary(this.fileOrThrow()), write: (bytes) => this.app.vault.modifyBinary(this.fileOrThrow(), bytes) },
				copies: docs.copies,
				timers: docs.timers,
				ui: docUi(kit, path, where),
				path,
				marker: (dirty) => this.mark(dirty),
			};
		}

		private fileOrThrow(): TFile {
			if (!this.file) throw new Error("this tab has no file");
			return this.file;
		}

		private mark(dirty: boolean): void {
			this.unsaved = dirty;
			/* Obsidian redraws the tab header from getDisplayText() when asked; the method is not in the typings. */
			(this.leaf as unknown as { updateHeader?(): void }).updateHeader?.();
		}
	};
}
