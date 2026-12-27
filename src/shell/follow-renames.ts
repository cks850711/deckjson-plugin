/* The working copy goes with its deck when the deck gets another name or place (F12). Copies are kept by vault path,
 * so without this the next open under the new name would find none.
 *
 * What the vault says (Obsidian 1.13.7, desktop and mobile): the path of the file object changes and "rename" is sent
 * in the same turn of the event loop, and a folder is followed by one event for every file in it. So the folder itself
 * needs nothing here, and what a tab asks of the store before the change is in front of the move, what it asks
 * afterwards is behind it and under the new name.
 *
 * A file renamed by another program is "delete" and "create" to the vault. Its copy stays under the old path, and is
 * offered at the next start as one whose deck is gone (leftovers.ts). */
import type { Plugin } from "obsidian";
import type { FolderCopyStore } from "./working-copy";

const isDeck = (path: string): boolean => /\.deck$/i.test(path);

export function followRenames(plugin: Pick<Plugin, "app" | "registerEvent">, copies: Pick<FolderCopyStore, "move">): void {
	const { vault } = plugin.app;
	plugin.registerEvent(vault.on("rename", (file, oldPath) => {
		if (!isDeck(oldPath) && !isDeck(file.path)) return;
		copies.move(oldPath, file.path, (path) => vault.getAbstractFileByPath(path) === null)
			.catch((e: unknown) => console.error("[deckjson] cannot move the working copy of a renamed deck; it stays under the old path", e));
	}));
}
