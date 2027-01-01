/* What the shell hands every deck tab to build the editor's services from (W04): the dialogs, the
 * notices, the interface language and the vault to write into. One kit per plugin load; the tabs
 * share it. The Obsidian classes come in through `api` (see dialogs.ts). */
import type { App, Modal, Notice } from "obsidian";
import { Dialogs } from "./dialogs";
import type { AskDragged } from "./dragged-image";
import type { HoldKeys } from "./present-host";
import type { SaveVault } from "./save-file";

export interface KitApi {
	readonly Modal: typeof Modal;
	readonly Notice: typeof Notice;
	readonly app: App;
	getLanguage(): string;
	readonly vault: SaveVault;
	readonly draggedImage?: AskDragged;
	readonly mainDoc?: () => Document;
	readonly holdKeys?: HoldKeys;
	readonly openLink?: (url: string) => void;
}

export interface ShellKit {
	readonly dialogs: Dialogs;
	/** Shows a short message; one that is long stays up longer. */
	notice(message: string): void;
	/** The same, in the main window whichever window is the active one. */
	noticeInMain(message: string): void;
	/** Obsidian's interface language as its full code, as it is now. */
	lang(): string;
	readonly vault: SaveVault;
	/** Whether what is dragged over a slide is a picture of the vault (K90, dragged-image.ts). */
	readonly draggedImage?: AskDragged | undefined;
	/** The document of the main window (T13). */
	readonly mainDoc?: (() => Document) | undefined;
	/** What the slide show needs (P01): every key while it is on, and the way out for a web address. */
	readonly holdKeys?: HoldKeys | undefined;
	readonly openLink?: ((url: string) => void) | undefined;
	/** The plugin is unloading: open dialogs are closed. */
	dispose(): void;
	/** True from then on: what a closed dialog's answer would go on to do is not done. */
	disposed(): boolean;
}

/** How long a message stays: 4 seconds at least (Obsidian's own default), and about 70 ms per character after
 *  the first two seconds, so a reason that takes a while to read does not vanish; 20 seconds at most. */
export function noticeMs(message: string): number {
	return Math.min(20000, Math.max(4000, 2000 + message.length * 70));
}

export function createKit(api: KitApi): ShellKit {
	const dialogs = new Dialogs({ Modal: api.Modal, app: api.app, lang: () => api.getLanguage() });
	const notice = (message: string): void => void new api.Notice(message, noticeMs(message));
	let disposed = false;
	return {
		dialogs,
		notice,
		/* A Notice goes into the window `activeWindow` names when it is made (read in Obsidian 1.13.7's code,
		   2026-12-25), which during and after the closing of a pop-out can be that window or another pop-out. */
		noticeInMain: (message) => {
			const active = window.activeWindow;
			window.activeWindow = window;
			try {
				notice(message);
			} finally {
				window.activeWindow = active;
			}
		},
		lang: () => api.getLanguage(),
		vault: api.vault,
		draggedImage: api.draggedImage,
		mainDoc: api.mainDoc,
		holdKeys: api.holdKeys,
		openLink: api.openLink,
		dispose: () => {
			disposed = true;
			dialogs.closeAll();
		},
		disposed: () => disposed,
	};
}
