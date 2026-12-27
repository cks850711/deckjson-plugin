/* Whose a working copy is, as long as the plugin runs. Copies are kept by vault path, and a path is not enough to tell:
 * the tab of a deleted deck goes on saying the old path (Obsidian 1.13.7 only marks the file object as deleted), and
 * another deck can be renamed to it, bringing its own copy along (F12), or be put there by another program and then be
 * renamed (F14). So the store remembers for every tab where its copy is, and a tab writes, reads and removes only
 * there.
 *
 * Kept in memory and not in the marker files: after a restart no such tab is left, and copies written by 0.2.0 need
 * nothing they do not have. */

/** What a tab may offer: the vault path its deck has at this moment. A tab without it is taken to follow its deck. */
export interface CopyTab {
	deckPath?(): string | null;
}

export interface Claim {
	/** The path the tab gave. While it says the same, its copy is at `place`, whatever that is by now. */
	said: string;
	place: string;
	/** The copy at `place` is the tab's: it wrote or read it, and nobody else has since. */
	has: boolean;
	/** That copy is the last one the tab wrote or read, not an earlier one a damaged one has given way to. */
	fresh: boolean;
}

export class CopyClaims {
	private readonly byTab = new Map<object, Claim>();
	/** The tabs that have asked for anything, also those whose turn has not come yet. */
	private readonly tabs = new Set<object>();

	get(tab: object): Claim | undefined {
		return this.byTab.get(tab);
	}

	/** Called as soon as a tab asks, before its turn. */
	meet(tab: object | undefined): void {
		if (tab) this.tabs.add(tab);
	}

	/** Called as soon as a tab says it is done, before its turn: it may come back in the meantime. */
	leave(tab: object): void {
		this.tabs.delete(tab);
	}

	/** The tab's claim, or a new one when it says another path than before: then its deck has another name, which a
	 *  deleted one cannot get. */
	as(tab: object, path: string): Claim {
		const claim = this.byTab.get(tab);
		return claim?.said === path ? { ...claim } : { said: path, place: path, has: false, fresh: false };
	}

	/** `has`: the copy at the claim's place is this tab's from now on, and no other tab's. */
	set(tab: object, claim: Claim, has: boolean): void {
		if (has) for (const other of this.at(claim.place)) other.has = other.fresh = false;
		this.byTab.set(tab, { ...claim, has, fresh: has });
	}

	at(place: string): Claim[] {
		return Array.from(this.byTab.values()).filter((claim) => claim.place === place);
	}

	/** The tabs whose deck is known to be somewhere else than at `path` at this moment. */
	notOn(path: string): ReadonlySet<object> {
		return new Set(Array.from(this.tabs).filter((tab) => ((tab as CopyTab).deckPath?.() ?? path) !== path));
	}

	/** The claims at `path` that go along when the file there is renamed: not those of the tabs that `stay`, and not one
	 *  that is only there because its own path was taken. */
	going(path: string, stay: ReadonlySet<object>): Claim[] {
		return Array.from(this.byTab).filter(([tab, claim]) => claim.place === path && claim.said === path && !stay.has(tab)).map(([, claim]) => claim);
	}

	/** Whether a tab has the copy at `place`. */
	held(place: string): boolean {
		return this.at(place).some((claim) => claim.has);
	}

	release(tab: object): void {
		this.byTab.delete(tab);
	}
}
