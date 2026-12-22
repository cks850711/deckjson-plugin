/* Reading a working copy back, and what becomes of one that cannot be read (F09).
 *
 * A copy may hold more than opening a file may unpack (F04): a deck edited past that ceiling cannot be saved, so
 * its copy is the only place those edits are, and reading it back with the file's ceiling would lose them. The
 * copy's ceiling is larger and still finite. The longest string V8 builds is 536,870,888 characters (Node's
 * buffer.constants.MAX_STRING_LENGTH) and a tab turns its whole deck into one string, so what the plugin can write
 * holds under 400 MiB of pictures; 512 MiB reads all of it. Someone who can put another file into the copy folder
 * can also replace the plugin's own code beside it, so this is a guard against damage, not against them. It is
 * only ever used for copies: files, embeds and merges keep the F04 ceilings. */
import { deckFromBytes, type OpenLimits } from "../core/io/container";
import { MIB } from "../core/io/zip-read";
import { DeckError } from "../core/model/errors";
import type { CopyStore } from "./working-copy";

export const COPY_LIMITS: OpenLimits = { jsonMax: 512 * MIB, totalMax: 512 * MIB };

/** The ceilings, for tests: the real ones would need hundreds of MiB of data. */
export interface DeckLimits {
	readonly open?: Partial<OpenLimits> | undefined;
	readonly copy?: Partial<OpenLimits> | undefined;
}

export function readCopyDeck(bytes: ArrayBuffer, limits?: DeckLimits): Promise<unknown> {
	return deckFromBytes(bytes, { ...COPY_LIMITS, ...limits?.copy });
}

/** Whether a file made of a readable copy's bytes would open. */
export async function opensAsFile(bytes: ArrayBuffer, limits?: DeckLimits): Promise<boolean> {
	try {
		await deckFromBytes(bytes, limits?.open);
		return true;
	} catch (e) {
		if (e instanceof DeckError && e.code === "tooLarge") return false;
		throw e;
	}
}

/** Where a copy that could not be read is now. Not `moved`: it is still in its slot and must not be written over. */
export interface KeptCopy {
	readonly at: string;
	readonly moved: boolean;
}

/** Moves the unreadable copy of `path` out of its slot. Null when there turns out to be nothing to keep. */
export async function keepAside(copies: CopyStore, path: string): Promise<KeptCopy | null> {
	try {
		if (copies.setAside) {
			const at = await copies.setAside(path);
			return at === null ? null : { at, moved: true };
		}
	} catch (e) {
		console.error("[deckjson] cannot move the unreadable working copy aside", e);
	}
	return { at: copies.location?.(path) ?? "", moved: false };
}
