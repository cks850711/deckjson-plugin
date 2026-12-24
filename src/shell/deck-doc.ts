/* The state a deck tab keeps about its file (W05): what the file held when it was read or last written, whether
 * the editor holds something different, the working copy of the difference, and saving.
 *
 *  - "Different" is a comparison, not a flag: the deck the editor reports (EditorInstance.currentDeck(), with text
 *    that is still being typed) is compared, as JSON would see it (same-json.ts), with the deck it was right after
 *    it was loaded or last saved. Opening, paging, selecting and zooming change nothing in it, so they write nothing
 *    (F02); undoing everything back to the saved state is "not different" again. The editor's onChange only says
 *    "look again"; saving and closing always look for themselves, so a missed notice cannot lose a change.
 *  - Saving never writes when nothing is different. When something is, it writes the new .deck file, reads the
 *    file back and compares it byte for byte; if the write or the check fails the file is put back as it was and
 *    the person is told, and the edits stay in the tab and in the working copy.
 *  - Saving never replaces a file that is not the one the edits were made on without the person saying so: before
 *    the write the file is read again, and if it is not what was last read or written, a question is asked.
 *  - The working copy is written a couple of seconds after the last change, when the tab closes, the plugin unloads or
 *    the app quits, and removed when the editor is back to the saved state. It is offered once, when the deck is opened.
 *  - A copy that cannot be read is kept (copy-read.ts): moved out of the way, so that later changes get a copy of
 *    their own, or, when that fails, left where it is with nothing written over it.
 *
 * Everything the tab can reach (the file, the copies, the dialogs, the timers) comes in as `deps`, so this runs
 * in a test without Obsidian. For the later "file changed outside" and "close with unsaved edits" dialogs: the
 * file's last known fingerprint is `knownDiskHash`, `isDirty` says whether there is anything to lose, and
 * `shutdown()` is the one place that keeps or drops the copy when a tab goes away. */
import { deckToBytes } from "../core/io/container";
import { sameJson } from "../core/model/same-json";
import { cloneJson } from "../core/model/util";
import { copyBehind, keepAside, readCopyDeck } from "./copy-read";
import { COPY_MS, LOOK_MS, type DiskChange, type DocDeps, type Restore, type SaveResult } from "./doc-types";
import { hashBytes } from "./hash";
import { toBuffer, why, writeDeck } from "./deck-write";
import { Turns } from "./turns";

export { COPY_MS, LOOK_MS } from "./doc-types";
export type { DiskChange, DocDeps, DocFile, DocUi, Restore, SaveResult, Timers } from "./doc-types";

export class DeckDoc {
	/** The deck as it was loaded or last saved, a copy of its own; null before that. */
	private baseline: unknown = null;
	private diskHash = "";
	private dirty = false;
	/** The question about a change outside is open: further notices of the same change wait for its answer. */
	private asking = false;
	/** A copy found at open is waiting for the person's answer: it must neither be rewritten nor removed. */
	private holding = false;
	/** The slot holds a copy that is not this tab's (one that cannot be read, or another tab's): nothing writes over it or removes it. */
	private blocked = false;
	/** Another tab has this deck and keeps its working copy; the person is told at the first change. */
	private elsewhere = false;
	/** A copy of this deck may be on disk. */
	private copyKnown = false;
	/** The deck the copy on disk was last written from; null when that is not known. */
	private copied: unknown = null;
	private copyFailedShown = false;
	private lookTimer: unknown = null;
	private copyTimer: unknown = null;
	private readonly turns = new Turns();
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
		return this.turns.idle();
	}

	/** The editor was just filled from the file whose bytes these are: from here on "different" means different from
	 *  this. `elsewhere`: another tab has this deck, so this one neither writes nor removes the working copy. */
	begin(bytes: ArrayBuffer, elsewhere = false): void {
		this.turn++;
		this.stopTimers();
		this.holding = false;
		this.blocked = this.elsewhere = elsewhere;
		this.copyKnown = false;
		this.copied = null;
		this.diskHash = hashBytes(bytes);
		this.baseline = cloneJson(this.read() ?? null);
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
			let copy;
			let deck: unknown;
			try {
				copy = await this.d.copies.read(path);
				if (!copy || mine !== this.turn) return this.release(mine);
				deck = await readCopyDeck(copy.bytes, this.d.limits);
			} catch (e) {
				await this.setCopyAside(path, mine, e);
				return this.release(mine);
			}
			this.copyKnown = true;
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

	/** The copy cannot be read: moves it out of the way and says where it is. False when it is still in its slot, or
	 *  the tab has gone on to something else (then the next open looks again). */
	private async setCopyAside(path: string, mine: number, cause: unknown): Promise<boolean> {
		console.error("[deckjson] cannot read the working copy", cause);
		if (mine !== this.turn) return false;
		const kept = await keepAside(this.d.copies, path);
		if (!kept) return true;
		if (mine === this.turn) this.blocked = !kept.moved;
		this.d.ui.copyUnreadable(kept);
		return kept.moved;
	}

	/** The copy was read but its deck cannot be shown. True when it is out of the way and the file may be shown again. */
	async restoreFailed(cause: unknown): Promise<boolean> {
		const path = this.d.path();
		const mine = this.turn;
		return path !== null && (await this.setCopyAside(path, mine, cause)) && mine === this.turn;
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

	/** The deck as the editor holds it now; null when there is no editor, undefined when it cannot be read. */
	private read(): unknown {
		try {
			const ed = this.d.editor();
			return ed ? ed.currentDeck() : null;
		} catch (e) {
			console.error("[deckjson] cannot read the deck from the editor", e);
			return undefined;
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
		const now = this.read();
		if (!now || this.baseline === null) return this.dirty;
		this.setDirty(!sameJson(now, this.baseline));
		if (this.holding) return this.dirty;
		if (this.dirty) this.scheduleCopy();
		else {
			this.cancelCopy();
			if (this.copyKnown) void this.turns.queue(() => this.dropCopy());
		}
		return this.dirty;
	}

	private scheduleCopy(): void {
		if (this.copyTimer !== null) this.d.timers.clear(this.copyTimer);
		this.copyTimer = this.d.timers.set(() => {
			this.copyTimer = null;
			void this.turns.queue(() => this.keepCopy());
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

	/** Writes the working copy, or removes it when the editor is back to the saved state. */
	private async keepCopy(): Promise<void> {
		const path = this.d.path();
		const ed = this.d.editor();
		if (path === null || !ed || this.holding || this.baseline === null) return;
		if (this.blocked) return this.tellElsewhere();
		try {
			const deck = ed.currentDeck();
			if (sameJson(deck, this.baseline)) return await this.dropCopy();
			const bytes = toBuffer(await deckToBytes(deck));
			await this.d.copies.write({ path, savedAt: this.d.now?.() ?? Date.now(), baseHash: this.diskHash, bytes });
			this.copyKnown = true;
			this.copied = deck;
			this.copyFailedShown = false;
		} catch (e) {
			console.error("[deckjson] cannot write the working copy", e);
			if (!this.copyFailedShown) this.d.ui.copyFailed(why(e));
			this.copyFailedShown = true;
		}
	}

	/** Once, when a tab that leaves the copy to another one holds its first change. */
	private tellElsewhere(): void {
		if (!this.elsewhere) return;
		this.elsewhere = false;
		this.d.ui.copyElsewhere?.();
	}

	private async dropCopy(): Promise<void> {
		const path = this.d.path();
		if (path === null || this.holding) return;
		try {
			await this.d.copies.clear(path);
			this.copyKnown = false;
			this.copied = null;
		} catch (e) {
			console.error("[deckjson] cannot remove the working copy", e);
		}
	}

	/** Writes the tab's deck into the file, if it is different from it. */
	save(): Promise<SaveResult> {
		return this.turns.queue(() => this.doSave());
	}

	private async doSave(): Promise<SaveResult> {
		const ed = this.d.editor();
		if (!ed || this.baseline === null) return "unchanged";
		let deck;
		try {
			deck = ed.currentDeck();
		} catch (e) {
			console.error("[deckjson] cannot read the deck from the editor", e);
			this.d.ui.saveFailed(why(e));
			return "failed";
		}
		if (sameJson(deck, this.baseline)) {
			this.look();
			return "unchanged";
		}
		this.cancelCopy();
		const written = await writeDeck({ file: this.d.file, ui: this.d.ui, turns: this.turns, knownHash: this.diskHash, limits: this.d.limits }, deck);
		if (typeof written === "string") {
			this.scheduleCopy();
			return written;
		}
		this.diskHash = written.hash;
		this.baseline = cloneJson(deck);
		this.setDirty(false);
		this.look();
		return "saved";
	}

	/** Whether the editor holds something the file does not, looked at now (the marker follows with a delay). */
	hasChanges(): boolean {
		const now = this.read();
		if (now === null || this.baseline === null) return false;
		/* A deck that cannot be read counts as changed: a question too many is better than edits dropped unasked. */
		return now === undefined || !sameJson(now, this.baseline);
	}

	/** The vault says the file was modified. What the tab should do: nothing when the file is what the tab last read or
	 *  wrote (its own save also makes the vault say so); show the file again when there is nothing unsaved; otherwise
	 *  ask whether to load the file or keep the tab's version. Keeping counts as having seen that version of the file:
	 *  saving then replaces it without a second question, and the same change is not asked about twice. */
	async externalChange(): Promise<DiskChange> {
		const mine = this.turn;
		if (this.asking) return "ignore";
		const seen = await this.turns.queue(async () => {
			if (this.baseline === null || this.holding || mine !== this.turn) return null;
			let hash: string;
			try {
				hash = hashBytes(await this.d.file.read());
			} catch {
				return null;
			}
			if (hash === this.diskHash) return null;
			const unfinished = this.d.enterTyped?.() ?? false; // text in a field that was not left is unsaved too
			return { hash, clean: !unfinished && !this.hasChanges() };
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
		return this.turns.queue(async () => {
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
		await this.turns.queue(async () => {
			const now = this.read();
			if (now) this.baseline = cloneJson(now);
			this.setDirty(false);
			await this.removeCopy();
		});
	}

	private async removeCopy(): Promise<void> {
		const path = this.d.path();
		if (path === null || this.blocked) return;
		try {
			await this.d.copies.clear(path);
			this.copyKnown = false;
			this.copied = null;
		} catch (e) {
			console.error("[deckjson] cannot remove the working copy", e);
		}
	}

	/** Answers from now on are dropped (a closed window's too): a restore stays offered, an outside change unseen. */
	abandon = (): void => void this.turn++;

	/** Writes the working copy if the editor is not at the saved state, removes it if it is. */
	private async settleCopy(): Promise<void> {
		if (this.baseline === null || this.holding) return;
		const now = this.read();
		if (!now) return;
		if (!sameJson(now, this.baseline)) await this.keepCopy();
		else if (this.copyKnown) await this.dropCopy();
	}

	/** The app is quitting: brings the working copy up to date now, without waiting for a question, and the tab goes on.
	 *  Null when there is nothing to write or to wait for, so that quitting is not held up. */
	flush(): Promise<void> | null {
		const state = { now: this.baseline === null || this.holding ? null : this.read(), baseline: this.baseline, copied: this.copied, onDisk: this.copyKnown, blocked: this.blocked };
		if (!this.turns.busy && !copyBehind(state)) return null;
		this.cancelCopy();
		return this.turns.unheld(() => this.settleCopy());
	}

	/** The tab goes away (or shows another file): the working copy is brought up to date, once, and the timers stop. */
	async shutdown(): Promise<void> {
		this.stopTimers();
		await this.turns.queue(() => this.settleCopy());
		this.turn++;
		this.baseline = null;
		this.dirty = false;
	}
}
