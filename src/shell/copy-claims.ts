/* Whose a working copy is, as long as the plugin runs. Copies are kept by vault path, and a path is not enough to tell:
 * the tab of a deleted deck goes on saying the old path (Obsidian 1.13.7 only marks the file object as deleted), and
 * another deck can be renamed to it, bringing its own copy along (F12). So the store remembers for every tab where its
 * copy is, and a tab writes, reads and removes only there.
 *
 * Kept in memory and not in the marker files: after a restart no such tab is left, and copies written by 0.2.0 need
 * nothing they do not have. */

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

	get(tab: object): Claim | undefined {
		return this.byTab.get(tab);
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

	/** Whether a tab has the copy at `place`. */
	held(place: string): boolean {
		return this.at(place).some((claim) => claim.has);
	}

	release(tab: object): void {
		this.byTab.delete(tab);
	}
}
