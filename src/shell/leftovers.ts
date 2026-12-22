/* Working copies nobody will be asked about by opening their deck (T03): when the plugin starts, copies whose
 * deck file is gone (deleted, or renamed, since copies are kept by path) and copies of decks not opened for 30 days
 * are listed, one question each. A copy whose deck is open in a tab, or whose file is there and was kept recently,
 * is left to the question deck-doc.ts asks when the deck is opened.
 *
 * Every way a question can end leaves the copy where it is, except the two the person chose: save it as a new file
 * (the copy goes only after the file was made) and discard it. Closing the question, "later", or the plugin
 * unloading is "later". Everything it touches comes in as `deps`. */
import { opensAsFile, readCopyDeck, type DeckLimits } from "./copy-read";
import type { WorkingCopy } from "./working-copy";

/** A deck not opened for this long, with unsaved edits kept, is asked about at start-up. */
export const STALE_MS = 30 * 24 * 60 * 60 * 1000;

export interface LeftoverInfo {
	path: string;
	savedAt: number;
	/** The deck file no longer exists. */
	missing: boolean;
	/** The file is gone and the kept deck is over what opening a file may unpack: a new file made of it would not open. */
	tooBig?: boolean;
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
	list(): Promise<{ path: string; savedAt: number }[]>;
	read(path: string): Promise<WorkingCopy | null>;
	clear(path: string): Promise<void>;
	/** Whether the vault has a file at this path. */
	exists(path: string): boolean;
	/** Paths of the decks open in tabs now (also those whose tab has not loaded yet). */
	openPaths(): string[];
	now(): number;
	openDeck(path: string): Promise<void>;
	/** Makes a new file from the copy's bytes; the path it ended up at. */
	recover(path: string, bytes: ArrayBuffer): Promise<string>;
	ui: LeftoverUi;
	/** Where the copy of `path` is kept. */
	location?(path: string): string | undefined;
	limits?: DeckLimits;
}

/** The copies to ask about, oldest first. */
function due(all: { path: string; savedAt: number }[], d: LeftoverDeps): LeftoverInfo[] {
	const open = new Set(d.openPaths());
	const now = d.now();
	return all
		.filter((c) => !open.has(c.path))
		.map((c) => ({ path: c.path, savedAt: c.savedAt, missing: !d.exists(c.path) }))
		.filter((c) => c.missing || now - c.savedAt > STALE_MS)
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
	const answer = await d.ui.ask({ ...item, tooBig });
	if (answer === "discard") await d.clear(item.path);
	else if (answer === "open") await d.openDeck(item.path);
	else if (answer === "recover" && !tooBig) {
		const made = await d.recover(item.path, copy.bytes);
		await d.clear(item.path);
		d.ui.recovered(made);
		await d.openDeck(made);
	}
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
	const dot = path.lastIndexOf(".");
	const slash = path.lastIndexOf("/");
	const [stem, ext] = dot > slash + 1 ? [path.slice(0, dot), path.slice(dot)] : [path, ""];
	let target = path;
	for (let n = 1; vault.exists(target); n++) target = `${stem} (${String(n)})${ext}`;
	await vault.createBinary(target, bytes);
	return target;
}
