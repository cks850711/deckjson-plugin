/* Asking before a tab with unsaved edits goes away (T03). Obsidian has no way for a view to veto its closing: onClose()
 * is called when the closing is already decided. Every way of closing a tab (its X, middle click, Mod+W, "close others",
 * "close the tab group") ends in `leaf.detach()`, and showing another file in the leaf (a click on a link, back and
 * forward) ends in `leaf.setViewState()`. So while the leaf shows this deck, those two methods are wrapped on the leaf
 * itself: with unsaved edits they ask first, and carry on only when the answer allows it.
 *
 *  - Only the instance of this leaf is touched, never the prototype, and it is put back when the view unloads, unless
 *    something else wrapped the method since (it is then left alone: undoing someone else's wrapper would remove it).
 *    A method the leaf had from its class is taken off the instance again, not assigned back: a bound copy would
 *    keep later hooks on the class (one-tab.ts after a reload of the plugin) away from this leaf.
 *  - One question at a time per leaf: a second `detach()` while the question is open is the same closing, not another.
 *  - Showing the same file again (Obsidian updates a leaf's state that way) is not leaving.
 *  - If Obsidian ever closes tabs some other way, nothing asks and the tab closes without a question; the unsaved edits
 *    are then in the working copy (deck-doc.ts), so nothing is lost, only the question is.
 *  - A pop-out window being closed detaches its tabs and then closes the window whatever the answer was; the same
 *    holds: the edits stay in the working copy.
 *
 * It does not import Obsidian: the leaf is described by what it is used for here. */

/** The two methods of a WorkspaceLeaf that are wrapped, and what is looked at on it. */
export interface GuardedLeaf {
	view: unknown;
	detach(): unknown;
	setViewState(state: { type?: string; state?: unknown }, eState?: unknown): Promise<unknown>;
}

/** What the guard needs to know about the tab it protects. */
export interface LeaveOwner {
	/** Whether the leaf still shows this tab. */
	isCurrent(): boolean;
	/** Whether closing now would lose something (looked at now, not as the marker last said). */
	hasUnsaved(): boolean;
	/** The vault path of the deck the tab shows. */
	path(): string | null;
	/** Asks the person; true when leaving may go ahead (the edits were saved or given up). */
	confirmLeave(): Promise<boolean>;
	/** Null unless what the leaf is to show belongs in another tab (one-tab.ts); then true once that tab was shown,
	 *  and the leaf is not left at all. */
	jumpInstead?(state: { type?: string; state?: unknown }): Promise<boolean> | null;
}

/** Wraps the leaf's `detach` and `setViewState`; the returned function puts them back. */
export function guardLeaf(leaf: GuardedLeaf, owner: LeaveOwner): () => void {
	const putBackDetach = putBack(leaf, "detach");
	const putBackSetViewState = putBack(leaf, "setViewState");
	const detach = leaf.detach.bind(leaf);
	const setViewState = leaf.setViewState.bind(leaf);
	let asking: Promise<boolean> | null = null;
	const ask = (): Promise<boolean> => {
		asking ??= owner.confirmLeave().then(
			(ok) => ((asking = null), ok),
			(e: unknown) => {
				asking = null;
				console.error("[deckjson] the question before closing failed; the tab stays open", e);
				return false;
			},
		);
		return asking;
	};
	const needsAsking = (): boolean => owner.isCurrent() && owner.hasUnsaved();
	const guardedDetach = (): void => {
		if (!needsAsking()) {
			detach();
			return;
		}
		/* A second call while the question is open is the same closing: it is answered together with the first. */
		const open = asking !== null;
		void ask().then((ok) => {
			if (ok && !open) detach();
		});
	};
	const guardedSetViewState: GuardedLeaf["setViewState"] = (state, eState) => {
		const file = (state.state as { file?: unknown } | undefined)?.file;
		if (!needsAsking() || file === owner.path()) return setViewState(state, eState);
		const leave = () => ask().then((ok) => (ok ? setViewState(state, eState) : undefined));
		const jumped = owner.jumpInstead?.(state);
		return jumped ? jumped.then((ok) => (ok ? undefined : leave())) : leave();
	};
	leaf.detach = guardedDetach;
	leaf.setViewState = guardedSetViewState;
	return () => {
		if (leaf.detach === guardedDetach) putBackDetach();
		if (leaf.setViewState === guardedSetViewState) putBackSetViewState();
	};
}

/** Remembers how `leaf` has the method now; the returned function makes it so again. */
function putBack(leaf: GuardedLeaf, name: "detach" | "setViewState"): () => void {
	const own = Object.getOwnPropertyDescriptor(leaf, name);
	return () => {
		if (own) Object.defineProperty(leaf, name, own);
		else Reflect.deleteProperty(leaf, name);
	};
}
