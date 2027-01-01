/* The videos of the working copies (V01). A copy is written every few seconds and a video can be hundreds of megabytes,
 * so a copy has only the names its deck uses; each video is a file of its own beside the copies, written once.
 *
 * Such a file is called `video-<length>-<fingerprint>.<ending>` after its content (hash.ts), and the marker of a copy
 * says which of these files each name in its deck stands for. So
 *  - a file that was cut short is not what its name says, and is written again or passed over, never used;
 *  - two decks that have one name for different videos have two files, two decks with the same video share one;
 *  - which files are still needed can be read from the markers alone.
 *
 * A marker names a file among its `videos` only after that file was read back whole. A video that is not there yet, could
 * not be written, or cannot be looked at now is `awaited`: the copy says which one it is, so that another deck's video
 * with the same name is never taken for it, and its file, when there is one after all, is found and not removed.
 *
 * A file goes when the last marker that names it has gone, looked up at that moment in all markers there are, also those
 * of copies that were set aside (`kept-…`) and those another computer's sync has put here. When one of them cannot be
 * read, nothing is removed. */
import { isMediaName, mediaNameParts } from "../core/model/media-name";
import { isMarker, parsed, type FilePort } from "./copy-marker";
import { hashBytes } from "./hash";

/** Name of a video in the deck -> its file in the folder of the copies. */
export type VideoFiles = Readonly<Record<string, string>>;

/** The videos of the deck a copy is made of. */
export interface KeepVideos {
	/** `blob` is null for one whose content is not at hand; `file` is then the one it is said to be in, and without that
	 *  what the copy so far says about it stays. */
	readonly videos: readonly { readonly name: string; readonly blob: Blob | null; readonly file?: string | undefined }[];
	/** What the copy is to say about the videos the deck file lacks (copy-types.ts). */
	readonly lacks?: VideoFiles;
	/** One of them is not in the folder; the copy itself is. */
	failed(why: string): void;
}

/** What a copy says about the videos of its deck. */
export interface SaidVideos {
	/** Those whose file is there. */
	readonly videos?: VideoFiles;
	/** Those whose file was not there, or could not be looked at, when the copy was written. */
	readonly awaited?: VideoFiles;
	/** Those the deck file lacks, by their names there. */
	readonly lacks?: VideoFiles;
}

/** What became of a video a copy may say something about: it is the one the store of the tabs has as `at`, or here are
 *  its `bytes`. "unsaid": the copy does not say which video it is. Null: it says so, and that one is not to be found. */
export type FoundVideo = { readonly at: string } | { readonly bytes: ArrayBuffer } | "unsaid" | null;

/** The videos of a length that are in memory, by name. */
export type KnownVideos = (size: number) => readonly (readonly [string, Blob])[];

interface Video {
	readonly name: string;
	readonly blob: Blob;
}

const FILE = /^video-\d{1,16}-[0-9a-f]{1,14}\.(?:mp4|m4v|mov|webm)$/;
/** A video that could not be written is not tried again with every copy: on a full disk that would be all the time. */
const RETRY_MS = 60_000;
/** A video no copy names is what a crash left behind, or its marker is still on its way from another computer. */
const ORPHAN_MS = 7 * 24 * 60 * 60 * 1000;

/** What a marker says about videos, as far as it can be true: names of videos, and files of this folder. */
export function videoFiles(said: unknown): VideoFiles {
	if (typeof said !== "object" || said === null) return {};
	return Object.fromEntries(Object.entries(said).filter((e): e is [string, string] => isMediaName(e[0]) && typeof e[1] === "string" && FILE.test(e[1])));
}

/** Name -> file for everything a copy or a marker says, whether the file was there or not. */
export const saidFiles = (said: { videos?: unknown; awaited?: unknown } | undefined): VideoFiles => ({ ...videoFiles(said?.awaited), ...videoFiles(said?.videos) });

/** Every file a copy or a marker names. */
export const neededFiles = (said: { videos?: unknown; awaited?: unknown; lacks?: unknown } | undefined): string[] => [...Object.values(saidFiles(said)), ...Object.values(videoFiles(said?.lacks))];

/** What is in `all` and not in `some`. */
export const without = (all: VideoFiles, some: VideoFiles): VideoFiles => Object.fromEntries(Object.entries(all).filter(([name]) => some[name] === undefined));

const stem = (file: string): string => file.slice(0, file.lastIndexOf("."));
const baseName = (path: string): string => path.split("/").pop() ?? "";

/** Only to be used in the turns of the store of the copies: a removal must not meet a copy half written. */
export class CopyVideos {
	/** Files read back whole since the plugin started. */
	private readonly whole = new Set<string>();
	private readonly prints = new WeakMap<Blob, string>();
	private readonly failures = new Map<string, { at: number; why: string }>();

	constructor(private readonly port: FilePort, private readonly dir: string, private readonly now: () => number) {}

	/** Which of the videos are in the folder already, which are awaited, and which of these are to be written. `before`:
	 *  what the copy so far says, for a video whose content is not at hand. */
	async look(keep: KeepVideos, before: VideoFiles): Promise<{ there: VideoFiles; awaited: VideoFiles; missing: readonly Video[] }> {
		const there: Record<string, string> = {};
		const awaited: Record<string, string> = {};
		const missing: Video[] = [];
		for (const { name, blob, file: where } of keep.videos) {
			const said = where ?? before[name];
			if (said !== undefined) awaited[name] = said;
			if (!blob) continue;
			try {
				const file = (awaited[name] = await this.fileOf(name, blob));
				const failure = this.failures.get(file);
				if (await this.isWhole(file)) there[name] = file;
				else if (failure && this.now() - failure.at < RETRY_MS) keep.failed(failure.why);
				else missing.push({ name, blob });
			} catch (e) {
				this.tell(keep, name, e);
			}
		}
		return { there, awaited: without(awaited, there), missing };
	}

	/** Writes videos into the folder, which is there; the ones it has now. */
	async write(videos: readonly Video[], keep: KeepVideos): Promise<VideoFiles> {
		const there: Record<string, string> = {};
		for (const { name, blob } of videos) {
			let file = "";
			try {
				file = await this.fileOf(name, blob);
				await this.fill(file, await blob.arrayBuffer());
				there[name] = file;
				this.failures.delete(file);
			} catch (e) {
				const why = this.tell(keep, name, e);
				if (file && (await this.isBroken(file))) {
					this.failures.set(file, { at: this.now(), why });
					await this.remove(file).catch(() => undefined); // what is left of it, and is written over
				}
			}
		}
		return there;
	}

	/** The video a copy that says `said` calls `name`: looked for among those in memory, then in the folder. Throws when
	 *  it is in the folder and cannot be read now. */
	async find(said: SaidVideos, name: string, known: KnownVideos): Promise<FoundVideo> {
		const file = saidFiles(said)[name];
		if (file === undefined) return "unsaid";
		for (const [at, blob] of known(Number(file.split("-")[1]))) if (stem(await this.fileOf(at, blob)) === stem(file)) return { at };
		const bytes = await this.readWhole(file, name);
		return bytes && { bytes };
	}

	/** Whether one of the videos a copy says is in the folder and cannot be read now. */
	async anyStuck(said: SaidVideos): Promise<boolean> {
		for (const file of new Set(neededFiles(said))) {
			try {
				await this.readWhole(file, file);
			} catch (e) {
				console.error(`[deckjson] the video ${file} of a working copy cannot be read now`, e);
				return true;
			}
		}
		return false;
	}

	/** Removes those of `files` that no marker names any more. Never throws: the copies are right either way. */
	async tidy(files: Iterable<string>): Promise<void> {
		const left = new Set(files);
		if (left.size === 0) return;
		try {
			const used = await this.used();
			for (const file of left) if (used && !used.has(file)) await this.remove(file);
		} catch (e) {
			console.error("[deckjson] cannot remove the videos of a working copy", e);
		}
	}

	/** Removes the videos that have been here for long without a copy that names them. */
	async sweep(): Promise<void> {
		const old: string[] = [];
		try {
			for (const path of await this.list()) {
				const stat = FILE.test(baseName(path)) ? await this.port.stat?.(path) : null;
				if (stat && this.now() - Math.max(stat.mtime, stat.ctime) > ORPHAN_MS) old.push(baseName(path));
			}
		} catch (e) {
			console.error("[deckjson] cannot look for videos without a working copy", e);
		}
		await this.tidy(old);
	}

	private tell(keep: KeepVideos, name: string, e: unknown): string {
		console.error(`[deckjson] cannot keep the video ${name} with the working copy`, e);
		const why = e instanceof Error ? e.message : String(e);
		keep.failed(why);
		return why;
	}

	private async fileOf(name: string, blob: Blob): Promise<string> {
		let print = this.prints.get(blob);
		if (print === undefined) this.prints.set(blob, (print = hashBytes(await blob.arrayBuffer())));
		return `video-${print}.${mediaNameParts(name)?.ext ?? ""}`;
	}

	private async isWhole(file: string): Promise<boolean> {
		if (this.whole.has(file)) return this.port.exists(`${this.dir}/${file}`);
		return (await this.readWhole(file, file)) !== null;
	}

	private async readWhole(file: string, name: string): Promise<ArrayBuffer | null> {
		const path = `${this.dir}/${file}`;
		if (!(await this.port.exists(path))) return null;
		const bytes = await this.port.readBinary(path);
		if (!file.startsWith(`video-${hashBytes(bytes)}.`)) {
			console.error(`[deckjson] the video ${name} kept with a working copy is not whole`);
			return null;
		}
		this.whole.add(file);
		return bytes;
	}

	private async fill(file: string, bytes: ArrayBuffer): Promise<void> {
		await this.remove(file);
		await this.port.writeBinary(`${this.dir}/${file}`, bytes);
		if (!(await this.readWhole(file, file))) throw new Error("the video on disk is not what was written");
	}

	/** Whether a write that failed left nothing, or something that is not whole. When only reading it back failed, it may
	 *  be whole, and stays. */
	private async isBroken(file: string): Promise<boolean> {
		try {
			return !(await this.readWhole(file, file));
		} catch {
			return false;
		}
	}

	private async remove(file: string): Promise<void> {
		this.whole.delete(file);
		const path = `${this.dir}/${file}`;
		if (await this.port.exists(path)) await this.port.remove(path);
	}

	private async list(): Promise<string[]> {
		if (!this.port.list || !(await this.port.exists(this.dir))) return [];
		return (await this.port.list(this.dir)).files;
	}

	/** The files some marker names; null when that cannot be told. */
	private async used(): Promise<Set<string> | null> {
		if (!this.port.list) return null;
		const paths = await this.list();
		const used = new Set<string>();
		for (const path of paths) {
			const name = baseName(path);
			/* A copy that was set aside without its marker: nobody knows what it needs. */
			if (/^kept-.+\.deck$/.test(name) && !paths.includes(path.replace(/\.deck$/, ".json"))) return null;
			if (!/^(?:copy|kept)-.+\.json$/.test(name)) continue;
			const marker = parsed(await this.port.read(path));
			if (!isMarker(marker)) return null;
			for (const file of neededFiles(marker)) used.add(file);
		}
		return used;
	}
}
