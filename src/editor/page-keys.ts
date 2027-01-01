/* The up and down arrows in the page list (K93). After a press in the list they open the page before or after, and
 * the list scrolls along; after a press on the slide or a panel they move the selected element again (keys.ts, K02).
 *
 * Which of the two it is, is the keyboard focus itself: the list can hold it, and what the person sees (the look of
 * the open page's row, editor.css) and what the keys do can then never differ. The keys still arrive through
 * handleKey(), as all of them do. */
import { closeChart } from "./chart-modal";
import type { EditorInstance } from "./instance";
import { isNode } from "./realm";
import { showPicked } from "./sorter-pick";
import { DOUBLE_CLICK_MS, sorterOpen } from "./sorter-state";
import { drop, later } from "./timers";

/** Free space kept between the open page's row and the edge of the list. */
const MARGIN_PX = 8;

const inPages = (ed: EditorInstance): boolean => ed.viewDoc.activeElement === ed.layout.pages;

export function focusPages(ed: EditorInstance): void {
	ed.layout.pages.focus({ preventScroll: true });
}

/** Marks the row of the open page. The slide may take a while to be drawn; the list does not wait for it. */
function markPage(ed: EditorInstance): void {
	for (const [id, { item }] of ed.pagesState.nodes) {
		item.dataset.active = String(id === ed.pageId);
		item.classList.toggle("dje-active", id === ed.pageId);
	}
	showPicked(ed);
}

/** Gives up what revealLater() is waiting for. */
export function dropReveal(ed: EditorInstance): void {
	drop(ed.pagesState.sorter.reveal);
	ed.pagesState.sorter.reveal = null;
}

/** After a click in the slide sorter: the page comes into sight when no second click can follow any more. At once,
 *  the pages would move away under the pointer, and a double-click would hit another place than it was meant for. */
function revealLater(ed: EditorInstance): void {
	dropReveal(ed);
	ed.pagesState.sorter.reveal = later(ed.win, () => {
		revealPage(ed);
	}, DOUBLE_CLICK_MS);
}

/** Scrolls the list just as far as it takes to see the row of page `id`, the open one, and nothing outside the list. */
export function revealPage(ed: EditorInstance, id = ed.pageId): void {
	dropReveal(ed);
	const list = ed.layout.pages;
	const row = ed.pagesState.nodes.get(id)?.item;
	if (!row?.isConnected) return;
	const seen = list.getBoundingClientRect();
	const r = row.getBoundingClientRect();
	const bar = row.previousElementSibling;
	/* The bar of a section belongs to the page the section starts on. */
	const top = bar?.classList.contains("dje-section-bar") ? bar.getBoundingClientRect().top : r.top;
	if (top < seen.top) list.scrollTop += top - MARGIN_PX - seen.top;
	else if (r.bottom > seen.bottom) list.scrollTop += r.bottom + MARGIN_PX - seen.bottom;
}

/** Opens a page from the list. `held`: with a key that may be repeating; the draws the slide has no time for are
 *  then left out. */
export function showPage(ed: EditorInstance, id: string, held = false): void {
	/* The chart window belongs to a page: it goes at once, not at the next draw (a chart with an animation holds the draw for a second). */
	if (id !== ed.pageId) closeChart(ed);
	ed.openPage(id, held ? () => ed.renderLive() : undefined);
	markPage(ed);
	if (sorterOpen(ed) && !held) revealLater(ed);
	else revealPage(ed);
	focusPages(ed);
}

/** An up or down arrow while the list has the focus; true when it was used. At either end of the deck it is used up
 *  too, or the browser would scroll something with it. */
export function pageKey(ed: EditorInstance, e: KeyboardEvent): boolean {
	const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
	if (step === 0 || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.isComposing) return false;
	if (ed.masterEdit || !inPages(ed)) return false;
	e.preventDefault();
	const next = ed.deck.pages[ed.pageIndex() + step];
	if (next) showPage(ed, next.id, true);
	return true;
}

/** Something else than before gets selected without a press outside the list (a paste): the arrows are for it now.
 *  Returns `ids`, or none in the slide sorter: what is on the slide cannot be seen there (K94). */
export function selectedNow(ed: EditorInstance, ids: string[]): string[] {
	if (sorterOpen(ed)) return [];
	if (ids.length && ids.join("\n") !== ed.selIds.join("\n") && inPages(ed)) ed.focusEditor();
	return ids;
}

/** A press outside the list takes the focus from it. The browser alone does not do it everywhere: many controls keep
 *  a press from moving the focus, so that text being edited keeps it. */
export function attachPageFocus(ed: EditorInstance): void {
	ed.listen(ed.root, "pointerdown", (e) => {
		if (inPages(ed) && !(isNode(e.target) && ed.layout.pages.contains(e.target))) ed.focusEditor();
	}, true);
}
