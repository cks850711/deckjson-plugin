/* Several pages picked in the slide sorter (G01), to be moved together. Cmd+click (Ctrl elsewhere) adds a page or takes
 * it away, Shift+click takes all from the last one clicked to this one, Cmd/Ctrl+A every page; a click, an arrow or
 * Escape lets go of them.
 *
 * It is a thing of the sorter alone: not in the deck, not in the undo history, and gone when the sorter closes. The
 * page that is marked (`pageId`, the one Enter opens) is one page as ever, and no click with a key held changes it.
 * With nothing picked it is what the next such click adds to, so that two clicks pick two pages. */
import { onMac } from "./clipboard-menu";
import type { EditorInstance } from "./instance";
import { sorterOpen } from "./sorter-state";

/** The key that adds a page to the picked ones. On a Mac, Ctrl+click is the right mouse button. */
const addKey = (ed: EditorInstance, e: MouseEvent | KeyboardEvent): boolean => (onMac(ed) ? e.metaKey : e.ctrlKey);

/** Whether a key is held that gives a click another meaning than opening or marking a page. */
export const keyHeld = (e: MouseEvent): boolean => e.shiftKey || e.metaKey || e.ctrlKey || e.altKey;

/** The picked pages in the order of the deck, or the marked page when there are none. */
export function chosen(ed: EditorInstance): string[] {
	const { picked } = ed.pagesState.sorter;
	return picked.size ? ed.deck.pages.map((p) => p.id).filter((id) => picked.has(id)) : [ed.pageId];
}

/** Picks exactly `ids`. Pages that are not there are left out, and the marked page alone is not several pages. */
function setPicked(ed: EditorInstance, ids: Iterable<string>): void {
	const wanted = new Set(ids);
	const live = ed.deck.pages.map((p) => p.id).filter((id) => wanted.has(id));
	ed.pagesState.sorter.picked = new Set(live.length === 1 && live[0] === ed.pageId ? [] : live);
}

/** Brings the look of the rows, and what a screen reader is told of them, up to date. Called whenever the list is
 *  drawn or another page is marked; pages that undo has taken away are dropped here. */
export function showPicked(ed: EditorInstance): void {
	const st = ed.pagesState.sorter;
	const list = ed.layout.pages;
	setPicked(ed, st.picked);
	const now = new Set(st.open ? chosen(ed) : []);
	const tell = (n: HTMLElement, attrs: Readonly<Record<string, string>>): void => {
		for (const [name, value] of Object.entries(attrs)) {
			if (st.open) n.setAttribute(name, value);
			else n.removeAttribute(name);
		}
	};
	tell(list, { role: "listbox", "aria-multiselectable": "true" });
	list.classList.toggle("dje-picking", st.picked.size > 0);
	for (const [id, { item }] of ed.pagesState.nodes) {
		item.classList.toggle("dje-picked", st.picked.has(id));
		tell(item, { role: "option", "aria-selected": String(now.has(id)) });
	}
}

/** Lets go of the picked pages; false when there were none. */
export function clearPicked(ed: EditorInstance): boolean {
	const st = ed.pagesState.sorter;
	st.anchor = null;
	if (!st.picked.size) return false;
	st.picked = new Set();
	showPicked(ed);
	return true;
}

/** Picks `ids`, the pages of a section, with `keep` besides those that are picked. Shift+click then counts from the
 *  first of them. */
export function addPicked(ed: EditorInstance, ids: readonly string[], keep: boolean): void {
	setPicked(ed, keep ? [...chosen(ed), ...ids] : ids);
	ed.pagesState.sorter.anchor = ids[0] ?? null;
	showPicked(ed);
}

/** A click in the sorter, on page `id` or beside the pages. True when that was all of it: otherwise the page is to be
 *  marked. */
export function pickClick(ed: EditorInstance, e: MouseEvent, id: string | undefined): boolean {
	const st = ed.pagesState.sorter;
	if (e.ctrlKey && onMac(ed)) return true;
	const add = addKey(ed, e);
	if (id === undefined) {
		if (!add && !e.shiftKey) clearPicked(ed); // a click that missed its page costs nothing
		return true;
	}
	if (e.shiftKey) {
		const ids = ed.deck.pages.map((p) => p.id);
		const from = ids.includes(st.anchor ?? "") ? ids.indexOf(st.anchor ?? "") : ed.pageIndex();
		const to = ids.indexOf(id);
		setPicked(ed, ids.slice(Math.min(from, to), Math.max(from, to) + 1));
	} else if (add) {
		const now = new Set(chosen(ed));
		if (!now.delete(id)) now.add(id);
		setPicked(ed, now);
		st.anchor = id;
	} else {
		clearPicked(ed);
		return false;
	}
	showPicked(ed);
	return true;
}

/** Cmd/Ctrl+A in the sorter; false for any other key. */
export function pickAllKey(ed: EditorInstance, e: KeyboardEvent): boolean {
	if (!addKey(ed, e) || e.shiftKey || e.altKey || e.isComposing || e.key.toLowerCase() !== "a") return false;
	if (!ed.pagesState.drag?.started) {
		setPicked(ed, ed.deck.pages.map((p) => p.id));
		showPicked(ed);
	}
	return true;
}

/** The pages a drag of page `id` moves: all that are picked when it is one of them, else itself, and the others are let
 *  go of. */
export function dragged(ed: EditorInstance, id: string): string[] {
	if (!sorterOpen(ed)) return [id];
	if (ed.pagesState.sorter.picked.has(id)) return chosen(ed);
	clearPicked(ed);
	return [id];
}
