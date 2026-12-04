/* Merging another deck into this one (K39). Only the other deck's pages come in: its master, title,
 * language, size and fonts stay behind. The pages are put right after the current page, each with a
 * new page id (an element id may stay: the same id on different pages is what Morph pairs).
 *
 * The file is outside content. It is parsed and held to the limits of a paste before anything walks
 * it, its pages are taken from a deck that went through the normal normalization, and the links that
 * could run something are taken off. Nothing in it is ever run.
 *
 * What a merge has to keep unique is not worked out here a second time: `mergePlan()` hands back the
 * whole deck as raw JSON for the caller to normalize like any deck it opens, and that is what renames
 * an element that has the id of a master element of this deck or repeats an id on its page. */
import { PASTE_MAX_DEPTH, tooDeep } from "./clipboard";
import { PageJsonError } from "./json-assets";
import { stripUnsafeLinks } from "./link-safety";
import { uniqTitle } from "./normalize";
import { insertPages } from "./pages";
import { checkDeckSize } from "./page-json";
import type { Deck, Page } from "./types";
import { cloneJson, type Rec } from "./util";

/** The biggest file a merge reads. */
export const MERGE_MAX_BYTES = 256 * 1024 * 1024;

/** Throws for a file that is too deeply nested or has too many elements on a page; anything else
 *  that is wrong with it is for the normalization to say. */
export function checkIncoming(raw: unknown): void {
	if (tooDeep(raw, PASTE_MAX_DEPTH)) throw new PageJsonError("tooDeep");
	checkDeckSize(raw);
}

export interface MergePlan {
	/** This deck with the merged pages in it; not normalized yet. */
	readonly raw: Rec;
	/** Id of the first merged page, the one to open. */
	readonly firstId: string;
	readonly count: number;
}

const freeId = (taken: Set<string>, newId: (prefix: string) => string): string => {
	let id = newId("p");
	while (taken.has(id)) id = newId("p");
	taken.add(id);
	return id;
};

/** The merge of `incoming` (a normalized deck) into `deck` after the page at index `at`. Neither
 *  deck is changed. A section name that `deck` already has gets " (2)", " (3)": the pages that were
 *  there keep their names. */
export function mergePlan(deck: Deck, incoming: Deck, at: number, newId: (prefix: string) => string): MergePlan {
	const pages: Page[] = cloneJson(incoming.pages);
	const taken = new Set(deck.pages.map((p) => String(p.id)));
	const names = new Set(deck.pages.map((p) => p.section).filter((s): s is string => typeof s === "string"));
	for (const p of pages) {
		p.id = freeId(taken, newId);
		if (typeof p.section === "string") p.section = uniqTitle(p.section, names);
	}
	stripUnsafeLinks(pages.flatMap((p) => p.elements));
	const raw = cloneJson(deck) as unknown as Rec & { pages: Page[] };
	insertPages(raw.pages, at, pages);
	return { raw, firstId: pages[0]?.id ?? "", count: pages.length };
}
