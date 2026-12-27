/* The working copy goes with its deck when the deck gets another name or place (F12). Copies are kept by vault path,
 * so without this the next open under the new name would find none.
 *
 * What the vault says (Obsidian 1.13.7, desktop and mobile): the path of the file object changes and "rename" is sent
 * in the same turn of the event loop, and a folder is followed by one event for every file in it. So the folder itself
 * needs nothing here, and what a tab asks of the store before the change is in front of the move, what it asks
 * afterwards is behind it and under the new name.
 *
 * On desktop there can be a pause between the event of a folder and those of its files, while Obsidian sets up its
 * watching of the folder anew. In it a file still has its old path and its copy is still there: path and event of each
 * file change together all the same.
 *
 * A file renamed by another program is "delete" and "create" to the vault. Its copy stays under the old path, and is
 * offered at the next start as one whose deck is gone (leftovers.ts), or when the deck is opened after it got its old
 * name back: a copy at the new path that was made on the very file that is there now is the deck's own. */
import type { Plugin } from "obsidian";
import { hashBytes } from "./hash";
import type { FolderCopyStore } from "./working-copy";

const isDeck = (path: string): boolean => /\.deck$/i.test(path);

export function followRenames(plugin: Pick<Plugin, "app" | "registerEvent">, copies: Pick<FolderCopyStore, "move">): void {
	const { vault } = plugin.app;
	/** Whether the file at `path` is the one with this fingerprint; no when that cannot be told. */
	const madeOn = async (path: string, baseHash: string): Promise<boolean> => {
		try {
			const file = vault.getFileByPath(path);
			return file !== null && hashBytes(await vault.readBinary(file)) === baseHash;
		} catch (e) {
			console.error("[deckjson] cannot tell whether a working copy is of the renamed deck; it is taken for another one's", e);
			return false;
		}
	};
	plugin.registerEvent(vault.on("rename", (file, oldPath) => {
		if (!isDeck(oldPath) && !isDeck(file.path)) return;
		copies.move(oldPath, file.path, (path) => vault.getAbstractFileByPath(path) === null, (baseHash) => madeOn(file.path, baseHash))
			.catch((e: unknown) => console.error("[deckjson] cannot move the working copy of a renamed deck; it stays under the old path", e));
	}));
}
