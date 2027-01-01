/* Working copies nobody will be asked about by opening their deck (T03): when the plugin starts, copies whose
 * deck file is gone (deleted, or renamed by another program) and copies of decks not opened for 30 days
 * are listed, one question each. A copy whose deck is open in a tab, or whose file is there and was kept recently,
 * is left to the question deck-doc.ts asks when the deck is opened.
 *
 * Every way a question can end leaves the copy where it is, except the two the person chose: save it as a new file
 * (the copy goes only after the file was made) and discard it. Closing the question, "later", or the plugin
 * unloading is "later". A question can stay open for long, and meanwhile the copy may have gone elsewhere and another
 * deck's have come to its path (F12), so only the copy that was asked about is removed; one that has gone elsewhere is
 * asked about again at the next start. So is one with a video that cannot be read now (V01), whatever was chosen: the
 * copy may be the only place that video is in. Everything it touches comes in as `deps`. */
import { opensAsFile, readCopyDeck, type DeckLimits } from "./copy-read";
import { numbered, sameCopy, type WorkingCopy } from "./working-copy";

/** A deck not opened for this long, with unsaved edits kept, is asked about at start-up. */
export const STALE_MS = 30 * 24 * 60 * 60 * 1000;

export interface LeftoverInfo {
	path: string;
	savedAt: number;
	/** The deck file no longer exists. */
	missing: boolean;
	/** The file is gone and the kept deck is over what opening a file may unpack: a new file made of it would not open. */
	tooBig?: boolean;
	/** The copy has nothing unsaved: it is only there for videos the deck file did not get (V01). */
	videosOnly?: boolean;
}

export type LeftoverAnswer = "open" | "recover" | "discard" | "later";

export interface LeftoverUi {
	ask(info: LeftoverInfo): Promise<LeftoverAnswer>;
	/** The copy for `path` could not be read as a deck and is skipped (and left, at `at` when that is known). */
	unreadable(path: string, at?: string): void;
	/** The kept changes were saved as the file at `path`. */
	recovered(path: string): void;
}

export interface LeftoverDeps {
	/** `saved`: there is nothing unsaved in it (copy-types.ts), so it is only asked about when its deck is gone. */
	list(): Promise<{ path: string; savedAt: number; saved?: boolean }[]>;
	read(path: string): Promise<WorkingCopy | null>;
	/** Removes the copy of `path`, but only while it still is `copy`. False when it stays because a video cannot be read now. */
	clear(path: string, copy: WorkingCopy): Promise<boolean | void>;
	/** Whether the vault has a file at this path. */
	exists(path: string): boolean;
	/** Paths of the decks open in tabs now (also those whose tab has not loaded yet). */
	openPaths(): string[];
	now(): number;
	openDeck(path: string): Promise<void>;
	/** The copy as the bytes of a .deck file with its videos in it (V01); without this, the copy's own bytes. Throws when
	 *  a video is there and cannot be read now. */
	asFile?(copy: WorkingCopy): Promise<ArrayBuffer>;
	/** Makes a new file from the copy's bytes; the path it ended up at. */
	recover(path: string, bytes: ArrayBuffer): Promise<string>;
	/** When the new file at `made` lacks videos that `copy` says it had: keeps what there is of them for that file. False
	 *  when that cannot be done, and `copy` is to stay. */
	owe?(copy: WorkingCopy, made: string, bytes: ArrayBuffer): Promise<boolean>;
	ui: LeftoverUi;
	/** Where the copy of `path` is kept. */
	location?(path: string): string | undefined;
	limits?: DeckLimits;
}

/** The copies to ask about, oldest first. */
function due(all: { path: string; savedAt: number; saved?: boolean }[], d: LeftoverDeps): LeftoverInfo[] {
	const open = new Set(d.openPaths());
	const now = d.now();
	return all
		.filter((c) => !open.has(c.path))
		.map((c) => ({ path: c.path, savedAt: c.savedAt, missing: !d.exists(c.path), saved: c.saved === true }))
		.filter((c) => c.missing || (!c.saved && now - c.savedAt > STALE_MS))
		.map(({ path, savedAt, missing }) => ({ path, savedAt, missing }))
		.sort((a, b) => a.savedAt - b.savedAt);
}

export async function remindLeftovers(d: LeftoverDeps): Promise<void> {
	let items: LeftoverInfo[];
	try {
		items = due(await d.list(), d);
	} catch (e) {
		console.error("[deckjson] cannot look for left-over working copies", e);
		return;
	}
	for (const item of items) {
		try {
			await one(d, item);
		} catch (e) {
			console.error(`[deckjson] cannot handle the left-over working copy of ${item.path}`, e);
		}
	}
}

async function one(d: LeftoverDeps, item: LeftoverInfo): Promise<void> {
	let copy: WorkingCopy | null;
	let tooBig = false;
	try {
		copy = await d.read(item.path);
		if (!copy) return;
		await readCopyDeck(copy.bytes, d.limits);
		if (item.missing) tooBig = !(await opensAsFile(copy.bytes, d.limits));
	} catch (e) {
		console.error(`[deckjson] cannot read the left-over working copy of ${item.path}`, e);
		d.ui.unreadable(item.path, d.location?.(item.path));
		return;
	}
	const answer = await d.ui.ask({ ...item, tooBig, ...(copy.saved ? { videosOnly: true } : {}) });
	if (answer === "discard") await clearAsked(d, copy);
	else if (answer === "open") await d.openDeck(item.path);
	else if (answer === "recover" && !tooBig) {
		let bytes: ArrayBuffer;
		try {
			bytes = (await d.asFile?.(copy)) ?? copy.bytes;
		} catch (e) {
			console.error(`[deckjson] cannot read the videos of the left-over working copy of ${item.path}`, e);
			d.ui.unreadable(item.path, d.location?.(item.path));
			return;
		}
		const made = await d.recover(item.path, bytes);
		if ((await d.owe?.(copy, made, bytes)) !== false) await clearAsked(d, copy);
		d.ui.recovered(made);
		await d.openDeck(made);
	}
}

async function clearAsked(d: LeftoverDeps, copy: WorkingCopy): Promise<void> {
	const there = await d.read(copy.path);
	if (there && sameCopy(there, copy) && (await d.clear(copy.path, copy)) === false) d.ui.unreadable(copy.path, d.location?.(copy.path));
}

/** What making a file from a copy needs from the vault. */
export interface RecoverVault {
	exists(path: string): boolean;
	createFolder(path: string): Promise<void>;
	createBinary(path: string, bytes: ArrayBuffer): Promise<void>;
}

/** Writes the copy's deck at `path`, or at "name (1).deck", "name (2).deck" when that is taken; never over a file.
 *  Missing folders on the way are made. The path written. */
export async function recoverAsNew(vault: RecoverVault, path: string, bytes: ArrayBuffer): Promise<string> {
	const parts = path.split("/");
	for (let i = 1; i < parts.length; i++) {
		const folder = parts.slice(0, i).join("/");
		if (!vault.exists(folder)) await vault.createFolder(folder);
	}
	let target = path;
	for (let n = 1; vault.exists(target); n++) target = numbered(path, n);
	await vault.createBinary(target, bytes);
	return target;
}
