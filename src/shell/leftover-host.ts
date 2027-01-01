/* Connects the start-up reminder about left-over working copies (leftovers.ts) to Obsidian (T03): once the workspace has
 * been laid out, the copies are listed, and the questions are asked in the main window. */
import type { Plugin, TFile, WorkspaceLeaf } from "obsidian";
import type { MediaStore } from "../core/io/media-store";
import { VIEW_TYPE_DECK } from "./deck-view";
import { asFile } from "./doc-videos";
import type { VideoFiles } from "./copy-videos";
import { hashBytes } from "./hash";
import type { ShellKit } from "./kit";
import { leftoverUi } from "./leftover-ui";
import { recoverAsNew, remindLeftovers } from "./leftovers";
import { listCopies, type FolderCopyStore, type WorkingCopy } from "./working-copy";

/** The deck a tab shows, also when the tab has not loaded yet (Obsidian loads background tabs when they are first shown). */
function deckPathOf(leaf: WorkspaceLeaf): string | null {
	const loaded = (leaf.view as { file?: TFile | null }).file?.path;
	if (loaded) return loaded;
	const file = leaf.getViewState().state?.file;
	return typeof file === "string" ? file : null;
}

export function startLeftovers(plugin: Plugin, kit: ShellKit, dir: string, copies: Pick<FolderCopyStore, "read" | "write" | "clearSame" | "location" | "video" | "sweep">, media: MediaStore): void {
	const app = plugin.app;
	const exists = (path: string) => app.vault.getAbstractFileByPath(path) !== null;
	const gone = new WeakMap<WorkingCopy, VideoFiles>();
	plugin.app.workspace.onLayoutReady(() => {
		void copies.sweep();
		void remindLeftovers({
			list: () => listCopies(app.vault.adapter, dir),
			read: (path) => copies.read(path),
			clear: (_path, copy) => copies.clearSame(copy),
			asFile: (copy) => asFile(copies, media, copy, undefined, (files) => gone.set(copy, files)),
			owe: async (copy, made, bytes) => {
				const lacks = gone.get(copy);
				if (!lacks) return true;
				if (made !== copy.path && (await copies.read(made))) return false; // what is there is another deck's
				await copies.write({ path: made, savedAt: copy.savedAt, baseHash: hashBytes(bytes), bytes, lacks, saved: true });
				return true;
			},
			location: (path) => copies.location(path),
			exists,
			openPaths: () => app.workspace.getLeavesOfType(VIEW_TYPE_DECK).flatMap((leaf) => deckPathOf(leaf) ?? []),
			now: () => Date.now(),
			openDeck: async (path) => {
				const file = app.vault.getFileByPath(path);
				if (file) await app.workspace.getLeaf("tab").openFile(file);
			},
			recover: (path, bytes) =>
				recoverAsNew({
					exists,
					createFolder: async (folder) => void (await app.vault.createFolder(folder)),
					createBinary: async (target, data) => void (await app.vault.createBinary(target, data)),
				}, path, bytes),
			ui: leftoverUi(kit, () => app.workspace.containerEl.ownerDocument),
		});
	});
}
