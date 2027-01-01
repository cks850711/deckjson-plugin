/* Reading a working copy back, and what becomes of one that cannot be read (F09).
 *
 * A copy may hold more than opening a file may unpack (F04): a deck edited past that ceiling cannot be saved, so
 * its copy is the only place those edits are, and reading it back with the file's ceiling would lose them. The
 * copy's ceiling is larger and still finite: 512 MiB unpacked, each picture counted once. A deck edited past even
 * that still gets its copy written; reading it fails, and it is kept aside like any copy that cannot be read.
 * Someone who can put another file into the copy folder can also replace the plugin's own code beside it, so this
 * is a guard against damage, not against them. It is only ever used for copies: files, embeds and merges keep the
 * F04 ceilings. */
import { deckFromBytes, type OpenLimits } from "../core/io/container";
import { MIB } from "../core/io/zip-read";
import { DeckError } from "../core/model/errors";
import { sameJson } from "../core/model/same-json";
import type { DocDeps } from "./doc-types";
import type { CopyStore, WorkingCopy } from "./working-copy";

export const COPY_LIMITS: OpenLimits = { jsonMax: 512 * MIB, totalMax: 512 * MIB };

/** The ceilings, for tests: the real ones would need hundreds of MiB of data. */
export interface DeckLimits {
	readonly open?: Partial<OpenLimits> | undefined;
	readonly copy?: Partial<OpenLimits> | undefined;
}

export function readCopyDeck(bytes: ArrayBuffer, limits?: DeckLimits): Promise<unknown> {
	return deckFromBytes(bytes, { ...COPY_LIMITS, ...limits?.copy });
}

/** The last copy of the tab's deck that can be read; one that cannot goes to `aside`, and when that moved it, an earlier
 *  one is looked for (F11). Null when there is none, or `current` says the tab has gone on to something else. */
export async function lastReadable(d: Pick<DocDeps, "copies" | "limits" | "path">, tab: object, current: () => boolean, aside: (cause: unknown) => Promise<"moved" | "none" | "stays">): Promise<{ copy: WorkingCopy; deck: unknown } | null> {
	for (;;) {
		try {
			const path = d.path();
			const copy = path === null ? null : await d.copies.read(path, tab);
			if (!copy || !current()) return null;
			return { copy, deck: await readCopyDeck(copy.bytes, d.limits) };
		} catch (e) {
			if ((await aside(e)) !== "moved") return null;
		}
	}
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

/** Whether the copy on disk is not what bringing it up to date would leave there. `now`: the editor's deck, null when
 *  the copy is not to be touched; `copied`: what the copy was last written from; `blocked`: the slot is not the tab's. */
export function copyBehind(s: { now: unknown; baseline: unknown; copied: unknown; onDisk: boolean; blocked: boolean }): boolean {
	if (!s.now) return false;
	if (sameJson(s.now, s.baseline)) return s.onDisk && s.copied !== s.baseline; // one written from it is there for its videos
	return !s.blocked && !sameJson(s.now, s.copied);
}

/** Where a copy that could not be read is now. Not `moved`: it is still in its slot and must not be written over. */
export interface KeptCopy {
	readonly at: string;
	readonly moved: boolean;
}

/** Moves the unreadable copy the tab has for `path` out of its slot. Null when there turns out to be nothing to keep. */
export async function keepAside(copies: CopyStore, path: string, tab: object): Promise<KeptCopy | null> {
	try {
		if (copies.setAside) {
			const at = await copies.setAside(path, tab);
			return at === null ? null : { at, moved: true };
		}
	} catch (e) {
		console.error("[deckjson] cannot move the unreadable working copy aside", e);
	}
	return { at: copies.location?.(path, tab) ?? "", moved: false };
}

/** A window was closed over the tab (K60): says how much of its unsaved edits the copy holds, and nothing when there
 *  are none. `now`: the editor's deck, undefined when it cannot be read; the rest as the tab's DeckDoc knows it. */
export function tellClosed(d: DocDeps, s: { now: unknown; baseline: unknown; copied: unknown; onDisk: boolean; why: string }): void {
	if (s.now === null || s.baseline === null || (s.now !== undefined && sameJson(s.now, s.baseline))) return;
	const all = s.now !== undefined && s.copied !== null && sameJson(s.now, s.copied);
	d.ui.windowClosed?.({ left: all ? "all" : s.onDisk ? "older" : "none", twin: d.hasTwin?.() ?? false, why: s.why });
}
