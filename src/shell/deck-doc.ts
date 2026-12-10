/* The state a deck tab keeps about its file (W05): what the file held when it was read or last written, whether
 * the editor holds something different, the working copy of the difference, and saving.
 *
 *  - "Different" is a comparison, not a flag: the deck the editor reports (EditorInstance.currentDeck(), with text
 *    that is still being typed) is turned into JSON and compared with the JSON it had right after it was loaded or
 *    last saved. Opening, paging, selecting and zooming change nothing in it, so they write nothing (F02); undoing
 *    everything back to the saved state is "not different" again. The editor's onChange only says "look again";
 *    saving and closing always look for themselves, so a missed notice cannot lose a change.
 *  - Saving never writes when nothing is different. When something is, it writes the new .deck file, reads the
 *    file back and compares it byte for byte; if the write or the check fails the file is put back as it was and
 *    the person is told, and the edits stay in the tab and in the working copy.
 *  - Saving never replaces a file that is not the one the edits were made on without the person saying so: before
 *    the write the file is read again, and if it is not what was last read or written, a question is asked.
 *  - The working copy is written a couple of seconds after the last change, when the tab closes and when the plugin
 *    unloads, and removed when the editor is back to the saved state. It is offered once, when the deck is opened.
 *
 * Everything the tab can reach (the file, the copies, the dialogs, the timers) comes in as `deps`, so this runs
 * in a test without Obsidian. For the later "file changed outside" and "close with unsaved edits" dialogs: the
 * file's last known fingerprint is `knownDiskHash`, `isDirty` says whether there is anything to lose, and
 * `shutdown()` is the one place that keeps or drops the copy when a tab goes away. */
import { deckFromBytes, deckToBytes } from "../core/io/container";
import type { EditorInstance } from "../editor/index";
import { hashBytes } from "./hash";
import { toBuffer, why, writeDeck } from "./deck-write";
import type { CopyStore } from "./working-copy";

export interface DocFile {
	read(): Promise<ArrayBuffer>;
	write(bytes: ArrayBuffer): Promise<void>;
}

export interface Timers {
	set(fn: () => void, ms: number): unknown;
	clear(handle: unknown): void;
}

/** What the person is told or asked; the words are the shell's (doc-ui.ts). */
export interface DocUi {
	/** `fileUnsafe`: the file may be left half written, because putting the old one back failed too. */
	saveFailed(reason: string, fileUnsafe?: boolean): void;
	copyFailed(reason: string): void;
	copyUnreadable(): void;
	/** True to put the working copy's edits back into the tab, false to throw them away. */
	askRestore(info: { savedAt: number; stale: boolean }): Promise<boolean>;
	/** True to write over a file that is not the one the edits were made on. */
	askOverwrite(): Promise<boolean>;
	/** The file changed outside while the tab holds unsaved edits: keep the tab's version, or load the file's. */
	askExternal(): Promise<"keep" | "load">;
	/** The tab is to be closed with unsaved edits. Closing the question is "cancel". */
	askLeave(): Promise<"save" | "discard" | "cancel">;
}

export interface DocDeps {
	editor(): EditorInstance | null;
	file: DocFile;
	copies: CopyStore;
	/** The vault path of the deck, or null when the tab has none. */
	path(): string | null;
	timers: Timers;
	ui: DocUi;
	/** The tab shows (true) or stops showing (false) that it holds edits the file does not. */
	marker(dirty: boolean): void;
	now?(): number;
}

export type SaveResult = "saved" | "unchanged" | "cancelled" | "failed";

/** What the tab does about a change of its file outside: nothing, show the file's content again, or go on with its own. */
export type DiskChange = "ignore" | "reload" | "keep";

/** A working copy the person chose to put back. */
export interface Restore {
	readonly deck: unknown;
	readonly baseHash: string;
}

/** Quiet time after a change before the tab looks at it, and before the working copy is written. */
export const LOOK_MS = 300;
export const COPY_MS = 2000;


export class DeckDoc {
	private baseline: string | null = null;
	private diskHash = "";
	private dirty = false;
	/** The question about a change outside is open: further notices of the same change wait for its answer. */
	private asking = false;
	/** A copy found at open is waiting for the person's answer: it must neither be rewritten nor removed. */
	private holding = false;
	/** A copy of this deck may be on disk. */
	private copyKnown = false;
	private copyFailedShown = false;
	private lookTimer: unknown = null;
	private copyTimer: unknown = null;
	/** Saves and copy writes one after the other, so a copy write cannot land after a save that removed it. */
	private chain: Promise<unknown> = Promise.resolve();
	/** Bumped when the tab loads another file or goes away: answers that arrive for an older one are dropped. */
	private turn = 0;

	constructor(private readonly d: DocDeps) {}

	get isDirty(): boolean {
		return this.dirty;
	}

	/** The fingerprint of the file as the tab last read or wrote it. */
	get knownDiskHash(): string {
		return this.diskHash;
	}

	/** Resolves when the saves and working-copy writes started so far are over. */
	idle(): Promise<void> {
		return this.chain.then(() => undefined);
	}

	/** The editor was just filled from the file whose bytes these are: from here on "different" means different from this. */
	begin(bytes: ArrayBuffer): void {
		this.turn++;
		this.stopTimers();
		this.holding = false;
		this.copyKnown = false;
		this.diskHash = hashBytes(bytes);
		this.baseline = this.serialize();
		this.setDirty(false);
	}

	/** Looks for a working copy of this deck and asks whether to put it back. Null when there is none or the person
	 *  said no (then the copy is removed); otherwise the copy's deck, to be mounted and handed to `restored()`. While
	 *  it waits, the copy is left alone. */
	async offer(): Promise<Restore | null> {
		const path = this.d.path();
		const mine = this.turn;
		if (path === null) return null;
		this.holding = true;
		try {
			const copy = await this.d.copies.read(path).catch(() => null);
			if (!copy || mine !== this.turn) return this.release(mine);
			this.copyKnown = true;
			let deck: unknown;
			try {
				deck = await deckFromBytes(copy.bytes);
			} catch {
				this.d.ui.copyUnreadable();
				return this.release(mine);
			}
			const restore = await this.d.ui.askRestore({ savedAt: copy.savedAt, stale: copy.baseHash !== this.diskHash });
			if (mine !== this.turn) return null;
			if (restore) return { deck, baseHash: copy.baseHash };
			await this.d.copies.clear(path);
			this.copyKnown = false;
			return this.release(mine);
		} catch (e) {
			console.error("[deckjson] cannot look at the working copy", e);
			return this.release(mine);
		}
	}

	private release(mine: number): null {
		if (mine === this.turn) this.holding = false;
		return null;
	}

	/** The copy's deck is in the editor now. Its edits were made on the file whose fingerprint is `baseHash`; when that is
	 *  not the file on disk, saving asks before writing over it. */
	restored(r: Restore): void {
		this.diskHash = r.baseHash;
		this.holding = false;
		this.look();
	}

	/** The editor says something may have changed. */
	changed(): void {
		if (this.baseline === null) return;
		if (this.lookTimer !== null) this.d.timers.clear(this.lookTimer);
		this.lookTimer = this.d.timers.set(() => this.look(), LOOK_MS);
	}

	private serialize(): string | null {
		try {
			const ed = this.d.editor();
			return ed ? JSON.stringify(ed.currentDeck()) : null;
		} catch (e) {
			console.error("[deckjson] cannot read the deck from the editor", e);
			return null;
		}
	}

	private setDirty(dirty: boolean): void {
		if (dirty === this.dirty) return;
		this.dirty = dirty;
		this.d.marker(dirty);
	}

	/** Compares the editor with the saved state, updates the marker and the working copy's timer. */
	private look(): boolean {
		this.lookTimer = null;
		const now = this.serialize();
		if (now === null || this.baseline === null) return this.dirty;
		this.setDirty(now !== this.baseline);
		if (this.holding) return this.dirty;
		if (this.dirty) this.scheduleCopy();
		else {
			this.cancelCopy();
			if (this.copyKnown) void this.queue(() => this.dropCopy());
		}
		return this.dirty;
	}

	private scheduleCopy(): void {
		if (this.copyTimer !== null) this.d.timers.clear(this.copyTimer);
		this.copyTimer = this.d.timers.set(() => {
			this.copyTimer = null;
			void this.queue(() => this.keepCopy());
		}, COPY_MS);
	}

	private cancelCopy(): void {
		if (this.copyTimer !== null) this.d.timers.clear(this.copyTimer);
		this.copyTimer = null;
	}

	private stopTimers(): void {
		this.cancelCopy();
		if (this.lookTimer !== null) this.d.timers.clear(this.lookTimer);
		this.lookTimer = null;
	}

	private queue<T>(run: () => Promise<T>): Promise<T> {
		const next = this.chain.then(run, run);
		this.chain = next.then(() => undefined, () => undefined);
		return next;
	}

	/** Writes the working copy, or removes it when the editor is back to the saved state. */
	private async keepCopy(): Promise<void> {
		const path = this.d.path();
		const ed = this.d.editor();
		if (path === null || !ed || this.holding || this.baseline === null) return;
		const deck = ed.currentDeck();
		if (JSON.stringify(deck) === this.baseline) return this.dropCopy();
		try {
			const bytes = toBuffer(await deckToBytes(deck));
			await this.d.copies.write({ path, savedAt: this.d.now?.() ?? Date.now(), baseHash: this.diskHash, bytes });
			this.copyKnown = true;
			this.copyFailedShown = false;
		} catch (e) {
			console.error("[deckjson] cannot write the working copy", e);
			if (!this.copyFailedShown) this.d.ui.copyFailed(why(e));
			this.copyFailedShown = true;
		}
	}

	private async dropCopy(): Promise<void> {
		const path = this.d.path();
		if (path === null || this.holding) return;
		try {
			await this.d.copies.clear(path);
			this.copyKnown = false;
		} catch (e) {
			console.error("[deckjson] cannot remove the working copy", e);
		}
	}

	/** Writes the tab's deck into the file, if it is different from it. */
	save(): Promise<SaveResult> {
		return this.queue(() => this.doSave());
	}

	private async doSave(): Promise<SaveResult> {
		const ed = this.d.editor();
		if (!ed || this.baseline === null) return "unchanged";
		const deck = ed.currentDeck();
		const text = JSON.stringify(deck);
		if (text === this.baseline) {
			this.look();
			return "unchanged";
		}
		this.cancelCopy();
		const written = await writeDeck({ file: this.d.file, ui: this.d.ui, knownHash: this.diskHash }, deck);
		if (typeof written === "string") {
			this.scheduleCopy();
			return written;
		}
		this.diskHash = written.hash;
		this.baseline = text;
		this.setDirty(false);
		this.look();
		return "saved";
	}

	/** Whether the editor holds something the file does not, looked at now (the marker follows with a delay). */
	hasChanges(): boolean {
		const now = this.serialize();
		return now !== null && this.baseline !== null && now !== this.baseline;
	}

	/** The vault says the file was modified. What the tab should do: nothing when the file is what the tab last read or
	 *  wrote (its own save also makes the vault say so); show the file again when there is nothing unsaved; otherwise
	 *  ask whether to load the file or keep the tab's version. Keeping counts as having seen that version of the file:
	 *  saving then replaces it without a second question, and the same change is not asked about twice. */
	async externalChange(): Promise<DiskChange> {
		const mine = this.turn;
		if (this.asking) return "ignore";
		const seen = await this.queue(async () => {
			if (this.baseline === null || this.holding || mine !== this.turn) return null;
			let hash: string;
			try {
				hash = hashBytes(await this.d.file.read());
			} catch {
				return null;
			}
			if (hash === this.diskHash) return null;
			return { hash, clean: !this.hasChanges() };
		});
		if (!seen || mine !== this.turn) return "ignore";
		if (seen.clean) return "reload";
		/* Asked outside the queue: a question nobody answers must not hold up saving or closing the tab. */
		this.asking = true;
		let keep: boolean;
		try {
			keep = (await this.d.ui.askExternal()) === "keep";
		} finally {
			this.asking = false;
		}
		if (mine !== this.turn) return "ignore";
		return this.queue(async () => {
			if (mine !== this.turn) return "ignore";
			if (keep) {
				this.diskHash = seen.hash;
				return "keep";
			}
			await this.removeCopy();
			return "reload";
		});
	}

	/** The tab is to be closed or to show another file. True when that may go ahead: nothing is unsaved, or the person
	 *  saved (and it worked), or said not to save. Closing the question, a refused or failed save: false, nothing lost. */
	async confirmLeave(): Promise<boolean> {
		if (!this.hasChanges()) return true;
		const answer = await this.d.ui.askLeave();
		if (answer === "cancel") return false;
		if (answer === "discard") {
			await this.discard();
			return true;
		}
		await this.save();
		return !this.hasChanges();
	}

	/** The edits are given up (the person said so): what the editor shows now counts as saved and the working copy goes. */
	async discard(): Promise<void> {
		this.stopTimers();
		await this.queue(async () => {
			const now = this.serialize();
			if (now !== null) this.baseline = now;
			this.setDirty(false);
			await this.removeCopy();
		});
	}

	private async removeCopy(): Promise<void> {
		const path = this.d.path();
		if (path === null) return;
		try {
			await this.d.copies.clear(path);
			this.copyKnown = false;
		} catch (e) {
			console.error("[deckjson] cannot remove the working copy", e);
		}
	}

	/** The tab goes away (or shows another file): the working copy is brought up to date, once, and the timers stop. */
	async shutdown(): Promise<void> {
		this.stopTimers();
		await this.queue(async () => {
			if (this.baseline === null || this.holding) return;
			const now = this.serialize();
			if (now === null) return;
			if (now !== this.baseline) await this.keepCopy();
			else if (this.copyKnown) await this.dropCopy();
		});
		this.turn++;
		this.baseline = null;
		this.dirty = false;
	}
}
