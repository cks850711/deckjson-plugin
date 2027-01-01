/* Tabs on decks with videos, over one store of videos and one folder of working copies, as the plugin has them (V01).
 * Not a test file itself. `restart()` is the plugin after Obsidian was closed: the files are there, the store is empty. */
import { deckFromBytes } from "../../src/core/io/container";
import { MediaStore } from "../../src/core/io/media-store";
import { DeckDoc, type DocDeps } from "../../src/shell/deck-doc";
import { FolderCopyStore } from "../../src/shell/working-copy";
import { asBuffer, elementsOf, type Rec } from "../core/v01-helpers";
import { CopyFolder } from "./copy-folder";
import { COPY_MS, LOOK_MS, ManualTimers, MemFile, Say } from "./doc-rig";

export class Saying extends Say {
	missing: number[] = [];
	notKept: string[] = [];
	/** Names, and whether the deck was saved without them. */
	unread: [readonly string[], boolean][] = [];
	damaged: (readonly string[])[] = [];
	videosUnread(names: readonly string[], saved: boolean): void {
		this.unread.push([names, saved]);
	}
	videosDamaged(names: readonly string[]): void {
		this.damaged.push(names);
	}
	videosMissing(count: number): void {
		this.missing.push(count);
	}
	videoNotKept(why: string): void {
		this.notKept.push(why);
	}
}

export const DIR = "rec";
/** The folder with the times files have, for what depends on their age. */
export class TimedFolder extends CopyFolder {
	readonly times = new Map<string, number>();
	stat(path: string): Promise<{ ctime: number; mtime: number } | null> {
		const at = this.times.get(path);
		return Promise.resolve(at === undefined ? null : { ctime: at, mtime: 0 });
	}
}
export const videoFilesIn = (folder: CopyFolder): string[] => [...folder.files.keys()].filter((k) => k.startsWith(`${DIR}/video-`)).sort();

export class Plugin {
	readonly files = new Map<string, MemFile>();
	now = 1_700_000_000_000;
	media = new MediaStore();
	copies: FolderCopyStore;
	constructor(readonly folder: CopyFolder = new TimedFolder()) {
		this.copies = new FolderCopyStore(folder, DIR, () => this.now);
	}
	restart(): void {
		this.folder.restart();
		this.media = new MediaStore();
		this.copies = new FolderCopyStore(this.folder, DIR, () => this.now);
	}
	file(path: string, bytes: Uint8Array): MemFile {
		const file = new MemFile(asBuffer(bytes));
		this.files.set(path, file);
		return file;
	}

	/** Opens the deck at `path` in a tab, as EditorTab does, and puts back its working copy if there is one. */
	async open(path: string) {
		const file = this.files.get(path);
		if (!file) throw new Error(`no ${path}`);
		const editor = { deck: {} as Rec, currentDeck(): Rec { return structuredClone(this.deck); } };
		const ui = new Saying();
		const timers = new ManualTimers();
		const deps: DocDeps = { editor: () => editor as never, file, copies: this.copies, media: this.media, path: () => path, timers, ui, marker: () => undefined, now: () => this.now };
		const doc = new DeckDoc(deps);
		const bytes = await file.read();
		editor.deck = (await deckFromBytes(bytes, {}, this.media)) as Rec;
		doc.begin(bytes);
		const restored = await doc.offer();
		if (restored) {
			editor.deck = restored.deck as Rec;
			doc.restored(restored);
		}
		const look = async (wait = COPY_MS) => {
			doc.changed();
			timers.run(LOOK_MS);
			timers.run(wait);
			await doc.idle();
		};
		return {
			doc, editor, ui, timers, file, deps, restored: restored !== null, look,
			/** Changes the text and waits until the copy is written. */
			type: (s: string) => {
				const run = (elementsOf(editor.deck).find((e) => e.type === "text")?.paras as { runs: { text: string }[] }[])[0]?.runs[0];
				if (run) run.text = s;
				return look();
			},
			/** Takes an element off its page; what it returns puts it back, as undo does. */
			remove: (id: string): (() => void) => {
				const before = structuredClone(editor.deck);
				for (const p of editor.deck.pages as { elements: Rec[] }[]) p.elements = p.elements.filter((e) => e.id !== id);
				return () => void (editor.deck = before);
			},
			textNow: () => (elementsOf(editor.deck).find((e) => e.type === "text")?.paras as { runs: { text: string }[] }[])[0]?.runs[0]?.text,
		};
	}
}
