/* What the shell hands every deck tab to build the editor's services from (W04): the dialogs, the
 * notices, the interface language and the vault to write into. One kit per plugin load; the tabs
 * share it. The Obsidian classes come in through `api` (see dialogs.ts). */
import type { App, Modal, Notice } from "obsidian";
import { Dialogs } from "./dialogs";
import type { SaveVault } from "./save-file";

export interface KitApi {
	readonly Modal: typeof Modal;
	readonly Notice: typeof Notice;
	readonly app: App;
	getLanguage(): string;
	readonly vault: SaveVault;
}

export interface ShellKit {
	readonly dialogs: Dialogs;
	/** Shows a short message; one that is long stays up longer. */
	notice(message: string): void;
	/** Obsidian's interface language as its full code, as it is now. */
	lang(): string;
	readonly vault: SaveVault;
	/** The plugin is unloading: open dialogs are closed. */
	dispose(): void;
}

/** How long a message stays: 4 seconds at least (Obsidian's own default), and about 70 ms per character after
 *  the first two seconds, so a reason that takes a while to read does not vanish; 20 seconds at most. */
export function noticeMs(message: string): number {
	return Math.min(20000, Math.max(4000, 2000 + message.length * 70));
}

export function createKit(api: KitApi): ShellKit {
	const dialogs = new Dialogs({ Modal: api.Modal, app: api.app, lang: () => api.getLanguage() });
	return {
		dialogs,
		notice: (message) => void new api.Notice(message, noticeMs(message)),
		lang: () => api.getLanguage(),
		vault: api.vault,
		dispose: () => dialogs.closeAll(),
	};
}
