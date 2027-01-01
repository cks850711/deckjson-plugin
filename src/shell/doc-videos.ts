/* The videos of a deck that is open in a tab, or is made from a working copy (V01): where each one's content is looked
 * for, and what the person is told when it is nowhere. The deck has only names; the contents are in the store all tabs
 * share (media-store.ts), in the .deck file, and beside the working copy (copy-videos.ts).
 *
 * Two rules:
 *  - While the content of one video cannot be found or read, nothing is removed that may be the last place it is in.
 *    The deck is saved all the same, without that video; the copy and its video files stay, marked as having nothing
 *    unsaved, and a later save puts the video in once it can be read. owed() is asked before any copy is removed.
 *  - A name alone does not say which video is meant: another deck may have brought a different one under it. What the
 *    copy says about its video decides, then what the tab's own file had under the name; when neither says anything, the
 *    video counts as not found. */
import { deckToBytes } from "../core/io/container";
import { mediaNames, mediaSlots } from "../core/io/media";
import { MediaStore, type FileVideos } from "../core/io/media-store";
import { mediaNameParts } from "../core/model/media-name";
import { cloneJson } from "../core/model/util";
import { readCopyDeck, type DeckLimits } from "./copy-read";
import type { CopyStore, WorkingCopy } from "./copy-types";
import { saidFiles, type FoundVideo, type KeepVideos, type SaidVideos, type VideoFiles } from "./copy-videos";
import { toBuffer } from "./deck-write";
import type { DocDeps } from "./doc-types";

export { MediaStore };

/** A video a copy says is its own and that is not at hand. "unread": it is there and cannot be read now. "gone": it is
 *  not there, or not whole. */
interface Waiting {
	/** The file the copy says it is in. */
	readonly file: string;
	state: "unread" | "gone";
}

interface Places {
	readonly copies: Pick<CopyStore, "video">;
	readonly media: MediaStore;
}

/** One that is in memory under the very name comes first, so that the deck can keep it. */
const look = ({ copies, media }: Places, copy: SaidVideos, name: string) =>
	copies.video?.(copy, name, (size) => media.ofSize(size).sort(([a], [b]) => Number(b === name) - Number(a === name))) ?? "unsaid";

/** The name in the store for what `copy` calls `name`; one without content when it is not at hand, and then `waiting`
 *  when the copy says which video it is. `file`: what the tab's own file had. */
async function fetchVideo(at: Places, copy: SaidVideos, name: string, file?: FileVideos): Promise<{ name: string; waiting?: Waiting }> {
	const { media } = at;
	const inFile = saidFiles(copy)[name] ?? "";
	let state: Waiting["state"] = "gone";
	try {
		const found = await look(at, copy, name);
		if (found === "unsaid") return { name: file?.names.get(name) ?? (await media.reserve(name)) };
		const before = media.awaiting(inFile);
		if (found && before !== undefined) {
			const content = contentOf(found, media);
			if (content) media.give(before, content);
			return { name: before };
		}
		if (found) return { name: "at" in found ? found.at : await media.put(name, new Uint8Array(found.bytes)) };
	} catch (e) {
		console.error("[deckjson] cannot read a video of the working copy now", e);
		state = "unread";
	}
	return { name: await media.reserve(name, inFile), waiting: { file: inFile, state } };
}

const contentOf = (found: Exclude<FoundVideo, "unsaid" | null>, media: MediaStore): Blob | Uint8Array | undefined => ("at" in found ? media.get(found.at) : new Uint8Array(found.bytes));

function rename(deck: unknown, names: ReadonlyMap<string, string>): void {
	for (const slot of mediaSlots(deck)) slot.media = names.get(slot.media) ?? slot.media;
}

/** The bytes of `copy` as a .deck file that stands for itself: with its videos in it. Throws when one of them is there
 *  and cannot be read just now: the copy would be removed after this, and the video with it. `gone` is told the files of
 *  those that are not to be found, by their names in the new file. */
export async function asFile(copies: Pick<CopyStore, "video">, media: MediaStore, copy: WorkingCopy, limits?: DeckLimits, gone?: (files: VideoFiles) => void): Promise<ArrayBuffer> {
	const deck = await readCopyDeck(copy.bytes, limits);
	const names = new Map<string, string>();
	const left: Record<string, string> = {};
	for (const name of mediaNames(deck)) {
		const got = await fetchVideo({ copies, media }, copy, name);
		if (got.waiting?.state === "unread") throw new Error("a video of the working copy cannot be read now");
		if (got.waiting) left[got.name] = got.waiting.file;
		names.set(name, got.name);
	}
	if (names.size === 0) return copy.bytes;
	rename(deck, names);
	if (Object.keys(left).length > 0) gone?.(left);
	return toBuffer(await deckToBytes(deck as object, { media }));
}

/** What the person knows the videos `names` of `deck` by: the files they were made from. */
function labels(deck: unknown, names: readonly string[]): string[] {
	const slots = mediaSlots(deck) as { media: string; src?: { name?: unknown } }[];
	return names.map((name) => {
		const said = slots.find((slot) => slot.media === name)?.src?.name;
		return typeof said === "string" && said ? said : name;
	});
}

/** What one tab does about the videos of its deck. */
export class DocVideos {
	/** The names the person was told about: once for each is enough. */
	private readonly told = new Set<string>();
	private failed = false;
	private file: FileVideos | undefined;
	/** By the name in the tab's deck. */
	private readonly waiting = new Map<string, Waiting>();
	/** The videos the deck file names and does not have, and a working copy has or had: by the name in the tab's deck, with
	 *  the one in the file. */
	private lacks = new Map<string, { readonly name: string; readonly file: string }>();
	/** The person closes the deck without putting into the file what has turned up. */
	private waived = false;

	constructor(private readonly d: Pick<DocDeps, "copies" | "media" | "ui">) {}

	/** The tab shows the file whose bytes these are. */
	begin(bytes: ArrayBuffer): void {
		this.file = this.d.media?.openedFrom(bytes);
		this.waiting.clear();
		this.lacks.clear();
		this.waived = false;
	}

	/** Tells about the videos of `deck` whose content is not at hand. */
	check(deck: unknown): void {
		const { media, ui } = this.d;
		if (!media) return;
		this.join(deck, media);
		const lost = mediaNames(deck).filter((name) => !media.get(name) && !this.told.has(name));
		for (const name of lost) this.told.add(name);
		const unread = lost.filter((name) => this.waiting.get(name)?.state === "unread");
		const damaged = lost.filter((name) => !this.waiting.has(name) && this.file?.damaged.includes(name));
		const missing = lost.filter((name) => !unread.includes(name) && !damaged.includes(name));
		if (unread.length > 0) ui.videosUnread?.(labels(deck, unread), false);
		if (damaged.length > 0) ui.videosDamaged?.(labels(deck, damaged));
		if (missing.length > 0) ui.videosMissing?.(missing.length, labels(deck, missing));
	}

	/** A video pasted from the deck of another tab that waits for it: this one waits for it too. */
	private join(deck: unknown, media: MediaStore): void {
		for (const name of mediaNames(deck)) {
			const file = media.expected(name);
			if (file !== undefined && !this.waiting.has(name)) this.waiting.set(name, { file, state: "unread" });
		}
	}

	/** What the working copy of `deck` needs; undefined when there are no videos to think of. */
	keep(deck: unknown): KeepVideos | undefined {
		const { media, ui } = this.d;
		this.check(deck);
		if (!media) return undefined;
		const held = Array.from(this.waiting).filter(([, w]) => w.state === "unread").map(([name]) => name);
		const names = Array.from(new Set([...mediaNames(deck), ...this.lacks.keys(), ...held]));
		if (names.length === 0) return undefined;
		return {
			videos: names.map((name) => ({ name, blob: media.get(name) ?? null, file: this.waiting.get(name)?.file })),
			lacks: Object.fromEntries(Array.from(this.lacks.values(), ({ name, file }) => [name, file])),
			failed: (why) => {
				if (!this.failed) ui.videoNotKept?.(why);
				this.failed = true;
			},
		};
	}

	/** Takes over the videos of a working copy of this tab's deck. `baseline`: the deck as the file has it. `restored`: the
	 *  deck of the copy when it is put back; it is given the names the videos have here. Without it, the copy has nothing
	 *  to put back but the videos the file lacks; when one of those has another name here, the file's deck with that name
	 *  is returned. */
	async take(copy: WorkingCopy, baseline: unknown, restored?: unknown): Promise<unknown> {
		const { copies, media } = this.d;
		if (!media) return null;
		const at = { copies, media };
		const said = saidFiles(copy);
		const used = new Set(mediaNames(restored));
		const filled = new Map<string, string>();
		const asked = new Set<string>();
		for (const [name, here] of this.file?.missing ?? mediaNames(baseline).map((name) => [name, name] as const)) {
			/* A copy written before the file was saved does not say what the file lacks; then the same name will do, unless it
			   is a numbered one, which may be another video's in the copy. */
			const file = copy.lacks?.[name] ?? (mediaNameParts(name)?.numbered ? undefined : said[name]);
			if (file === undefined) continue;
			asked.add(file);
			media.expect(here, file);
			const got = await fetchVideo(at, { awaited: { [name]: file } }, name);
			if (got.waiting) this.waiting.set(got.name, got.waiting);
			this.lacks.set(got.name, { name, file });
			if (got.name !== here) filled.set(here, got.name);
		}
		const names = new Map<string, string>();
		for (const name of used) {
			const got = await fetchVideo(at, copy, name, this.file);
			names.set(name, got.name);
			if (got.waiting) this.waiting.set(got.name, got.waiting);
		}
		const rest = [...Object.entries(said).filter(([name]) => !used.has(name)), ...Object.entries(copy.lacks ?? {})];
		for (const [name, file] of rest) if (!asked.has(file)) await this.leave(at, name, file);
		if (restored !== undefined) rename(restored, names);
		if (restored !== undefined || filled.size === 0) return null;
		const deck = cloneJson(baseline);
		rename(deck, filled);
		return deck;
	}

	/** A video of the copy that neither the file nor what is put back asks for. It may go with the copy, but not when it
	 *  cannot be read now: nobody could look at it before it is gone. */
	private async leave(at: Places, name: string, file: string): Promise<void> {
		try {
			await look(at, { awaited: { [name]: file } }, name);
		} catch {
			this.waiting.set(await at.media.reserve(name, file), { file, state: "unread" });
		}
	}

	/** Another try for what was not at hand. */
	async gather(): Promise<void> {
		const { copies, media } = this.d;
		if (!media) return;
		for (const [name, w] of Array.from(this.waiting)) {
			try {
				const found = await look({ copies, media }, { awaited: { [name]: w.file } }, name);
				w.state = "gone";
				const content = found === null || found === "unsaid" ? undefined : contentOf(found, media);
				if (!content) continue;
				media.give(name, content); // nothing to do when another tab got it first
				this.waiting.delete(name);
			} catch {
				w.state = "unread";
			}
		}
	}

	/** Before the working copy is removed: null when it may go. Otherwise it has to stay, with these videos. */
	async owed(deck: unknown): Promise<KeepVideos | null> {
		await this.gather();
		const names = new Set(mediaNames(deck));
		const needed = this.lacks.size > 0 || Array.from(this.waiting).some(([name, w]) => w.state === "unread" || names.has(name));
		return (needed && this.keep(deck)) || null;
	}

	/** Whether saving `deck` would put a video into the file that the file lacks. */
	due(deck: unknown): boolean {
		if (this.lacks.size === 0 || this.waived) return false;
		return mediaNames(deck).some((name) => this.lacks.has(name) && this.d.media?.get(name));
	}

	/** The person leaves the deck without saving: what is due is no reason to ask again. */
	waive(): void {
		this.waived = true;
	}

	/** The videos a file made of `deck` now would not have. */
	left(deck: unknown): string[] {
		return mediaNames(deck).filter((name) => !this.d.media?.get(name));
	}

	/** `deck` is in the file now, without the videos `left`. */
	wrote(deck: unknown, left: readonly string[]): void {
		this.waived = false;
		this.lacks = new Map(left.flatMap((name) => {
			const file = this.waiting.get(name)?.file;
			return file === undefined ? [] : [[name, { name, file }] as const];
		}));
		const unread = left.filter((name) => this.waiting.get(name)?.state === "unread");
		if (unread.length > 0) this.d.ui.videosUnread?.(labels(deck, unread), true);
	}
}
