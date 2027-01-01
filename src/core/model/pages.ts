/* The page list's logic: adding, copying, deleting and reordering pages, and grouping them under
 * their section bars. Like the insert defaults, it follows the reference implementation exactly: a
 * new page is written into the deck as it is (not normalized), a copy keeps its element ids (so a
 * later Morph transition can match them), and a section belongs to the page it starts on. */
import type { Page } from "./types";
import { cloneJson, type Rec } from "./util";

/** A page row of the list, or the section bar above the page that starts the section. `index` is
 *  the page's position in the deck (for a bar: the page it starts). */
export type PageRow = { kind: "section"; name: string; index: number } | { kind: "page"; page: Page; index: number };

/** An empty page as the reference implementation writes it (no `notes` until it is normalized). */
export function newPage(id: string): Page {
	const p: Rec = { id, name: "", bg: "FFFFFF", transition: null, elements: [] };
	return p as unknown as Page;
}

/** Puts a new empty page right after the page at `at` (the current page) and returns it. The new page
 *  has no `section`, so it joins the section of the page before it and never starts one. */
export function addPage(pages: Page[], id: string, at: number): Page {
	const page = newPage(id);
	pages.splice(at + 1, 0, page);
	return page;
}

/** Puts `list` in order right after the page at `at` (the current page); past the end they go last. */
export function insertPages(pages: Page[], at: number, list: readonly Page[]): void {
	pages.splice(at + 1, 0, ...list);
}

/** Puts a deep copy of the page at `index` right after it, with page id `id`; null when there is no
 *  such page. Everything else is copied, including the section name, the name and the not-shown flag. */
export function copyPage(pages: Page[], index: number, id: string): Page | null {
	const src = pages[index];
	if (!src) return null;
	const copy = cloneJson(src);
	copy.id = id;
	pages.splice(index + 1, 0, copy);
	return copy;
}

/** Removes the page at `index`. Returns the id of the page to show afterwards (the current one,
 *  unless it was the one removed: then the page before it, or the new first page), or null when
 *  nothing was removed: no such page, or the last remaining page. */
export function removePage(pages: Page[], index: number, current: string): string | null {
	if (pages.length <= 1 || !pages[index]) return null;
	const [gone] = pages.splice(index, 1);
	if (gone?.id !== current) return current;
	return pages[Math.max(0, index - 1)]?.id ?? current;
}

/** Moves page `id` so that `slot` other pages come before it (0 = first; past the end = last).
 *  Returns whether the order changed. */
export function movePage(pages: Page[], id: string, slot: number): boolean {
	const from = pages.findIndex((p) => p.id === id);
	const page = pages[from];
	if (!page) return false;
	const to = Math.max(0, Math.min(slot, pages.length - 1));
	if (to === from) return false;
	pages.splice(from, 1);
	pages.splice(to, 0, page);
	return true;
}

/** Moves the pages `ids` so that they stand together, in the order they have, with `slot` of the other pages before them
 *  (0 = first; past the end = last). The same as moving them one by one: a section's name stays on its page. Ids that
 *  are not there are ignored. Returns whether the order changed. */
export function movePages(pages: Page[], ids: Iterable<string>, slot: number): boolean {
	const moved = new Set(ids);
	const rest = pages.filter((p) => !moved.has(p.id));
	const to = Math.max(0, Math.min(slot, rest.length));
	const next = [...rest.slice(0, to), ...pages.filter((p) => moved.has(p.id)), ...rest.slice(to)];
	if (next.every((p, i) => p === pages[i])) return false;
	pages.splice(0, pages.length, ...next);
	return true;
}

/** The `slot` of movePages() for the place that `before` pages come before, those that move counted too. */
export function slotAmongOthers(pages: readonly Page[], ids: Iterable<string>, before: number): number {
	const moved = new Set(ids);
	return pages.slice(0, before).filter((p) => !moved.has(p.id)).length;
}

/** The slot a dragged page drops into: how many of the other pages have their middle (`mids`, top to
 *  bottom, in the same unit as `y`) above the pointer. */
export function dropSlot(mids: readonly number[], y: number): number {
	return mids.filter((m) => m < y).length;
}

/** How near to the edge of the list a dragged page makes it scroll, and the least and most it moves at a time. */
const EDGE_PX = 40;
const SLOWEST_PX = 2;
const FASTEST_PX = 18;

/** How far a list seen from `top` to `bottom` scrolls in one go with the pointer at `y`: more the nearer to an
 *  edge, the most outside; negative is up, 0 not near one. */
export function edgeScroll(top: number, bottom: number, y: number): number {
	const zone = Math.min(EDGE_PX, (bottom - top) / 3);
	const up = top + zone - y;
	const depth = Math.max(up, y - (bottom - zone));
	if (zone <= 0 || depth <= 0) return 0;
	const px = Math.round(SLOWEST_PX + (FASTEST_PX - SLOWEST_PX) * Math.min(1, depth / zone));
	return up > 0 ? -px : px;
}

/** The list as it is drawn: each page, with a section bar before the page a section starts on. */
export function pageRows(pages: readonly Page[]): PageRow[] {
	const rows: PageRow[] = [];
	pages.forEach((page, index) => {
		if (page.section) rows.push({ kind: "section", name: page.section, index });
		rows.push({ kind: "page", page, index });
	});
	return rows;
}
