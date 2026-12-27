/* Undo and redo: the history is a pair of stacks of snapshots (the deck, the page that was open
 * and the selection). A snapshot is taken before a change and committed once the change is real;
 * the editor decides when. At most 60 steps are kept. */
import type { Deck } from "./types";
import { cloneJson } from "./util";

export const HISTORY_LIMIT = 60;

export interface Snapshot {
	deck: Deck;
	page: string;
	selIds: string[];
}

/** A copy of the state: the deck and the selection are cloned, so later edits cannot reach it. */
export function takeSnapshot(deck: Deck, page: string, selIds: readonly string[]): Snapshot {
	return { deck: cloneJson(deck), page, selIds: [...selIds] };
}

/** The page to show after restoring `snap`: the page it was taken on, or the first page when
 *  that page is gone. */
export function restoredPage(snap: Snapshot): string {
	return snap.deck.pages.some((p) => p.id === snap.page) ? snap.page : (snap.deck.pages[0]?.id ?? "");
}

export class UndoHistory {
	private readonly undos: Snapshot[] = [];
	private readonly redos: Snapshot[] = [];
	private joining = false;
	private joined = false;
	/** Called after either side changes. */
	onChange: () => void = () => undefined;

	canUndo(): boolean {
		return this.undos.length > 0;
	}

	canRedo(): boolean {
		return this.redos.length > 0;
	}

	/** The newest step, to tell later whether another one was recorded after it. */
	top(): Snapshot | null {
		return this.undos.at(-1) ?? null;
	}

	/** The step undo (or redo) would go to, or with `n` the nth one after that. */
	ahead(redo: boolean, n = 0): Snapshot | null {
		return (redo ? this.redos : this.undos).at(-1 - n) ?? null;
	}

	/** Runs `change` as more of the newest step: what it records is not a step of its own. Returns whether
	 *  it recorded anything. */
	join(change: () => void): boolean {
		this.joining = true;
		this.joined = false;
		try {
			change();
		} finally {
			this.joining = false;
		}
		return this.joined;
	}

	/** Takes the newest step away: joining more to it has led back to where it started. */
	drop(): void {
		this.undos.pop();
		this.onChange();
	}

	/** Records the state from before a change. A new change ends the redo side. */
	commit(before: Snapshot): void {
		if (this.joining) this.joined = true;
		else this.push(this.undos, before);
		this.redos.length = 0;
		this.onChange();
	}

	/** Steps back: returns the state to restore (null when there is none) and keeps `current` for redo. */
	undo(current: Snapshot): Snapshot | null {
		return this.step(this.undos, this.redos, current);
	}

	redo(current: Snapshot): Snapshot | null {
		return this.step(this.redos, this.undos, current);
	}

	private step(from: Snapshot[], to: Snapshot[], current: Snapshot): Snapshot | null {
		const s = from.pop();
		if (!s) return null;
		this.push(to, current);
		this.onChange();
		return s;
	}

	private push(stack: Snapshot[], s: Snapshot): void {
		stack.push(s);
		if (stack.length > HISTORY_LIMIT) stack.shift();
	}
}
