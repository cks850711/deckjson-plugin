/* What a deck view does for T03, apart from the dialogs themselves: guards the tab's leaf against closing with unsaved
 * edits (leave-guard.ts) and tells the tab when the vault says its file was modified. A host without `register` or a
 * vault without events (a test DOM) simply gets neither. */
import type { TFile, Vault } from "obsidian";
import type { EditorTab } from "./editor-tab";
import { guardLeaf, type GuardedLeaf } from "./leave-guard";

/** The part of the Obsidian view this uses. */
export interface GuardHost {
	readonly leaf: GuardedLeaf;
	readonly app: { vault: Partial<Pick<Vault, "on">> };
	readonly file: TFile | null;
	readonly tab: EditorTab | null;
	register?(cb: () => void): void;
	registerEvent?(ref: ReturnType<Vault["on"]>): void;
}

export function installGuards(host: GuardHost): void {
	const { leaf } = host;
	if (typeof leaf.detach === "function" && typeof host.register === "function") {
		host.register(guardLeaf(leaf, {
			isCurrent: () => leaf.view === host,
			hasUnsaved: () => host.tab?.hasUnsaved ?? false,
			path: () => host.file?.path ?? null,
			confirmLeave: () => host.tab?.confirmLeave() ?? Promise.resolve(true),
		}));
	}
	const { vault } = host.app;
	if (typeof vault.on === "function" && typeof host.registerEvent === "function") {
		host.registerEvent(vault.on("modify", (file) => {
			if (file.path === host.file?.path) void host.tab?.onDiskChanged();
		}));
	}
}
