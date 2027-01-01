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
 * The videos of a deck are not in its copy but in files of their own beside it (V01, copy-videos.ts). When one is not
 * there yet, the copy is written first, saying that it is awaited, and once more when the video is whole: writing a
 * video can take long, and the text must not wait for it. A copy whose edits are saved stays as long as it has a video
 * the deck file lacks (`saved`, doc-videos.ts).
 *
 * ⚠ A path does not say whose a copy is. A tab names itself (`tab`, any object of its own) with everything it asks,
 * and reaches only the copy that is its own (copy-claims.ts); where another deck's copy is in the way, its own goes to
 * a path without file and copy, "name (1).deck", which the next start asks about as a deck that is gone. */
import { CopyClaims } from "./copy-claims";
import { FORMAT, isMarker, last, parsed, type FilePort, type Place } from "./copy-marker";
import type { CopyHost, CopyStore, WorkingCopy } from "./copy-types";
import { CopyVideos, neededFiles, saidFiles, videoFiles, without, type FoundVideo, type KeepVideos, type KnownVideos, type SaidVideos } from "./copy-videos";
import { hashBytes, hashText, sameBytes } from "./hash";

export { listCopies, type FilePort, type ListPort } from "./copy-marker";
export type { CopyHost, CopyStore, WorkingCopy } from "./copy-types";

/** The copy itself is damaged; any other error means it could not be looked at now. */
class DamagedCopy extends Error {}

/** Whether two copies are the same one, also when one of them was read before. */
export function sameCopy(a: WorkingCopy, b: WorkingCopy): boolean {
	return a.savedAt === b.savedAt && a.baseHash === b.baseHash && sameBytes(a.bytes, b.bytes);
}

export class FolderCopyStore implements CopyStore {
	/** One thing at a time, in the order it was asked for: a read must not see a write half done. */
	private chain: Promise<unknown> = Promise.resolve();
	/** Where the copy of a path was when it was last looked at. */
	private readonly seen = new Map<string, string>();
	private readonly claims = new CopyClaims();
	/** The old paths of the moves that are not over yet, in their order. */
	private readonly leaving: string[] = [];
	private readonly videos: CopyVideos;

	constructor(private readonly port: FilePort, private readonly dir: string, private readonly now: () => number = () => Date.now(), private readonly host: CopyHost = {}) {
		this.videos = new CopyVideos(port, dir, now);
	}

	location(path: string, tab?: object): string {
		const at = (tab && this.claims.get(tab)?.place) ?? path;
		return `${this.seen.get(at) ?? this.stems(at)[0]}.deck`;
	}

	read(path: string, tab?: object): Promise<WorkingCopy | null> {
		this.claims.meet(tab);
		return this.turn(async () => {
			if (!tab) return this.get(path);
			const claim = this.claims.as(tab, path);
			/* A tab whose deck is another one keeps its copy here for want of a better place: not this deck's edits. */
			if (this.claims.at(claim.place).some((other) => other.has && other.said !== path)) await this.makeRoom(claim.place);
			try {
				const copy = await this.get(claim.place);
				this.claims.set(tab, claim, copy !== null);
				return copy;
			} catch (e) {
				this.claims.set(tab, claim, true);
				throw e;
			}
		});
	}

	write(copy: WorkingCopy, tab?: object, keep?: KeepVideos, apart = false): Promise<void> {
		this.claims.meet(tab);
		return this.turn(async () => {
			if (!tab) return this.putAll(copy, keep);
			const before = this.claims.get(tab);
			const claim = this.claims.as(tab, copy.path);
			/* One that is only there for videos makes room: the next start asks about it, and edits belong to their deck. */
			if (!apart && !claim.has && (await this.hasSaved(claim.place))) await this.makeRoom(claim.place);
			if (apart ? claim.place === copy.path : !claim.has && (await this.taken(claim.place))) claim.place = await this.freePath(copy.path);
			const earlier = before?.has && before.place !== claim.place && !apart ? before.place : null;
			await this.putAll({ ...copy, path: claim.place }, keep, earlier ?? claim.place);
			this.claims.set(tab, claim, true);
			/* What it had under the name before is an earlier state of the same edits. */
			if (earlier !== null) await this.drop(earlier).catch((e: unknown) => console.error("[deckjson] cannot remove an earlier working copy", e));
		});
	}

	video(copy: SaidVideos, name: string, known: KnownVideos): Promise<FoundVideo> {
		return this.turn(() => this.videos.find(copy, name, known));
	}

	/** Once after the start: removes videos that were left behind (copy-videos.ts). */
	sweep(): Promise<void> {
		return this.turn(() => this.videos.sweep());
	}

	clear(path: string, tab?: object): Promise<void> {
		return this.turn(async () => {
			if (!tab) return this.drop(path);
			const claim = this.claims.get(tab);
			if (!claim?.has) return;
			await this.drop(claim.place);
			claim.has = claim.fresh = false;
		});
	}

	/** Removes `copy` if it is still the one at its path and no tab has it. False when it stays because one of its videos
	 *  cannot be read now: this may be the only place that has it. */
	clearSame(copy: WorkingCopy): Promise<boolean> {
		return this.turn(async () => {
			if (this.claims.held(copy.path)) return true;
			const there = await this.get(copy.path);
			if (!there || !sameCopy(there, copy)) return true;
			if (await this.videos.anyStuck(there)) return false;
			await this.drop(copy.path);
			return true;
		});
	}

	setAside(path: string, tab?: object): Promise<string | null> {
		return this.turn(async () => {
			if (!tab) return this.aside(path);
			const claim = this.claims.get(tab);
			if (!claim?.has) return null;
			const at = await this.aside(claim.place);
			claim.has = claim.fresh = false;
			return at;
		});
	}

	place(tab: object): string | undefined {
		return this.claims.get(tab)?.place;
	}

	holds(tab: object): boolean {
		return this.claims.get(tab)?.fresh ?? false;
	}

	release(tab: object): Promise<void> {
		this.claims.leave(tab);
		return this.turn(() => Promise.resolve(this.claims.release(tab)));
	}

	/** The deck at `from` is at `to` now (F12): its copy goes along, written anew and checked before the old one is
	 *  removed, so stopped halfway it is under both paths. A copy that is at `to` already is of another deck that was
	 *  there once; it goes to a path without file and copy, where the next start asks about it, and so does the tab of
	 *  that deck if it is still open. A copy at `from` that a tab of another deck has stays there (F14): that deck was
	 *  deleted and the file is a later one. When something cannot be read or written now, everything stays where it is.
	 *  `free`: the vault has no file at a path. `own`: whether a copy made on a file with this fingerprint is of the
	 *  renamed deck after all, asked when the deck brings none: another program had given it the name `from`. */
	move(from: string, to: string, free = this.free, own: (baseHash: string) => boolean | Promise<boolean> = () => true): Promise<void> {
		if (from === to) return Promise.resolve();
		this.leaving.push(from);
		/* Asked now: in its turn the deck may have been renamed again, even back to `from`. */
		const stay = this.claims.notOn(to);
		return this.turn(async () => {
			const tabs = this.claims.going(from, stay);
			const others = this.claims.at(from).some((claim) => claim.has && !tabs.includes(claim));
			if (tabs.length === 0 && (others || (await this.places(from)).length === 0) && (await this.isBack(to, own))) return;
			await this.makeRoom(to, free);
			const copy = others ? null : await this.whole(from);
			if (copy) await this.put({ ...copy, path: to });
			for (const claim of tabs) claim.said = claim.place = to;
			if (copy) await this.drop(from);
		}).finally(() => this.leaving.shift());
	}

	private readonly free = (path: string): boolean => this.host.free?.(path) ?? true;

	/** Whether the copy at `to` is the own one of a deck that brings none, left there when another program renamed it. */
	private async isBack(to: string, own: (baseHash: string) => boolean | Promise<boolean>): Promise<boolean> {
		if (this.claims.at(to).length > 0) return false;
		const marker = last(await this.places(to))?.marker;
		return marker !== undefined && own(marker.baseHash);
	}

	/** Empties `path` for another deck: what is there goes to a path of its own, or aside when it is damaged. */
	private async makeRoom(path: string, free = this.free): Promise<void> {
		const tabs = this.claims.at(path);
		const copy = await this.whole(path, true);
		if (copy || tabs.length > 0) {
			const other = await this.freePath(path, free);
			if (copy) await this.put({ ...copy, path: other });
			for (const claim of tabs) claim.place = other;
		}
		if (copy) return this.drop(path);
		while (await this.moveAside(path));
	}

	/** The last copy of `path` that is not damaged; the damaged ones after it are moved aside. When there is no other the
	 *  damaged one stays and this throws, unless `all` are to go. */
	private async whole(path: string, all = false): Promise<WorkingCopy | null> {
		for (;;) {
			try {
				return await this.get(path);
			} catch (e) {
				if (!(e instanceof DamagedCopy)) throw e;
				if (!all && (await this.places(path)).filter((place) => place.marker).length < 2) throw e;
				console.error("[deckjson] a working copy is damaged; it is kept aside", e);
				if (!(await this.moveAside(path))) return null;
			}
		}
	}

	private async moveAside(path: string): Promise<boolean> {
		const at = await this.aside(path);
		if (at === null) return false;
		for (const claim of this.claims.at(path)) claim.fresh = false;
		this.host.kept?.(path, at);
		return true;
	}

	/** Whether `path` has a copy. A deck file alone is what a write that failed left behind, and may be written over. */
	private async taken(path: string): Promise<boolean> {
		return (await this.places(path)).some((place) => place.marker !== null || place.foreign);
	}

	private async hasSaved(path: string): Promise<boolean> {
		return last(await this.places(path))?.marker.saved === true;
	}

	/** "name (1).deck" or the next number that has no file, no copy and no tab. The vault is ahead of the store: a path
	 *  it calls free can be the old one of a deck whose move is not over ("name (1).deck" renamed to "name.deck"), which
	 *  would take along what is put there. */
	private async freePath(path: string, free = this.free): Promise<string> {
		for (let n = 1; ; n++) {
			const other = numbered(path, n);
			if (free(other) && !this.leaving.includes(other) && this.claims.at(other).length === 0 && (await this.places(other)).length === 0) return other;
		}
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
		if (!place.marker) throw new DamagedCopy("the working copy has no whole marker");
		const { savedAt, baseHash, deck, videos, awaited, lacks, saved } = place.marker;
		const bytes = await this.port.readBinary(`${place.stem}.deck`);
		if (deck !== undefined && hashBytes(bytes) !== deck) throw new DamagedCopy("the working copy is not what was written");
		return { path, savedAt, baseHash, bytes, ...videosOf({ videos: videoFiles(videos), awaited: videoFiles(awaited), lacks: videoFiles(lacks) }), ...(saved === true ? { saved } : {}) };
	}

	/** Writes the copy and the videos of its deck. `from`: where the copy so far is. */
	private async putAll(copy: WorkingCopy, keep: KeepVideos | undefined, from = copy.path): Promise<void> {
		if (!keep) return this.put(copy);
		const before = saidFiles(last(await this.places(from))?.marker);
		const { there, awaited, missing } = await this.videos.look(keep, before);
		await this.put({ ...copy, videos: there, awaited, lacks: keep.lacks ?? {} });
		if (missing.length === 0) return;
		const more = await this.videos.write(missing, keep);
		if (Object.keys(more).length === 0) return;
		try {
			await this.put({ ...copy, videos: { ...there, ...more }, awaited: without(awaited, more), lacks: keep.lacks ?? {} });
		} catch (e) {
			/* The copy written before is there and awaits these videos; the next one has them. */
			console.error("[deckjson] cannot name the videos in the working copy", e);
			keep.failed(e instanceof Error ? e.message : String(e));
		}
	}

	private async put(copy: WorkingCopy): Promise<void> {
		if (!(await this.port.exists(this.dir))) await this.port.mkdir(this.dir);
		const places = await this.places(copy.path);
		const old = last(places);
		const free = this.stems(copy.path).filter((stem) => stem !== old?.stem);
		const stem = free.find((s) => !places.some((p) => p.stem === s)) ?? free[0];
		if (stem === undefined) return;
		const marker = { format: FORMAT, path: copy.path, savedAt: copy.savedAt, baseHash: copy.baseHash, seq: (old?.marker.seq ?? 0) + 1, deck: hashBytes(copy.bytes), ...videosOf(copy), ...(copy.saved ? { saved: true } : {}) };
		try {
			await this.fill(stem, copy.bytes, JSON.stringify(marker));
		} catch (e) {
			await this.tidy(stem);
			throw e;
		}
		this.seen.set(copy.path, stem);
		if (old) await this.tidy(old.stem);
		await this.tidyVideos(places, copy);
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
		const places = await this.places(path).catch(() => []);
		const newest = last(places)?.stem ?? first;
		/* The earlier copy goes first, so that a removal that is cut short does not bring it back. */
		await this.empty(newest === first ? second : first);
		await this.empty(newest);
		this.seen.delete(path);
		await this.tidyVideos(places);
	}

	/** The copies that were at `places` are gone: so are the videos only they had. */
	private tidyVideos(places: readonly Place[], now: SaidVideos = {}): Promise<void> {
		const still = new Set(neededFiles(now));
		return this.videos.tidy(places.flatMap(({ marker }) => neededFiles(marker ?? undefined)).filter((file) => !still.has(file)));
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

/** What is said about videos, without the parts that say nothing. */
function videosOf({ videos = {}, awaited = {}, lacks = {} }: SaidVideos): SaidVideos {
	return Object.fromEntries(Object.entries({ videos, awaited, lacks }).filter(([, files]) => Object.keys(files).length > 0));
}

/** "Notes/talk.deck" and 2 give "Notes/talk (2).deck". */
export function numbered(path: string, n: number): string {
	const dot = path.lastIndexOf(".");
	const [stem, ext] = dot > path.lastIndexOf("/") + 1 ? [path.slice(0, dot), path.slice(dot)] : [path, ""];
	return `${stem} (${String(n)})${ext}`;
}
