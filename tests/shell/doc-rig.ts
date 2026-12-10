/* Stand-ins for what a DeckDoc reaches (W05): an editor that reports a deck, a file in memory that counts reads and
 * writes, working copies in memory, dialogs that answer as told, and timers that run when the test says. */
import { deckToBytes } from "../../src/core/io/container";
import { COPY_MS, DeckDoc, LOOK_MS, type DocDeps, type DocUi, type Timers } from "../../src/shell/deck-doc";
import type { CopyStore, WorkingCopy } from "../../src/shell/working-copy";

export type Rec = Record<string, unknown>;
export const deckWith = (...texts: string[]): Rec => ({
	format: "deckjson",
	version: 1,
	pages: [{ id: "p1", elements: texts.map((text, n) => ({ id: `t${String(n)}`, type: "text", x: 40, y: 40 + n * 80, w: 160, h: 60, text })) }],
});
export const bytesOf = async (deck: object): Promise<ArrayBuffer> => {
	const u = await deckToBytes(deck);
	return u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;
};

export class ManualTimers implements Timers {
	private next = 1;
	readonly pending = new Map<number, { fn: () => void; ms: number }>();
	set(fn: () => void, ms: number): unknown {
		const id = this.next++;
		this.pending.set(id, { fn, ms });
		return id;
	}
	clear(handle: unknown): void {
		this.pending.delete(handle as number);
	}
	/** Runs every timer that waits `ms` or less, as time passing would. */
	run(ms: number): void {
		for (const [id, t] of [...this.pending]) {
			if (t.ms > ms) continue;
			this.pending.delete(id);
			t.fn();
		}
	}
	get count(): number {
		return this.pending.size;
	}
}

export class MemFile {
	reads = 0;
	writes: ArrayBuffer[] = [];
	failWrite: Error | null = null;
	/** A write that reports success but leaves other bytes behind. */
	corruptWrite = false;
	failReadAfterWrite = false;
	constructor(public bytes: ArrayBuffer) {}
	read = (): Promise<ArrayBuffer> => {
		this.reads++;
		return Promise.resolve(this.bytes);
	};
	write = (bytes: ArrayBuffer): Promise<void> => {
		if (this.failWrite) return Promise.reject(this.failWrite);
		this.writes.push(bytes);
		this.bytes = this.corruptWrite ? new Uint8Array([1, 2, 3]).buffer : bytes;
		return Promise.resolve();
	};
}

export class MemCopies implements CopyStore {
	copy: WorkingCopy | null = null;
	writes = 0;
	clears = 0;
	failWrite: Error | null = null;
	read(): Promise<WorkingCopy | null> {
		return Promise.resolve(this.copy);
	}
	write(copy: WorkingCopy): Promise<void> {
		if (this.failWrite) return Promise.reject(this.failWrite);
		this.writes++;
		this.copy = copy;
		return Promise.resolve();
	}
	clear(): Promise<void> {
		this.clears++;
		this.copy = null;
		return Promise.resolve();
	}
}

export class Say implements DocUi {
	failures: string[] = [];
	copyFailures: string[] = [];
	unreadable = 0;
	restoreAsked: { savedAt: number; stale: boolean }[] = [];
	overwriteAsked = 0;
	restoreAnswer: boolean | Promise<boolean> = true;
	overwriteAnswer = false;
	unsafe: boolean[] = [];
	externalAsked = 0;
	externalAnswer: "keep" | "load" | Promise<"keep" | "load"> = "keep";
	leaveAsked = 0;
	leaveAnswer: "save" | "discard" | "cancel" | Promise<"save" | "discard" | "cancel"> = "cancel";
	saveFailed(reason: string, fileUnsafe = false): void {
		this.failures.push(reason);
		this.unsafe.push(fileUnsafe);
	}
	copyFailed(reason: string): void {
		this.copyFailures.push(reason);
	}
	copyUnreadable(): void {
		this.unreadable++;
	}
	askRestore(info: { savedAt: number; stale: boolean }): Promise<boolean> {
		this.restoreAsked.push(info);
		return Promise.resolve(this.restoreAnswer);
	}
	askOverwrite(): Promise<boolean> {
		this.overwriteAsked++;
		return Promise.resolve(this.overwriteAnswer);
	}
	askExternal(): Promise<"keep" | "load"> {
		this.externalAsked++;
		return Promise.resolve(this.externalAnswer);
	}
	askLeave(): Promise<"save" | "discard" | "cancel"> {
		this.leaveAsked++;
		return Promise.resolve(this.leaveAnswer);
	}
}

export async function rig(opened: Rec = deckWith("a")) {
	const editor = { deck: structuredClone<Rec>(opened), currentDeck(): Rec { return structuredClone(this.deck); } };
	const file = new MemFile(await bytesOf(opened));
	const copies = new MemCopies();
	const ui = new Say();
	const timers = new ManualTimers();
	const marks: boolean[] = [];
	const deps: DocDeps = { editor: () => editor as never, file, copies, path: () => "Notes/talk.deck", timers, ui, marker: (d) => marks.push(d), now: () => 1_700_000_000_000 };
	const doc = new DeckDoc(deps);
	doc.begin(file.bytes);
	return { doc, editor, file, copies, ui, timers, marks, deps };
}
export const edit = (r: { editor: { deck: Rec } }, ...texts: string[]): void => void (r.editor.deck = deckWith(...texts));
export { COPY_MS, LOOK_MS };
/** Lets other tasks run (the zip library works in macrotasks). */
export const settle = (ms = 30): Promise<void> => new Promise((r) => setTimeout(r, ms));
/** Waits until `cond` holds, up to two seconds. */
export async function until(cond: () => boolean): Promise<void> {
	for (let i = 0; i < 200 && !cond(); i++) await settle(10);
}
