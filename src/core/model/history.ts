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
	/** Called after either side changes. */
	onChange: () => void = () => undefined;

	canUndo(): boolean {
		return this.undos.length > 0;
	}

	canRedo(): boolean {
		return this.redos.length > 0;
	}

	/** Records the state from before a change. A new change ends the redo side. */
	commit(before: Snapshot): void {
		this.push(this.undos, before);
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
