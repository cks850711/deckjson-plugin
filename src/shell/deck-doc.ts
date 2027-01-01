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
 *  - The deck has only the names of its videos (doc-videos.ts, V01). One that cannot be read keeps the copy, not the save.
 *
 * All the tab can reach (file, copies, dialogs, timers) comes in as `deps`, so this runs in a test without Obsidian. */
import { sameJson } from "../core/model/same-json";
import { cloneJson } from "../core/model/util";
import { changedPage } from "./changed-page";
import { copyBehind, keepAside, lastReadable, tellClosed } from "./copy-read";
import { COPY_MS, LOOK_MS, type DiskChange, type DocDeps, type Restore, type SaveResult } from "./doc-types";
import { hashBytes } from "./hash";
import { why, writeDeck } from "./deck-write";
import { DocVideos } from "./doc-videos";
import { TabCopy } from "./tab-copy";
import { OutsideChange } from "./outside-change";
import { Later, Turns } from "./turns";

export { COPY_MS, LOOK_MS } from "./doc-types";
export type { DiskChange, DocDeps, DocFile, DocUi, Restore, SaveResult, Timers } from "./doc-types";

export class DeckDoc {
	/** The deck as it was loaded or last saved, a copy of its own; null before that. */
	private baseline: unknown = null;
	private diskHash = "";
	private dirty = false;
	/** A copy found at open is waiting for the person's answer: it must neither be rewritten nor removed. */
	private holding = false;
	/** The slot holds a copy that is not this tab's (one that cannot be read, or another tab's): nothing writes over it or removes it. */
	private blocked = false;
	/** What holds it is the tab's own copy that cannot be read and could not be moved. */
	private stuck = false;
	/** Another tab has this deck and keeps its working copy; the person is told at the first change. */
	private elsewhere = false;
	private copyFailedShown = false;
	/** The tab's window is closing, and why writing the copy failed last: what shutdown() has to tell (K60). */
	private closing = false;
	private lostWhy = "";
	private readonly lookLater: Later;
	private readonly copyLater: Later;
	private readonly turns = new Turns();
	private readonly videos: DocVideos;
	private readonly copy: TabCopy;
	private readonly outside: OutsideChange;
	/** Bumped when the tab loads another file or goes away: answers that arrive for an older one are dropped. */
	private turn = 0;

	constructor(private readonly d: DocDeps) {
		this.lookLater = new Later(d.timers, LOOK_MS);
		this.copyLater = new Later(d.timers, COPY_MS);
		this.videos = new DocVideos(d);
		this.copy = new TabCopy(d, this, this.videos);
		const ready = () => this.baseline !== null && !this.holding;
		const setHash = (hash: string) => (this.diskHash = hash);
		const settleOwed = async () => void (this.videos.owes() && (await this.settle()));
		this.outside = new OutsideChange(d, this.turns, { turn: () => this.turn, ready, diskHash: () => this.diskHash, setHash, hasChanges: () => this.hasChanges(), settle: () => this.settle(), settleOwed });
	}

	get isDirty(): boolean {
		return this.dirty;
	}

	/** The fingerprint of the file as the tab last read or wrote it. */
	get knownDiskHash(): string {
		return this.diskHash;
	}

	/** Where the deck is now; the copies ask when a file is renamed (F14). */
	readonly deckPath = (): string | null => this.d.path();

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
		this.stuck = false;
		this.copy.forget();
		this.diskHash = hashBytes(bytes);
		this.baseline = cloneJson(this.read() ?? null);
		this.videos.begin(bytes, this.baseline);
		if (elsewhere) this.tellVideos(); // otherwise offer() looks for them in the copy first
		this.setDirty(false);
	}

	/** Looks for a working copy of this deck and asks whether to put it back, unless it is only there for videos. Null
	 *  when there is none or the person said no (then it is removed); otherwise the deck to be mounted and handed to
	 *  `restored()`. While the question is open the copy is left alone. `leaving`: the editor is to be replaced, so nobody
	 *  may type into it any more. ⚠ Without that answer the deck in the editor stays the one that was loaded: what is
	 *  found of its videos goes into the store, never into the deck. */
	async offer(leaving?: () => void): Promise<Restore | null> {
		const path = this.d.path();
		const mine = this.turn;
		const loaded = this.baseline;
		if (path === null) return this.release(mine);
		this.holding = true;
		let left = false;
		try {
			const found = await lastReadable(this.d, this, () => mine === this.turn, (e) => this.setCopyAside(mine, e));
			if (!found || mine !== this.turn) return this.release(mine);
			const { copy, deck } = found;
			this.copy.known = true;
			if (!copy.saved && (await this.d.ui.askRestore({ savedAt: copy.savedAt, stale: copy.baseHash !== this.diskHash }))) {
				if (mine !== this.turn) return null;
				left = true;
				leaving?.();
				await this.videos.fetch(copy, deck, loaded);
				return mine === this.turn ? { deck, baseHash: copy.baseHash } : null;
			}
			if (mine !== this.turn) return null;
			await this.videos.adopt(copy, deck, this.baseline);
			if (mine !== this.turn) return null;
			if (copy.saved) this.copy.from = loaded;
			/* From here on the copy can be written again: what it says about videos is known. Finding them can take long. */
			this.holding = false;
			this.look();
			await this.videos.gather();
			await this.turns.queue(async () => void (mine === this.turn && (await this.settleCopy(path)))); // it may have been edited meanwhile
		} catch (e) {
			console.error("[deckjson] cannot look at the working copy", e);
			if (left) await this.setCopyAside(mine, e); // the file is shown again, and must not ask about this one for ever
		}
		return this.release(mine);
	}

	private release(mine: number): null {
		if (mine !== this.turn) return null;
		this.holding = false;
		this.tellVideos();
		this.look();
		return null;
	}

	/** Nobody knows more about the videos of the file now. */
	private tellVideos(): void {
		this.videos.release();
		this.videos.check(this.baseline);
	}

	/** The copy cannot be read: moves it out of the way and says where it is. "none": there is nothing to move. "stays":
	 *  it is still in its slot, or the tab has gone on to something else (then the next open looks again). */
	private async setCopyAside(mine: number, cause: unknown): Promise<"moved" | "none" | "stays"> {
		console.error("[deckjson] cannot read the working copy", cause);
		const path = this.d.path();
		if (mine !== this.turn || path === null) return "stays";
		const kept = await keepAside(this.d.copies, path, this);
		if (!kept) return "none";
		if (mine === this.turn) this.blocked = this.stuck = !kept.moved;
		this.d.ui.copyUnreadable(kept);
		return kept.moved ? "moved" : "stays";
	}

	/** The copy was read but its deck cannot be shown. True when it is out of the way and the file may be shown again. */
	async restoreFailed(cause: unknown): Promise<boolean> {
		const mine = this.turn;
		return (await this.setCopyAside(mine, cause)) !== "stays" && mine === this.turn;
	}

	/** The copy's deck is in the editor now. Its edits were made on the file whose fingerprint is `baseHash`; when that is
	 *  not the file on disk, saving asks before writing over it. */
	restored(r: Restore): void {
		this.diskHash = r.baseHash;
		this.holding = false;
		this.videos.release();
		this.videos.check(r.deck);
		this.look();
	}

	/** The page where the editor's deck first differs from the file (F13). */
	changedPage(): number {
		return changedPage(this.baseline, this.read());
	}

	/** The editor says something may have changed. */
	changed(): void {
		if (this.baseline !== null) this.lookLater.run(() => this.look());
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
		const now = this.read();
		if (!now || this.baseline === null) return this.dirty;
		const edited = !sameJson(now, this.baseline);
		this.setDirty(edited || this.videos.due(now));
		if (this.holding) return this.dirty;
		if (edited) this.scheduleCopy();
		else {
			this.copyLater.cancel();
			if (this.copy.unsettled(this.baseline)) void this.turns.queue(() => this.settle());
		}
		return this.dirty;
	}

	private scheduleCopy(): void {
		this.copyLater.run(() => void this.turns.queue(() => this.keepCopy()));
	}

	private stopTimers(): void {
		this.copyLater.cancel();
		this.lookLater.cancel();
	}

	/** Writes the working copy, or removes it when the editor is back to the saved state. */
	private async keepCopy(): Promise<void> {
		const first = this.d.path();
		const ed = this.d.editor();
		if (first === null || !ed || this.holding || this.baseline === null) return;
		if (this.blocked) {
			if (this.elsewhere && !this.closing) this.d.ui.copyElsewhere?.();
			return void (this.elsewhere &&= this.closing);
		}
		try {
			const deck = ed.currentDeck();
			if (sameJson(deck, this.baseline)) return await this.settle();
			await this.copy.write(first, deck, this.diskHash, this.videos.keep(deck));
			this.copyFailedShown = false;
		} catch (e) {
			console.error("[deckjson] cannot write the working copy", e);
			this.lostWhy = why(e);
			/* For a closing window "until you save" would be wrong: windowClosed() gives the reason instead. */
			if (!this.copyFailedShown && !this.closing) this.d.ui.copyFailed(this.lostWhy);
			this.copyFailedShown = true;
		}
	}

	/** The deck is in the file, or its edits are given up: the working copy goes, or stays for its videos (tab-copy.ts). */
	private async settle(given = this.d.path()): Promise<void> {
		const mine = this.turn;
		if (given === null || this.holding) return;
		const slot = !this.blocked ? "own" : this.stuck ? "stuck" : "other";
		try {
			await this.copy.settle(given, () => (mine === this.turn ? { deck: this.baseline, baseHash: this.diskHash, slot } : null));
			if (this.videos.owes()) this.setDirty(this.hasChanges()); // a video may have turned up
		} catch (e) {
			console.error("[deckjson] cannot bring the working copy up to date with the file", e);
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
		await this.videos.gather();
		if (sameJson(deck, this.baseline) && !this.videos.due(deck)) {
			this.look();
			return "unchanged";
		}
		this.copyLater.cancel();
		this.videos.check(deck);
		const left = this.videos.left(deck);
		/* Before the file has names without videos, a copy says which ones they are. */
		if (Array.from(left.values()).some(Boolean) && !this.blocked && !sameJson(deck, this.copy.current)) await this.keepCopy();
		const written = await writeDeck({ ...this.d, turns: this.turns, knownHash: this.diskHash }, deck);
		if (typeof written === "string") {
			this.scheduleCopy();
			return written;
		}
		this.diskHash = written.hash;
		this.baseline = cloneJson(deck);
		this.videos.wrote(left);
		this.setDirty(false);
		if (this.videos.owes() && !this.holding) {
			await this.settle();
			this.videos.tell(deck, left, this.copy.keptFor(this.baseline));
		}
		this.look();
		return "saved";
	}

	/** Whether the editor holds something the file does not, looked at now (the marker follows with a delay). */
	hasChanges(): boolean {
		const now = this.read();
		if (now === null || this.baseline === null) return false;
		/* A deck that cannot be read counts as changed: a question too many is better than edits dropped unasked. */
		return now === undefined || !sameJson(now, this.baseline) || this.videos.due(now);
	}

	/** The vault says the file was modified: what the tab should do (outside-change.ts). */
	externalChange(): Promise<DiskChange> {
		return this.outside.look();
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
			this.videos.waive();
			this.setDirty(false);
			await this.settle();
		});
	}

	/** The tab's window is closing. Answers from now on are dropped: a restore stays offered, an outside change unseen. */
	abandon = (): void => {
		this.turn++;
		this.closing = true;
	};

	/** Writes the working copy if the editor is not at the saved state, removes it if it is. */
	private async settleCopy(path = this.d.path()): Promise<void> {
		if (this.baseline === null || this.holding) return;
		const now = this.read();
		if (!now) return;
		if (!sameJson(now, this.baseline)) await this.keepCopy();
		else if (this.copy.unsettled(this.baseline)) await this.settle(path);
	}

	/** The app is quitting: brings the working copy up to date now, without waiting for a question, and the tab goes on.
	 *  Null when there is nothing to write or to wait for, so that quitting is not held up. */
	flush(): Promise<void> | null {
		const state = { now: this.baseline === null || this.holding ? null : this.read(), baseline: this.baseline, copied: this.copy.current, onDisk: this.copy.unsettled(this.baseline), blocked: this.blocked };
		if (!this.turns.busy && !copyBehind(state)) return null;
		this.copyLater.cancel();
		return this.turns.unheld(() => this.settleCopy());
	}

	/** The tab goes away (or shows another file): the working copy is brought up to date, once, and the timers stop. */
	async shutdown(): Promise<void> {
		this.stopTimers();
		await this.turns.queue(async () => {
			await this.settleCopy();
			if (this.closing) tellClosed(this.d, { now: this.read(), baseline: this.baseline, copied: this.copy.from, onDisk: this.copy.known, why: this.lostWhy });
			this.closing = false;
			void this.d.copies.release?.(this);
		});
		this.turn++;
		this.baseline = null;
		this.dirty = false;
	}
}
