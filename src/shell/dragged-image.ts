/* A picture dragged from Obsidian's file list onto a slide (K90). Such a drag carries no file, only one
 * obsidian:// address per dragged file, as text. What is read is never found through that address: it is
 * the file object Obsidian says is being dragged (host-internals.ts), and only when it is the vault's own
 * object for its path. So an address made up elsewhere, one that names another vault or one with ".." in it
 * reaches nothing. The address is only compared, on the drop, with the dragged file: Obsidian can still
 * hold the last drag when its end was missed (its row was gone by then), and a drag from another program
 * must not insert that one.
 *
 * Kinds: a file from the system's file manager gets its type from the end of its name, and the editor takes
 * PNG and JPEG by type; the same names get the same types here. Bytes that do not fit the name are found
 * when the picture is decoded, as for any dropped file. */
import type { App, TFile } from "obsidian";
import type { DraggedImage } from "../editor/index";
import { draggedFiles } from "./host-internals";

const TYPES = new Map([["png", "image/png"], ["jpg", "image/jpeg"], ["jpeg", "image/jpeg"], ["jfif", "image/jpeg"], ["pjpeg", "image/jpeg"], ["pjp", "image/jpeg"]]);

/** Above this many bytes no picture can get into a deck: as base64 it is longer than the longest text the
 *  browser can hold (just under 2^29 characters), and a file dropped from outside is refused for it after
 *  it was read. Here the size is known, so it is refused before. */
export const MOST_BYTES = 3 * 2 ** 27;

type ImageVault = Pick<App["vault"], "getFileByPath" | "readBinary">;

const typeOf = (file: TFile): string | undefined => TYPES.get(file.extension.toLowerCase());

/* The vault's own file for what Obsidian says is dragged; null for a folder and for anything else. */
function vaultFile(vault: ImageVault, dragged: unknown): TFile | null {
	const path = dragged && typeof dragged === "object" ? (dragged as { path?: unknown }).path : undefined;
	const file = typeof path === "string" ? vault.getFileByPath(path) : null;
	return file === dragged ? file : null;
}

/* Whether the dropped text has the address of `file`: it ends in the file's whole path, encoded. */
function names(text: string, file: TFile): boolean {
	const end = `=${encodeURIComponent(file.path)}`;
	return text.split("\n").some((line) => line.trim().endsWith(end));
}

async function read(vault: ImageVault, file: TFile, type: string, doc: Document): Promise<File | null> {
	if (file.stat.size > MOST_BYTES) return null;
	try {
		const bytes = await vault.readBinary(file);
		return new (doc.defaultView ?? window).File([bytes], file.path.slice(file.path.lastIndexOf("/") + 1), { type });
	} catch (e) {
		console.error(`[deckjson] cannot read ${file.path}`, e);
		return null;
	}
}

/** Says what `e`, a dragover or a drop over a slide in `doc`, would insert. */
export type AskDragged = (e: DragEvent, doc: Document) => DraggedImage | null;

/** The first PNG or JPEG among the files being dragged, or null: nothing of the kind is dragged, the drop is of
 *  something else, or the key is held with which Obsidian opens a dragged file in the tab it is dropped on
 *  (Shift on macOS, Alt elsewhere; read in Obsidian 1.13.7's code). `isMac` is asked when a drag comes. */
export function draggedImages(app: App, isMac: () => boolean): AskDragged {
	return (e, doc) => {
		if (isMac() ? e.shiftKey : e.altKey) return null;
		for (const dragged of draggedFiles(app)) {
			const file = vaultFile(app.vault, dragged);
			const type = file ? typeOf(file) : undefined;
			if (!file || type === undefined) continue;
			/* The browser shows the text of a drag only once it is dropped. */
			if (e.type === "drop" && !names(e.dataTransfer?.getData("text/plain") ?? "", file)) return null;
			return { read: () => read(app.vault, file, type, doc) };
		}
		return null;
	};
}
