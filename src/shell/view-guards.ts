/* What a deck view does for T03, apart from the dialogs themselves: guards the tab's leaf against closing with unsaved
 * edits (leave-guard.ts), tells the tab when the vault says its file was modified, and has it write its working copy
 * when the app quits. A host without `register` or without events (a test DOM) simply gets none of these. */
import type { TFile, Vault, Workspace, WorkspaceLeaf } from "obsidian";
import type { EditorTab } from "./editor-tab";
import { guardLeaf, type GuardedLeaf } from "./leave-guard";
import type { DeckTabs, TabLeaf } from "./one-tab";

/** The part of the Obsidian view this uses. */
export interface GuardHost {
	readonly leaf: GuardedLeaf;
	readonly app: { vault: Partial<Pick<Vault, "on">>; workspace?: Partial<Pick<Workspace, "iterateAllLeaves" | "on">> };
	readonly file: TFile | null;
	readonly tab: EditorTab | null;
	/** Ends the questions and file windows the tab's services still wait for. */
	abandonServices?(): void;
	register?(cb: () => void): void;
	registerEvent?(ref: ReturnType<Vault["on"]>): void;
}

/* Whether the leaf is still in one of the windows' trees; true when that cannot be told. */
function inWorkspace(host: GuardHost, leaf: GuardedLeaf): boolean {
	const ws = host.app.workspace;
	if (!ws?.iterateAllLeaves) return true;
	let found = false;
	ws.iterateAllLeaves((each: WorkspaceLeaf) => {
		if ((each as unknown) === leaf) found = true;
	});
	return found;
}

export function installGuards(host: GuardHost, tabs?: DeckTabs): void {
	const { leaf } = host;
	if (typeof leaf.detach === "function" && typeof host.register === "function") {
		host.register(guardLeaf(leaf, {
			isCurrent: () => leaf.view === host,
			hasUnsaved: () => host.tab?.hasUnsaved ?? false,
			path: () => host.file?.path ?? null,
			confirmLeave: () => host.tab?.confirmLeave() ?? Promise.resolve(true),
			isGone: () => !inWorkspace(host, leaf),
			abandon: () => {
				host.tab?.abandonQuestions();
				host.abandonServices?.();
			},
			jumpInstead: (state) => tabs?.jump(leaf as unknown as TabLeaf, { type: state.type ?? "", state: state.state }) ?? null,
		}));
	}
	const { vault } = host.app;
	if (typeof vault.on === "function" && typeof host.registerEvent === "function") {
		host.registerEvent(vault.on("modify", (file) => {
			if (file.path === host.file?.path) void host.tab?.onDiskChanged();
		}));
	}
	const { workspace } = host.app;
	if (typeof workspace?.on === "function" && typeof host.registerEvent === "function") {
		/* Quitting and closing the main window detach no tab and unload nothing: this event is all there is, and Obsidian
		   waits for what is put into `tasks`. A task that rejected would leave it waiting with the window still open. */
		host.registerEvent(workspace.on("quit", (tasks) => {
			const writing = host.tab?.flushCopy();
			if (writing) tasks.addPromise(writing.catch((e: unknown) => console.error("[deckjson] cannot write the working copy on quit", e)));
		}));
	}
}
