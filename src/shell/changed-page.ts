/* Which page to show after unsaved edits were put back (F13): the first one that is not in the file as it is, that is
 * changed or added. When every page is in the file, the first place where their order is different; when only pages
 * are missing, the one now in the place of the first of them. When no page is different (only settings of the deck
 * are) the first page.
 *
 * Pages are matched by id, those with the same id in their order. A file written by hand may have no ids: then each
 * opening makes new ones, no id is found again, and pages are matched by position. For the same reason the ids of
 * elements do not count as a difference. */
import { sameJson } from "../core/model/same-json";

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null;

function pagesOf(deck: unknown): Rec[] {
	const pages = isRec(deck) ? deck.pages : null;
	return Array.isArray(pages) ? pages.filter(isRec) : [];
}

function withoutIds(page: Rec): Rec {
	const elements: unknown = page.elements;
	return { ...page, id: undefined, elements: Array.isArray(elements) ? elements.map((e: unknown) => (isRec(e) ? { ...e, id: undefined } : e)) : elements };
}

/** For each page of `after` the index of the same page in `before`, or -1. */
function matches(before: readonly Rec[], after: readonly Rec[]): number[] {
	const byId = new Map<unknown, number[]>();
	before.forEach((p, i) => byId.set(p.id, [...(byId.get(p.id) ?? []), i]));
	const found = after.map((p) => byId.get(p.id)?.shift() ?? -1);
	return found.some((i) => i >= 0) ? found : after.map((_, i) => (i < before.length ? i : -1));
}

/** The index in `after` (the deck with the edits) of the page to show; `before` is the deck in the file. */
export function changedPage(before: unknown, after: unknown): number {
	const old = pagesOf(before);
	const now = pagesOf(after);
	if (old.length === 0 || now.length === 0) return 0;
	const from = matches(old, now);
	const edited = now.findIndex((page, i) => {
		const was = old[from[i] ?? -1];
		return !was || !sameJson(withoutIds(was), withoutIds(page));
	});
	if (edited >= 0) return edited;
	const inOrder = [...from].sort((a, b) => a - b);
	const moved = from.findIndex((i, n) => i !== inOrder[n]);
	if (moved >= 0) return moved;
	/* The same order, so the first page missing is where the count first runs ahead. */
	const gone = from.findIndex((i, n) => i !== n);
	if (gone >= 0) return gone;
	return now.length < old.length ? now.length - 1 : 0;
}
