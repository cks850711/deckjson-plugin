/* Makes a deck in the vault (F10): from the menu of a folder in the file explorer, and from the command "New deck",
 * which puts it where Obsidian puts new notes. The deck is one blank slide with the settings the person set as the
 * default for new decks (K37), or the factory ones; it is written at once, numbered when the name is taken, and opened
 * in the current tab as a new note is. */
import type { Plugin, TAbstractFile, TFolder } from "obsidian";
import { deckToBytes } from "../core/io/container";
import { newPage } from "../core/model/pages";
import { defaultProfile, type Profile, type ProfileDefaults } from "../core/model/profile";
import { applyProfileToDeck } from "../core/model/profile-io";
import type { Deck } from "../core/model/types";
import { labelsFor } from "../core/render/labels";
import { profileDefaults } from "../editor/deck-profile";
import { defaultEaFont } from "../editor/env";
import { toBuffer, why } from "./deck-write";
import { dialogStringsFor } from "./dialog-i18n";
import type { ShellKit } from "./kit";
import { createNumbered } from "./save-file";
import type { SettingsStore } from "./settings";

export interface NewDeckApi {
	readonly kit: Pick<ShellKit, "notice" | "lang" | "vault">;
	/** The default for new decks is read from here each time. */
	readonly settings: Pick<SettingsStore, "value">;
	/** The window whose language and fonts the factory settings are taken from. */
	readonly win: Window;
}

export interface NewDeckDeps extends NewDeckApi {
	/** Shows the file at `path`. */
	open(path: string): Promise<void>;
}

/** One blank slide under `title`, with the remembered settings or the factory ones. */
function blankDeck(title: string, profile: Profile | null, env: Readonly<ProfileDefaults>): object {
	const deck = { format: "deckjson", version: 1, title, fontMode: "locked", pages: [newPage("p1")] };
	applyProfileToDeck(deck as unknown as Deck, profile ?? defaultProfile(env));
	return deck;
}

/** The file name of a new deck, before a number is added. */
const newDeckName = (lang: string): string => `${labelsFor(lang).defaults.untitled}.deck`;

/** Makes a deck in `folder` ("" is the top level) and opens it. The path it got, or null when it could not be made;
 *  the person is told why. Never throws. */
export async function createDeck(d: NewDeckDeps, folder: string): Promise<string | null> {
	const lang = d.kit.lang();
	const s = dialogStringsFor(lang);
	let path: string;
	try {
		const env = profileDefaults(d.win.navigator.language, lang, defaultEaFont(d.win.document));
		const data = toBuffer(await deckToBytes(blankDeck(labelsFor(lang).defaults.untitled, d.settings.value.profile, env)));
		path = await createNumbered(d.kit.vault.port, () => Promise.resolve({ existing: folder, missing: [] }), newDeckName(lang), data);
	} catch (e) {
		console.error("[deckjson] cannot make a new deck", e);
		d.kit.notice(s.newDeckFailed(why(e)));
		return null;
	}
	try {
		await d.open(path);
	} catch (e) {
		console.error(`[deckjson] cannot open the new deck ${path}`, e);
		d.kit.notice(s.newDeckNotOpened(path, why(e)));
	}
	return path;
}

const isFolder = (f: TAbstractFile): f is TFolder => "children" in f;
const folderPath = (f: TFolder): string => (f.isRoot() ? "" : f.path);

export function registerNewDeck(plugin: Plugin, api: NewDeckApi): void {
	const { vault, workspace, fileManager } = plugin.app;
	const deps: NewDeckDeps = {
		...api,
		open: async (path) => {
			const file = vault.getFileByPath(path);
			if (!file) throw new Error("the file is not in the vault");
			await workspace.getLeaf(false).openFile(file);
		},
	};
	plugin.addCommand({
		id: "new-deck",
		name: dialogStringsFor(api.kit.lang()).newDeckCommand,
		callback: () => void createDeck(deps, folderPath(fileManager.getNewFileParent(workspace.getActiveFile()?.path ?? "", newDeckName(api.kit.lang())))),
	});
	plugin.registerEvent(workspace.on("file-menu", (menu, file) => {
		if (!isFolder(file)) return;
		/* The section of Obsidian's own "New note", "New folder" and "New canvas". */
		menu.addItem((item) => item
			.setTitle(dialogStringsFor(api.kit.lang()).newDeckCommand)
			.setIcon("presentation")
			.setSection("action-primary")
			.onClick(() => void createDeck(deps, folderPath(file))));
	}));
}
