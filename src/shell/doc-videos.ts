/* The videos of a deck that is open in a tab, or is made from a working copy (V01): where each one's content is looked
 * for, and what the person is told when it is nowhere. The deck has only names; the contents are in the store all tabs
 * share (media-store.ts), in the .deck file, and beside the working copy (copy-videos.ts).
 *
 * Two rules:
 *  - While the content of one video cannot be found or read, nothing is removed that may be the last place it is in.
 *    The deck is saved all the same, without that video; the copy and its video files stay, marked as having nothing
 *    unsaved, and a later save puts the video in once it can be read. owes() is that rule, and TabCopy.settle() the
 *    place where it is asked.
 *  - A name alone does not say which video is meant: another deck may have brought a different one under it. What the
 *    copy says about its video decides, then what the tab's own file had under the name; when neither says anything, the
 *    video counts as not found. */
import { deckToBytes } from "../core/io/container";
import { mediaNames, mediaSlots } from "../core/io/media";
import { MediaStore, type FileVideos } from "../core/io/media-store";
import { mediaNameParts } from "../core/model/media-name";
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
	/** "sought": being looked for. "there": a spare one that could be read, and is not taken into memory. */
	state: "unread" | "gone" | "sought" | "there";
	/** No deck that is shown asks for it: it is only not to be removed before anyone could look at it. */
	spare?: boolean;
}

/** How long putting a copy back may look for its videos: the editor is away meanwhile. The rest is looked for after. */
export const FIND_MS = 10_000;

interface Places {
	readonly copies: Pick<CopyStore, "video">;
	readonly media: MediaStore;
}

/** One that is in memory under the very name comes first, so that the deck can keep it. */
const look = ({ copies, media }: Places, copy: SaidVideos, name: string) =>
	copies.video?.(copy, name, (size) => media.ofSize(size).sort(([a], [b]) => Number(b === name) - Number(a === name))) ?? "unsaid";

/** The name in the store for what `copy` calls `name`; one without content when it is not at hand, and then `waiting`
 *  when the copy says which video it is. `file`: what the tab's own file had. */
async function fetchVideo(at: Places, copy: SaidVideos, name: string, file?: FileVideos, late?: Promise<never>): Promise<{ name: string; waiting?: Waiting }> {
	const { media } = at;
	const inFile = saidFiles(copy)[name] ?? "";
	let state: Waiting["state"] = "gone";
	try {
		const sought: Promise<FoundVideo> = Promise.resolve(look(at, copy, name));
		const found = await (late ? Promise.race([sought, late]) : sought);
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

/** The file `said` has for the video `here` of `deck`, told by the element: one that has the same id in `other`, the deck of
 *  the copy, and a name that only differs in its number, which is given anew with every opening. */
function sameElement(deck: unknown, here: string, other: unknown, said: VideoFiles): string | undefined {
	const hash = mediaNameParts(here)?.hash;
	type Slot = { readonly id?: unknown; readonly media: string };
	const ids = new Set((mediaSlots(deck) as Slot[]).filter((slot) => slot.media === here && slot.id !== undefined).map((slot) => slot.id));
	const twin = (mediaSlots(other) as Slot[]).find((slot) => ids.has(slot.id) && mediaNameParts(slot.media)?.hash === hash && said[slot.media] !== undefined);
	return twin && said[twin.media];
}

/** What one tab does about the videos of its deck. The names in the deck never change while it is shown: what a name
 *  stands for turns out later, and then the store gets its content. */
export class DocVideos {
	/** The names the person was told about: once for each is enough. */
	private readonly told = new Set<string>();
	private failed = false;
	private file: FileVideos | undefined;
	/** The videos the deck file names and does not have: the name in it -> the one in the tab's deck. */
	private missing: ReadonlyMap<string, string> = new Map();
	/** By the name in the tab's deck. */
	private waiting = new Map<string, Waiting>();
	/** Those of `missing` a working copy has or had: by the name in the tab's deck, with the one in the file. */
	private lacks = new Map<string, { readonly name: string; readonly file: string }>();
	/** The others: nobody can say which videos they are. */
	private unknown = new Set<string>();
	/** The person closes the deck without putting into the file what has turned up. */
	private waived = false;

	constructor(private readonly d: Pick<DocDeps, "copies" | "media" | "ui" | "timers">) {}

	/** The tab shows the file whose bytes these are, as `deck`. */
	begin(bytes: ArrayBuffer, deck: unknown): void {
		const { media } = this.d;
		this.file = media?.openedFrom(bytes);
		this.missing = this.file?.missing ?? new Map(mediaNames(deck).filter((name) => media && !media.get(name)).map((name) => [name, name]));
		this.waiting = new Map();
		this.lacks.clear();
		this.unknown = new Set(this.missing.values());
		this.waived = false;
	}

	/** No working copy says more about the videos of the file than it has. */
	release(): void {
		this.d.media?.release(this.file);
	}

	/** Tells about the videos of `deck` whose content is not at hand, apart from those still being looked for. */
	check(deck: unknown): void {
		const { media, ui } = this.d;
		if (!media) return;
		this.join(deck, media);
		const lost = mediaNames(deck).filter((name) => !media.get(name) && !this.told.has(name) && this.waiting.get(name)?.state !== "sought");
		for (const name of lost) this.told.add(name);
		const unread = lost.filter((name) => this.waiting.get(name)?.state === "unread");
		const damaged = lost.filter((name) => !unread.includes(name) && this.file?.damaged.includes(name));
		const missing = lost.filter((name) => !unread.includes(name) && !damaged.includes(name));
		if (unread.length > 0) ui.videosUnread?.(labels(deck, unread), false);
		if (damaged.length > 0) ui.videosDamaged?.(labels(deck, damaged));
		if (missing.length > 0) ui.videosMissing?.(missing.length, labels(deck, missing));
	}

	/** A video pasted from the deck of another tab that waits for it: this one waits for it too. */
	private join(deck: unknown, media: MediaStore): void {
		for (const name of mediaNames(deck)) {
			const known = this.waiting.get(name);
			const file = media.expected(name);
			if (!known && file !== undefined) this.waiting.set(name, { file, state: "unread" });
			if (!known?.spare) continue;
			known.spare = false;
			if (known.state === "there") known.state = "unread";
		}
	}

	/** Whether the file lacks a video that may be this spare one: nobody can say, so it stays. */
	private unsure(name: string): boolean {
		const hash = mediaNameParts(name)?.hash;
		return Array.from(this.unknown).some((other) => mediaNameParts(other)?.hash === hash);
	}

	/** Whether `w` is to stay in the folder, whatever the deck names. */
	private held(name: string, w: Waiting): boolean {
		return w.state === "unread" || w.state === "sought" || (w.spare === true && this.unsure(name));
	}

	/** THE rule (V01): whether a working copy has to be there although the deck is in its file. It may hold the last
	 *  place of a video, or be what says which video the file lacks. Every way a copy is removed, and every save, asks this. */
	owes(): boolean {
		return this.lacks.size > 0 || Array.from(this.waiting).some(([name, w]) => this.held(name, w));
	}

	/** The same after another try to read them, so that the copy can go: null when it may, otherwise the videos it is for. */
	async owed(deck: unknown): Promise<KeepVideos | null> {
		if (this.d.media) this.join(deck, this.d.media);
		await this.gather();
		return (this.owes() && this.keep(deck)) || null;
	}

	/** What the working copy of `deck` needs; undefined when there are no videos to think of. */
	keep(deck: unknown): KeepVideos | undefined {
		const { media, ui } = this.d;
		this.check(deck);
		if (!media) return undefined;
		const held = Array.from(this.waiting).filter(([name, w]) => this.held(name, w)).map(([name]) => name);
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

	/** Takes over what a working copy of this tab's deck says about videos, without looking for any. `deck`: the deck of
	 *  the copy. `shown`: the one of the file. `back`: the names in `deck`, when that is put back; fetch() is for those. */
	async adopt(copy: WorkingCopy, deck: unknown, shown: unknown, back: ReadonlySet<string> = new Set()): Promise<void> {
		const { media } = this.d;
		if (!media) return;
		const { waiting } = this;
		const said = saidFiles(copy);
		const asked = new Set<string>();
		for (const [name, here] of this.missing) {
			/* The element tells best. A copy written before the file was saved says no `lacks`; then the same name will do,
			   unless it is a numbered one, which may be another video's in the copy. */
			const file = sameElement(shown, here, deck, said) ?? copy.lacks?.[name] ?? (mediaNameParts(name)?.numbered ? undefined : said[name]);
			if (file === undefined) continue;
			asked.add(file);
			media.expect(here, file);
			waiting.set(here, { file, state: "unread" });
			this.lacks.set(here, { name, file });
			this.unknown.delete(here);
		}
		const rest = [...Object.entries(said).filter(([name]) => !back.has(name)), ...Object.entries(copy.lacks ?? {})];
		for (const [name, file] of rest) {
			if (asked.has(file)) continue;
			asked.add(file);
			const at = await media.reserve(name, file);
			if (!waiting.has(at)) waiting.set(at, { file, state: "unread", spare: true }); // not this.waiting: another file may be shown by now
		}
	}

	/** Puts the videos of `deck`, the deck of `copy`, where the editor will find them, and gives `deck` the names they have
	 *  here. What is not found in time is looked for after that. */
	async fetch(copy: WorkingCopy, deck: unknown, shown: unknown): Promise<void> {
		const { copies, media, timers } = this.d;
		const used = new Set(mediaNames(deck));
		await this.adopt(copy, deck, shown, used);
		if (!media || (used.size === 0 && this.waiting.size === 0)) return;
		let over = false;
		let handle: unknown;
		const late = new Promise<never>((_, no) => (handle = timers.set(() => ((over = true), no(new Error("looking for the videos takes too long"))), FIND_MS)));
		late.catch(() => undefined);
		const names = new Map<string, string>();
		for (const name of used) {
			const got = await fetchVideo({ copies, media }, copy, name, this.file, late);
			names.set(name, got.name);
			if (got.waiting) this.waiting.set(got.name, got.waiting);
		}
		rename(deck, names);
		const all = this.gather();
		await Promise.race([all, late]).catch(() => undefined);
		timers.clear(handle);
		if (over) void all.then(() => this.check(deck));
	}

	/** Another try for what was not at hand; not for what is being looked for already. */
	async gather(): Promise<void> {
		const { copies, media } = this.d;
		if (!media) return;
		const { waiting } = this;
		const todo = Array.from(waiting).filter(([, w]) => w.state === "unread" || w.state === "gone");
		for (const [, w] of todo) w.state = "sought";
		for (const [name, w] of todo) {
			try {
				const found = await look({ copies, media }, { awaited: { [name]: w.file } }, name);
				const content = found === null || found === "unsaid" ? undefined : contentOf(found, media);
				w.state = content ? "there" : "gone";
				if (!content || w.spare) continue;
				media.give(name, content); // nothing to do when another tab got it first
				waiting.delete(name);
			} catch {
				w.state = "unread";
			}
		}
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

	/** The videos a file made of `deck` now would not have, each with the file a working copy says it is in, if one does. */
	left(deck: unknown): Map<string, string | undefined> {
		return new Map(mediaNames(deck).filter((name) => !this.d.media?.get(name)).map((name) => [name, this.fileOf(name)]));
	}

	private fileOf(name: string): string | undefined {
		return this.waiting.get(name)?.file ?? this.lacks.get(name)?.file;
	}

	/** The deck is in the file now, without the videos `left`. One of them may have been found, or a copy may have said
	 *  which one it is, while the file was written. */
	wrote(left: ReadonlyMap<string, string | undefined>): void {
		this.waived = false;
		this.missing = new Map(Array.from(left.keys(), (name) => [name, name]));
		this.lacks = new Map(Array.from(left).flatMap(([name, before]) => {
			const file = before ?? this.fileOf(name);
			return file === undefined ? [] : [[name, { name, file }] as const];
		}));
		this.unknown = new Set(Array.from(left.keys()).filter((name) => !this.lacks.has(name)));
	}

	/** `deck` was saved without the videos `left`. `kept`: whether the working copy is there that has them put in by a later
	 *  save ("here"), or is kept under another name ("apart"). Nothing else may be promised. */
	tell(deck: unknown, left: ReadonlyMap<string, unknown>, kept: "here" | "apart" | "no"): void {
		const unread = Array.from(left.keys()).filter((name) => this.waiting.get(name)?.state === "unread");
		if (unread.length === 0) return;
		if (kept === "here") this.d.ui.videosUnread?.(labels(deck, unread), true);
		else this.d.ui.videosUnkept?.(labels(deck, unread), kept === "apart");
	}
}
