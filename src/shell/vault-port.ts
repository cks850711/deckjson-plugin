/* Obsidian's vault as the `VaultPort` the export folder rules (export-folder.ts) work on. Only the
 * Vault API is used, nothing from Node or Electron. */
import type { TAbstractFile, TFolder, Vault } from "obsidian";
import type { VaultPort } from "./export-folder";

/** The part of the vault the port uses; the real `app.vault` fits. */
export type VaultLike = Pick<Vault, "getFolderByPath" | "getRoot" | "createFolder" | "createBinary" | "delete">;

const isFolder = (f: TAbstractFile): f is TFolder => "children" in f;

export function vaultPort(vault: VaultLike): VaultPort {
	const folderAt = (path: string): TFolder | null => (path === "" ? vault.getRoot() : vault.getFolderByPath(path));
	return {
		children: (folder) => (folderAt(folder)?.children ?? []).map((c) => ({ name: c.name, folder: isFolder(c) })),
		isEmptyFolder: (path) => folderAt(path)?.children.length === 0,
		async createFolder(path) {
			await vault.createFolder(path);
		},
		async removeFolder(path) {
			const folder = vault.getFolderByPath(path);
			/* Checked again here: only a folder with nothing in it is ever deleted. */
			if (folder && folder.children.length === 0) await vault.delete(folder);
		},
		async createFile(path, data) {
			await vault.createBinary(path, data);
		},
	};
}
