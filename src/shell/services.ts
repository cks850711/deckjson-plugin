/* The services the editor is mounted with (W04; `saveGrid` and `rememberProfile` were connected in W03).
 * The editor never touches Obsidian, a file or a dialog itself: what only the shell can do is asked
 * through these eleven. They are made once per deck tab and read the tab's window and file when they
 * are called, not when the tab was opened, because a tab can be moved into a pop-out window and can
 * show another file later.
 *
 *  - notify: an Obsidian Notice.
 *  - confirm, prompt: Obsidian dialogs (dialogs.ts) in the tab's window.
 *  - pickFile: a hidden file input in the tab's window (file-picker.ts).
 *  - saveFile: writes into the vault where the export setting says (save-file.ts). It tells the person where the
 *    file went, or why not, and does not throw: the editor does not catch it in every place that calls it.
 *  - draggedImage: a picture dragged from the file list (dragged-image.ts, K90).
 *  - inPopout: whether the tab is in a pop-out window now (T13).
 *  - holdKeys, openLink: for the slide show (present-host.ts, P01).
 *
 * `dispose()` is for when the tab goes away or shows another file: what is still waiting (a dialog, an
 * open file window) is answered as cancelled. */
import type { EditorServices } from "../editor/types";
import { dialogStringsFor } from "./dialog-i18n";
import { pickFile } from "./file-picker";
import type { ShellKit } from "./kit";
import { SaveProblem, saveIntoVault, type SaveProblemInfo } from "./save-file";
import { DEFAULT_SETTINGS, type SettingsStore } from "./settings";
import { settingsStringsFor } from "./settings-i18n";

/** The tab the services belong to, asked at the moment of each call. */
export interface TabContext {
	doc(): Document;
	/** The vault path of the deck the tab shows; null when it shows none. */
	deckPath(): string | null;
	/** Called before the editor asks something: a slide show would cover the question. */
	asking?(): void;
}

export function reasonOf(problem: SaveProblemInfo, lang: string, configDir: string): string {
	const strings = settingsStringsFor(lang);
	switch (problem.kind) {
		case "folder": return strings.problem(problem.problem, configDir);
		case "notAFolder": return strings.notAFolder(problem.path);
		case "noDeck": return dialogStringsFor(lang).noDeck;
	}
}

function shellServices(kit: ShellKit, store: SettingsStore | undefined, ctx: TabContext, signal: () => AbortSignal): EditorServices {
	const where = () => ({ doc: ctx.doc(), signal: signal() });
	const asked = () => (ctx.asking?.(), where());
	const { draggedImage, mainDoc, holdKeys, openLink } = kit;
	return {
		...(draggedImage ? { draggedImage: (e: DragEvent) => draggedImage(e, ctx.doc()) } : {}),
		...(mainDoc ? { inPopout: () => ctx.doc() !== mainDoc() } : {}),
		...(holdKeys ? { holdKeys } : {}),
		...(openLink ? { openLink } : {}),
		notify: (message) => kit.notice(message),
		confirm: (message) => kit.dialogs.confirm(asked(), message),
		prompt: (message, def) => kit.dialogs.prompt(asked(), message, def),
		pickFile: (accept) => pickFile(where(), accept, (file) => kit.notice(dialogStringsFor(kit.lang()).notAccepted(file.name, accept))),
		async saveFile(name, blob) {
			const s = dialogStringsFor(kit.lang());
			const setting = store?.value ?? DEFAULT_SETTINGS;
			try {
				const data = await blob.arrayBuffer();
				const path = await saveIntoVault(kit.vault, { location: setting.exportLocation, folder: setting.exportFolder, deckPath: ctx.deckPath() }, name, data);
				kit.notice(s.saved(path));
			} catch (e) {
				if (!(e instanceof SaveProblem)) console.error(`[deckjson] cannot save ${name}`, e);
				const why = e instanceof SaveProblem ? reasonOf(e.problem, kit.lang(), kit.vault.configDir) : e instanceof Error ? e.message : String(e);
				kit.notice(s.saveFailed(name, why));
			}
		},
	};
}

export function editorServices(store: SettingsStore | undefined, kit: ShellKit | undefined, ctx: TabContext): { services: EditorServices; dispose: () => void; signal: () => AbortSignal } {
	let pending = new AbortController();
	const fromShell = kit ? shellServices(kit, store, ctx, () => pending.signal) : {};
	const fromSettings: EditorServices = store ? { saveGrid: (grid) => store.saveGrid(grid), rememberProfile: (profile) => store.rememberProfile(profile) } : {};
	return {
		services: { ...fromShell, ...fromSettings },
		/* Aborts when the tab goes away or shows another file; the tab's own dialogs (saving, the working copy) end with it. */
		signal: () => pending.signal,
		dispose: () => {
			pending.abort();
			pending = new AbortController();
		},
	};
}
