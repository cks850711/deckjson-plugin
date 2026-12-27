/* Working copies (W05): what a deck tab holds that is not in the file yet, kept in a folder of the plugin's
 * own (`<config>/plugins/<id>/recovery/`) so it survives closing the tab, reloading the plugin and a crash.
 * Nothing goes into the person's notes folders, and nothing into the vault's index (the config folder is
 * hidden from it).
 *
 * A copy is two files: `<name>.deck` holds the deck as a .deck file (images stored once, compressed), `<name>.json`,
 * its marker, says whose it is: the vault path, when it was written, the fingerprint of the file on disk that the
 * edits were made on (`baseHash`), and since F11 a number that goes up with every copy (`seq`) and the fingerprint
 * of the deck file (`deck`). Copies without those two were written by 0.2.0 and are read as they are.
 *
 * Each deck path has two places for a copy, `copy-<key>` and `copy-<key>-2` (F11). A new copy goes into the one that
 * does not hold the last copy, so whatever happens while it is written, the last one has not been touched:
 *   1. the marker of the place is removed, if an interrupted removal left one there;
 *   2. the deck file is written, read back and compared;
 *   3. the marker is written, read back and compared. From here on the new copy counts, being the one with the
 *      higher number;
 *   4. the last copy is removed, its marker first.
 * Stopped before 3 is over there is a deck file without a whole marker beside the last copy: it is ignored and written
 * over. Stopped in 4 there are two copies, or an old deck file without its marker: the new copy is read, and the
 * rest goes with the next write.
 *
 * Rejected: writing under another name and renaming it into place. Obsidian's adapter refuses to rename onto a file
 * that exists (1.13.7, desktop and mobile), so the old copy would have to go first, two files each, with more states
 * in between than here. Nothing in the adapter flushes a file to the disk either: a power cut within seconds after 4
 * can still take a copy that read back well.
 *
 * A copy that cannot be read is renamed to `kept-<key>-<time>.deck` (and `.json`) beside it (F09). Nothing here
 * writes, lists or removes those names again; only the person does.
 *
 * The port is what the folder needs from Obsidian's adapter; the real `app.vault.adapter` fits it. */
import { hashBytes, hashText, sameBytes } from "./hash";

export interface FilePort {
	exists(path: string): Promise<boolean>;
	mkdir(path: string): Promise<void>;
	readBinary(path: string): Promise<ArrayBuffer>;
	writeBinary(path: string, data: ArrayBuffer): Promise<void>;
	read(path: string): Promise<string>;
	write(path: string, data: string): Promise<void>;
	remove(path: string): Promise<void>;
	rename?(from: string, to: string): Promise<void>;
}

export interface WorkingCopy {
	/** Vault path of the deck the edits belong to. */
	readonly path: string;
	/** Milliseconds since 1970 when the copy was written. */
	readonly savedAt: number;
	/** Fingerprint of the deck file as it was when the edits started (hash.ts); what "the file changed since" is judged against. */
	readonly baseHash: string;
	/** The edited deck as a .deck file. */
	readonly bytes: ArrayBuffer;
}

/** What the tab needs: look for, keep and drop the copy of one deck. */
export interface CopyStore {
	/** The last copy of `path` that was finished. Throws when there is one that cannot be read. */
	read(path: string): Promise<WorkingCopy | null>;
	write(copy: WorkingCopy): Promise<void>;
	clear(path: string): Promise<void>;
	/** Moves the copy read() looks at out of its place without reading it, so that no later write or clear reaches it;
	 *  read() then finds an earlier one if there is any. Where it is now, or null when there is no deck file to keep.
	 *  Throws when it cannot be moved. */
	setAside?(path: string): Promise<string | null>;
	/** Where the copy of `path` is kept, for telling the person. */
	location?(path: string): string;
}

const FORMAT = 1;

interface Marker {
	readonly path: string;
	readonly savedAt: number;
	readonly baseHash: string;
	readonly seq?: number;
	readonly deck?: string;
}

/** A place that has a deck file. `marker` is null when there is none that is whole; `foreign`: there is one, of
 *  another format or another deck. */
interface Place {
	readonly stem: string;
	readonly marker: Marker | null;
	readonly foreign: boolean;
}

/** Whether `a` was written after `b`. The clock only decides when one of them has no number. */
function later(a: Marker, b: Marker): boolean {
	return a.seq !== undefined && b.seq !== undefined ? a.seq > b.seq : a.savedAt > b.savedAt;
}

function last(places: readonly Place[]): (Place & { marker: Marker }) | undefined {
	let best: (Place & { marker: Marker }) | undefined;
	for (const { stem, marker, foreign } of places) if (marker && (!best || later(marker, best.marker))) best = { stem, marker, foreign };
	return best;
}

export class FolderCopyStore implements CopyStore {
	/** One thing at a time, in the order it was asked for: a read must not see a write half done. */
	private chain: Promise<unknown> = Promise.resolve();
	/** Where the copy of a path was when it was last looked at. */
	private readonly seen = new Map<string, string>();

	constructor(private readonly port: FilePort, private readonly dir: string, private readonly now: () => number = () => Date.now()) {}

	location(path: string): string {
		return `${this.seen.get(path) ?? this.stems(path)[0]}.deck`;
	}

	read(path: string): Promise<WorkingCopy | null> {
		return this.turn(() => this.get(path));
	}

	write(copy: WorkingCopy): Promise<void> {
		return this.turn(() => this.put(copy));
	}

	clear(path: string): Promise<void> {
		return this.turn(() => this.drop(path));
	}

	setAside(path: string): Promise<string | null> {
		return this.turn(() => this.aside(path));
	}

	/** The deck at `from` is at `to` now (F12): its copy goes along, written anew and checked before the old one is
	 *  removed, so stopped halfway it is under both paths. A copy that is at `to` already is of another deck that was
	 *  there once; it goes to a path without file and copy, where the next start asks about it. `free`: the vault has
	 *  no file at a path. */
	move(from: string, to: string, free: (path: string) => boolean): Promise<void> {
		return this.turn(async () => {
			if (from === to) return;
			await this.makeRoom(to, free);
			const copy = await this.get(from);
			if (!copy) return;
			await this.put({ ...copy, path: to });
			await this.drop(from);
		});
	}

	private async makeRoom(path: string, free: (path: string) => boolean): Promise<void> {
		if ((await this.places(path)).length === 0) return;
		try {
			const copy = await this.get(path);
			if (copy) {
				let other = path;
				for (let n = 1; other === path || !free(other) || (await this.places(other)).length > 0; n++) other = numbered(path, n);
				await this.put({ ...copy, path: other });
				await this.drop(path);
				return;
			}
		} catch (e) {
			console.error("[deckjson] cannot give the working copy of another deck a path of its own; it is kept aside", e);
		}
		while ((await this.aside(path)) !== null);
	}

	private turn<T>(run: () => Promise<T>): Promise<T> {
		const next = this.chain.then(run);
		this.chain = next.catch(() => undefined);
		return next;
	}

	private stems(path: string): [string, string] {
		const stem = `${this.dir}/copy-${hashText(path)}`;
		return [stem, `${stem}-2`];
	}

	/** The places of `path` with a deck file. A marker that is there and cannot be read is an error, not "no marker":
	 *  taking its place for free would write over the last copy. */
	private async places(path: string): Promise<Place[]> {
		const found: Place[] = [];
		for (const stem of this.stems(path)) {
			if (!(await this.port.exists(`${stem}.deck`))) continue;
			const info = (await this.port.exists(`${stem}.json`)) ? parsed(await this.port.read(`${stem}.json`)) : undefined;
			const marker = isMarker(info) && info.path === path ? info : null;
			found.push({ stem, marker, foreign: info !== undefined && !marker });
		}
		return found;
	}

	private async get(path: string): Promise<WorkingCopy | null> {
		this.seen.delete(path);
		const places = await this.places(path);
		const place = last(places) ?? places.find((p) => !p.foreign);
		if (!place) return null;
		this.seen.set(path, place.stem);
		if (!place.marker) throw new Error("the working copy has no whole marker");
		const { savedAt, baseHash, deck } = place.marker;
		const bytes = await this.port.readBinary(`${place.stem}.deck`);
		if (deck !== undefined && hashBytes(bytes) !== deck) throw new Error("the working copy is not what was written");
		return { path, savedAt, baseHash, bytes };
	}

	private async put(copy: WorkingCopy): Promise<void> {
		if (!(await this.port.exists(this.dir))) await this.port.mkdir(this.dir);
		const places = await this.places(copy.path);
		const old = last(places);
		const free = this.stems(copy.path).filter((stem) => stem !== old?.stem);
		const stem = free.find((s) => !places.some((p) => p.stem === s)) ?? free[0];
		if (stem === undefined) return;
		const marker = { format: FORMAT, path: copy.path, savedAt: copy.savedAt, baseHash: copy.baseHash, seq: (old?.marker.seq ?? 0) + 1, deck: hashBytes(copy.bytes) };
		try {
			await this.fill(stem, copy.bytes, JSON.stringify(marker));
		} catch (e) {
			await this.tidy(stem);
			throw e;
		}
		this.seen.set(copy.path, stem);
		if (old) await this.tidy(old.stem);
	}

	/** Steps 1 to 3 of writing a copy. */
	private async fill(stem: string, bytes: ArrayBuffer, marker: string): Promise<void> {
		if (await this.port.exists(`${stem}.json`)) await this.port.remove(`${stem}.json`);
		await this.port.writeBinary(`${stem}.deck`, bytes);
		if (!sameBytes(await this.port.readBinary(`${stem}.deck`), bytes)) throw new Error("the working copy on disk is not what was written");
		await this.port.write(`${stem}.json`, marker);
		if ((await this.port.read(`${stem}.json`)) !== marker) throw new Error("the marker of the working copy on disk is not what was written");
	}

	private async empty(stem: string): Promise<void> {
		/* The marker goes first: without it the deck file is no copy, whatever happens next. */
		for (const file of [`${stem}.json`, `${stem}.deck`]) if (await this.port.exists(file)) await this.port.remove(file);
	}

	/** Empties a place that no longer matters; what cannot be removed is written over later. */
	private async tidy(stem: string): Promise<void> {
		try {
			await this.empty(stem);
		} catch (e) {
			console.error("[deckjson] cannot remove what is left of a working copy", e);
		}
	}

	private async drop(path: string): Promise<void> {
		const [first, second] = this.stems(path);
		const newest = last(await this.places(path).catch(() => []))?.stem ?? first;
		/* The earlier copy goes first, so that a removal that is cut short does not bring it back. */
		await this.empty(newest === first ? second : first);
		await this.empty(newest);
		this.seen.delete(path);
	}

	private async aside(path: string): Promise<string | null> {
		const places = await this.places(path);
		const place = last(places) ?? places.find((p) => !p.foreign) ?? places[0];
		if (!place) return null;
		if (!this.port.rename) throw new Error("this folder cannot rename files");
		const stem = `${this.dir}/kept-${hashText(path)}-${String(this.now())}`;
		let kept = stem;
		for (let n = 1; await this.port.exists(`${kept}.deck`); n++) kept = `${stem}-${String(n)}`;
		/* The deck first: if that fails, nothing has moved. */
		await this.port.rename(`${place.stem}.deck`, `${kept}.deck`);
		try {
			if (await this.port.exists(`${place.stem}.json`)) await this.port.rename(`${place.stem}.json`, `${kept}.json`);
		} catch (e) {
			/* The edits are out of the way; a marker without its deck file is no copy and the next write replaces it. */
			console.error("[deckjson] cannot move the marker of a kept working copy", e);
		}
		this.seen.delete(path);
		return `${kept}.deck`;
	}
}

/** What the adapter needs to list a folder; the real `app.vault.adapter` fits it. */
export interface ListPort {
	list(path: string): Promise<{ files: string[] }>;
}

/** Which decks have a working copy in `dir`, and when the last one of each was kept. Copies whose marker file cannot be read are left out. */
export async function listCopies(port: FilePort & ListPort, dir: string): Promise<{ path: string; savedAt: number }[]> {
	if (!(await port.exists(dir))) return [];
	const found = new Map<string, Marker>();
	for (const file of (await port.list(dir)).files) {
		const name = file.split("/").pop() ?? "";
		if (!/^copy-.+\.json$/.test(name)) continue;
		try {
			const info = parsed(await port.read(file));
			if (!isMarker(info) || !(await port.exists(file.replace(/\.json$/, ".deck")))) continue;
			const other = found.get(info.path);
			if (!other || later(info, other)) found.set(info.path, info);
		} catch {
			/* a marker that is not readable is not a copy */
		}
	}
	return Array.from(found.values(), ({ path, savedAt }) => ({ path, savedAt }));
}

/** "Notes/talk.deck" and 2 give "Notes/talk (2).deck". */
export function numbered(path: string, n: number): string {
	const dot = path.lastIndexOf(".");
	const [stem, ext] = dot > path.lastIndexOf("/") + 1 ? [path.slice(0, dot), path.slice(dot)] : [path, ""];
	return `${stem} (${String(n)})${ext}`;
}

/** Undefined for a marker that was cut short. */
function parsed(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}

function isMarker(v: unknown): v is Marker {
	if (typeof v !== "object" || v === null) return false;
	const m = v as Record<string, unknown>;
	const optional = (key: string, type: string) => m[key] === undefined || typeof m[key] === type;
	return m.format === FORMAT && typeof m.path === "string" && typeof m.savedAt === "number" && typeof m.baseHash === "string" && optional("seq", "number") && optional("deck", "string");
}
