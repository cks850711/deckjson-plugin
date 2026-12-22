/* One tab per deck (F08). A second tab on a deck would have its own editor over the same file and the same working
 * copy (copies are kept by path), so opening a deck that already has a tab goes to that tab.
 *
 * Every way of opening a file in a tab ends in WorkspaceLeaf.setViewState() (read in Obsidian 1.13.7: the file list,
 * links, Mod+click, splitting and duplicating a tab, "open in new window", dropping a file, back and forward, "undo
 * close tab", loading a saved layout), and a view of another type has replaced the tab's content before the view
 * hears of the file. So the method is wrapped on the class (`interceptOpens`), the one place where a note in that
 * tab can still be left alone. It is put back when the plugin unloads; if someone has wrapped it since, ours stays
 * in their chain and passes everything on.
 *
 * While a saved layout loads, nothing is redirected (a tab detached then would still be put into the tree). There
 * the view asks `claim()` before it reads the file: the second view of a deck stays empty, and `sweep()` closes
 * its tab once the layout is ready. `sweep()` also closes surplus tabs that have not loaded yet.
 *
 * Whenever something here cannot be decided or fails, the file is opened as asked. In particular a view made after
 * the layout is up is never refused: its tab may have shown something else a moment ago (a leaf can carry its own
 * setViewState, which the hook on the class does not reach), and closing it would close that. Such a second tab only
 * leaves the working copy to the first (`hasTwin()`).
 *
 * It does not import Obsidian: the workspace and its leaves are described by what is used of them. */

export interface TabLeaf {
	readonly view: { getViewType(): string };
	/** A tab nobody has looked at since the layout was loaded: it has its state and no real view yet. */
	readonly isDeferred?: boolean;
	readonly pinned?: boolean;
	/** When the tab was last active; larger is later. */
	readonly activeTime?: number;
	getViewState(): { type: string; state?: unknown };
	detach(): void;
}

export interface TabState {
	readonly type: string;
	readonly state?: unknown;
}

export interface TabWorkspace {
	readonly layoutReady: boolean;
	readonly activeLeaf: TabLeaf | null;
	/** Stops as soon as `fn` returns something truthy, so `fn` returns nothing here. */
	iterateAllLeaves(fn: (leaf: TabLeaf) => void): void;
	setActiveLeaf(leaf: TabLeaf, params: { focus: boolean }): void;
	/** Selects the tab, opens its sidebar or window, loads it when it is deferred. */
	revealLeaf(leaf: TabLeaf): unknown;
}

/** What a deck view offers to be one of the tabs. */
export interface DeckTabView {
	readonly leaf: TabLeaf;
	readonly file: { readonly path: string } | null;
	/** Reads and shows the file after all: `claim()` had said no and the other tab is gone. */
	loadDeck(): void;
	/** Reads the file again when the last try failed. */
	retryIfFailed(): void;
}

interface Owner {
	readonly leaf: TabLeaf;
	readonly view?: DeckTabView;
}

const fileOf = (state: unknown): string | null => {
	const file = (state as { file?: unknown } | null | undefined)?.file;
	return typeof file === "string" ? file : null;
};

export class DeckTabs {
	private readonly live = new Set<DeckTabView>();
	/** Views that found their deck open already and did not read it; `sweep()` deals with them. */
	private readonly waiting = new Set<DeckTabView>();
	/** Leaves in the middle of being given a deck. */
	private readonly arriving = new Map<TabLeaf, string>();
	/** How often each leaf has been asked to show something. Going to another tab takes a while (a deferred tab
	 *  loads), and a leaf asked for something else meanwhile is that request's, not ours to close or fill. */
	private readonly asked = new WeakMap<TabLeaf, number>();

	constructor(
		private readonly ws: TabWorkspace,
		private readonly viewType: string,
		private readonly later: (fn: () => void) => void,
	) {}

	/** Null when `state` asks for no deck that has another tab. Otherwise goes to that tab and answers true: `leaf`
	 *  must then not be given the state. An empty leaf made for the request is closed; a leaf with other content keeps
	 *  it. False when the tab could not be shown. */
	jump(leaf: TabLeaf, state: TabState): Promise<boolean> | null {
		const turn = (this.asked.get(leaf) ?? 0) + 1;
		this.asked.set(leaf, turn);
		try {
			const path = state.type === this.viewType ? fileOf(state.state) : null;
			if (path === null || !this.ws.layoutReady || !this.attached(leaf)) return null;
			const now = leaf.getViewState();
			const shows = fileOf(now.state) === path;
			if (shows && now.type === this.viewType) return null;
			const owner = this.ownerOf(path, leaf);
			if (!owner) return null;
			/* A tab is surplus when it was made for this request, and still is after the wait. */
			const surplus = !leaf.pinned && (shows || leaf.view.getViewType() === "empty");
			const stillSurplus = () => surplus && !leaf.pinned && (leaf.view.getViewType() === "empty" || fileOf(leaf.getViewState().state) === path);
			return this.goTo(owner, leaf, stillSurplus, () => this.asked.get(leaf) !== turn);
		} catch (e) {
			this.giveUp(e);
			return null;
		}
	}

	/* The other tab is shown before anything is closed, so a failure leaves the request as it was, unless the
	   leaf has been asked for something newer: then that stays. */
	private async goTo(owner: Owner, from: TabLeaf, surplus: () => boolean, overtaken: () => boolean): Promise<boolean> {
		try {
			await this.show(owner.leaf);
		} catch (e) {
			this.giveUp(e);
			return overtaken();
		}
		try {
			if (!overtaken() && surplus()) {
				from.detach();
				await this.show(owner.leaf);
			}
			owner.view?.retryIfFailed();
		} catch (e) {
			console.error("[deckjson] could not tidy up after going to the tab of this deck", e);
		}
		return true;
	}

	private giveUp(reason: unknown): void {
		console.error("[deckjson] could not go to the tab that has this deck; it is opened as asked", reason);
	}

	/** `leaf` is being given `state`; call the returned function when that is over. */
	opening(leaf: TabLeaf, state: TabState): () => void {
		const path = state.type === this.viewType ? fileOf(state.state) : null;
		if (path !== null) this.arriving.set(leaf, path);
		return () => void this.arriving.delete(leaf);
	}

	/** A new view is about to read its file. False when the layout is loading and another view has that deck: it
	 *  must not read the file or look at the working copy. */
	claim(view: DeckTabView): boolean {
		try {
			const path = view.file?.path;
			if (!this.ws.layoutReady && path !== undefined && this.liveOwner(path, view.leaf)) {
				this.waiting.add(view);
				this.later(() => this.sweep());
				return false;
			}
		} catch (e) {
			console.error("[deckjson] cannot tell whether this deck is open already", e);
		}
		this.waiting.delete(view);
		this.live.add(view);
		return true;
	}

	/** Whether another tab has this view's deck, which happens only when keeping it to one tab failed. */
	hasTwin(view: DeckTabView): boolean {
		try {
			const path = view.file?.path;
			return path !== undefined && this.liveOwner(path, view.leaf) !== undefined;
		} catch (e) {
			console.error("[deckjson] cannot tell whether this deck is open already", e);
			return false;
		}
	}

	/** The view is going away. */
	release(view: DeckTabView): void {
		this.live.delete(view);
		this.waiting.delete(view);
	}

	/** Closes surplus tabs of one deck: those whose view did not read the file, and those not loaded yet. A tab
	 *  whose editor is there is never closed. */
	sweep(): void {
		if (!this.ws.layoutReady) return;
		try {
			for (const view of Array.from(this.waiting)) this.settle(view);
			for (const [path, leaves] of this.deferred()) this.thin(path, leaves);
		} catch (e) {
			console.error("[deckjson] cannot close the surplus tabs of a deck", e);
		}
	}

	private settle(view: DeckTabView): void {
		this.waiting.delete(view);
		const path = view.file?.path;
		const owner = path === undefined ? undefined : this.liveOwner(path, view.leaf);
		if (!owner) {
			this.live.add(view);
			view.loadDeck();
			return;
		}
		const wasActive = this.ws.activeLeaf === view.leaf;
		view.leaf.detach();
		if (wasActive) this.show(owner.leaf).catch((e: unknown) => console.error("[deckjson] could not show the tab of this deck", e));
	}

	/** Of the unloaded tabs of one deck, none stays when an editor has it; else the pinned or latest one stays. */
	private thin(path: string, leaves: TabLeaf[]): void {
		const rank = (leaf: TabLeaf) => (leaf.pinned ? Number.MAX_SAFE_INTEGER : (leaf.activeTime ?? 0));
		const taken = this.liveOwner(path, null) !== undefined || Array.from(this.arriving.values()).includes(path);
		const keep = taken ? null : leaves.reduce((best, leaf) => (rank(leaf) > rank(best) ? leaf : best));
		for (const leaf of leaves) if (leaf !== keep && !this.arriving.has(leaf)) leaf.detach();
	}

	private deferred(): Map<string, TabLeaf[]> {
		const byPath = new Map<string, TabLeaf[]>();
		this.ws.iterateAllLeaves((leaf) => {
			if (!leaf.isDeferred) return;
			const { type, state } = leaf.getViewState();
			const path = type === this.viewType ? fileOf(state) : null;
			if (path === null) return;
			const list = byPath.get(path);
			if (list) list.push(leaf);
			else byPath.set(path, [leaf]);
		});
		return byPath;
	}

	private attached(leaf: TabLeaf): boolean {
		let found = false;
		this.ws.iterateAllLeaves((each) => {
			if (each === leaf) found = true;
		});
		return found;
	}

	/** A view that has `path` in a tab other than `except`. While the layout loads no tab is in the tree yet. */
	private liveOwner(path: string, except: TabLeaf | null): DeckTabView | undefined {
		return Array.from(this.live).find((v) => v.leaf !== except && v.file?.path === path && (!this.ws.layoutReady || this.attached(v.leaf)));
	}

	private ownerOf(path: string, except: TabLeaf): Owner | undefined {
		const view = this.liveOwner(path, except);
		if (view) return { leaf: view.leaf, view };
		for (const [leaf, its] of this.arriving) if (leaf !== except && its === path && this.attached(leaf)) return { leaf };
		const leaf = this.deferred().get(path)?.find((each) => each !== except);
		return leaf ? { leaf } : undefined;
	}

	/* A deferred tab gets its real view while being revealed, so the focus is given again afterwards. */
	private async show(leaf: TabLeaf): Promise<void> {
		this.ws.setActiveLeaf(leaf, { focus: true });
		await this.ws.revealLeaf(leaf);
		this.ws.setActiveLeaf(leaf, { focus: true });
	}
}

/** The method of the leaf class that every opening goes through. */
export interface OpenProto<S extends TabState> {
	setViewState: (this: TabLeaf, state: S, eState?: unknown) => Promise<unknown>;
}

/** Sends openings through `tabs`; the returned function undoes it. */
export function interceptOpens<S extends TabState>(proto: OpenProto<S>, tabs: DeckTabs): () => void {
	const original = proto.setViewState;
	let on = true;
	const give = (leaf: TabLeaf, state: S, eState: unknown): Promise<unknown> => {
		const done = tabs.opening(leaf, state);
		return original.call(leaf, state, eState).finally(done);
	};
	const hooked: OpenProto<S>["setViewState"] = function (state, eState) {
		if (!on) return original.call(this, state, eState);
		const jumped = tabs.jump(this, state);
		return jumped ? jumped.then((ok) => (ok ? undefined : give(this, state, eState))) : give(this, state, eState);
	};
	proto.setViewState = hooked;
	return () => {
		on = false;
		if (proto.setViewState === hooked) proto.setViewState = original;
	};
}
