/* The videos of the working copies (V01). A copy is written every few seconds and a video can be hundreds of megabytes,
 * so a copy has only the names its deck uses; each video is a file of its own beside the copies, written once.
 *
 * Such a file is called `video-<length>-<fingerprint>.<ending>` after its content (hash.ts), and the marker of a copy
 * says which of these files each name in its deck stands for. So
 *  - a file that was cut short is not what its name says, and is written again or passed over, never used;
 *  - two decks that have one name for different videos have two files, two decks with the same video share one;
 *  - which files are still needed can be read from the markers alone.
 *
 * A marker names a file only after that file was read back whole. A file goes when the last marker that names it has
 * gone, looked up at that moment in all markers there are, also those of copies that were set aside (`kept-…`) and
 * those another computer's sync has put here. When one of them cannot be read, nothing is removed. */
import { isMediaName, mediaNameParts } from "../core/model/media-name";
import { isMarker, parsed, type FilePort } from "./copy-marker";
import { hashBytes } from "./hash";

/** Name of a video in the deck -> its file in the folder of the copies. */
export type VideoFiles = Readonly<Record<string, string>>;

/** The videos of the deck a copy is made of. */
export interface KeepVideos {
	/** `blob` is null for one whose content is not at hand: what the copy so far says about it stays. */
	readonly videos: readonly { readonly name: string; readonly blob: Blob | null }[];
	/** One of them is not in the folder; the copy itself is. */
	failed(why: string): void;
}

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

const fileName = (bytes: ArrayBuffer, name: string): string => `video-${hashBytes(bytes)}.${mediaNameParts(name)?.ext ?? ""}`;
const baseName = (path: string): string => path.split("/").pop() ?? "";

/** Only to be used in the turns of the store of the copies: a removal must not meet a copy half written. */
export class CopyVideos {
	/** Files read back whole since the plugin started. */
	private readonly whole = new Set<string>();
	private readonly named = new WeakMap<Blob, string>();
	private readonly failures = new Map<string, { at: number; why: string }>();

	constructor(private readonly port: FilePort, private readonly dir: string, private readonly now: () => number) {}

	/** Which of the videos are in the folder already, and which are to be written. `before`: what the copy so far names;
	 *  it stays for a video whose content is not at hand, which may be there and only not readable just now. */
	async look(keep: KeepVideos, before: VideoFiles): Promise<{ there: VideoFiles; missing: readonly Video[] }> {
		const there: Record<string, string> = {};
		const missing: Video[] = [];
		for (const { name, blob } of keep.videos) {
			const said = before[name];
			if (!blob) {
				if (said !== undefined) there[name] = said;
				continue;
			}
			try {
				const file = await this.fileOf(name, blob);
				const failure = this.failures.get(file);
				if (await this.isWhole(file)) there[name] = file;
				else if (failure && this.now() - failure.at < RETRY_MS) keep.failed(failure.why);
				else missing.push({ name, blob });
			} catch (e) {
				this.tell(keep, name, e);
				if (said !== undefined) there[name] = said;
			}
		}
		return { there, missing };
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
				if (!file) continue;
				this.failures.set(file, { at: this.now(), why });
				await this.remove(file).catch(() => undefined); // what is left of it is not whole, and is written over
			}
		}
		return there;
	}

	/** The content `name` has in a copy that says `files`. "same": it is `known`. Null when the folder does not have it. */
	async read(files: VideoFiles | undefined, name: string, known?: Blob): Promise<ArrayBuffer | "same" | null> {
		const file = videoFiles(files)[name];
		if (file === undefined) return null;
		if (known && (await this.fileOf(name, known)) === file) return "same";
		return this.readWhole(file, name);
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
		let file = this.named.get(blob);
		if (file === undefined) this.named.set(blob, (file = fileName(await blob.arrayBuffer(), name)));
		return file;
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
			for (const file of Object.values(videoFiles(marker.videos))) used.add(file);
		}
		return used;
	}
}
