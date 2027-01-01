/* The bar of a section in the slide sorter (G02) is a handle for all its pages: dragging it moves them together, a
 * click picks them (G01, sorter-pick.ts). In the page list a bar is only a heading.
 *
 * A bar stands for the page below it, never for its name: two sections may have the same one. */
import { sectionPages } from "../core/model/sections";
import { onMac } from "./clipboard-menu";
import { h } from "./dom";
import type { EditorInstance } from "./instance";
import type { PageDrag } from "./page-drag";
import { isElement } from "./realm";
import { addPicked, clearPicked, keyHeld } from "./sorter-pick";
import { inRename } from "./sorter-rename";
import { sorterOpen } from "./sorter-state";

const BAR = '[data-role="section-bar"]';

const firstOf = (bar: Element): string | undefined => (bar.nextElementSibling as HTMLElement | null)?.dataset.pageId;

/** The first page of the section whose bar is at `target`; undefined when it is no bar, the field for its name, or the
 *  sorter is not open. */
export function barPage(ed: EditorInstance, target: EventTarget | null): string | undefined {
	const bar = sorterOpen(ed) && isElement(target) && !inRename(ed, target) ? target.closest(BAR) : null;
	return bar ? firstOf(bar) : undefined;
}

/** What a bar says when the pointer rests on it. */
export function barTitle(ed: EditorInstance, name: string, index: number): string {
	const starts = ed.t("章節「{0}」從第 {1} 頁開始（匯出為 PowerPoint 章節）", name, index + 1);
	return sorterOpen(ed) ? `${starts}\n${ed.t("拖曳可搬動整章，點一下選取整章的頁")}` : starts;
}

/** A click in the sorter; false when it was not on a bar. In the field for its name it does nothing else. With a key held the pages are added to those picked. */
export function sectionClick(ed: EditorInstance, e: MouseEvent): boolean {
	if (inRename(ed, e.target)) return true;
	const first = barPage(ed, e.target);
	if (first === undefined) return false;
	if (e.ctrlKey && onMac(ed)) return true; // the right mouse button
	if (!keyHeld(e)) clearPicked(ed);
	addPicked(ed, sectionPages(ed.deck.pages, first), keyHeld(e));
	return true;
}

/** The pages a drag of the section that starts on page `first` moves. Others that are picked are let go of. */
export function draggedSection(ed: EditorInstance, first: string): string[] {
	const ids = sectionPages(ed.deck.pages, first);
	const { picked } = ed.pagesState.sorter;
	if (picked.size !== ids.length || ids.some((id) => !picked.has(id))) clearPicked(ed);
	return ids;
}

/** Shows that the section of `drag` is held, or with null that none is: its bar, and the pointer. */
export function dimSection(ed: EditorInstance, drag: PageDrag | null): void {
	const list = ed.layout.pages;
	list.classList.toggle("dje-section-held", drag?.section === true);
	for (const bar of Array.from(list.querySelectorAll(BAR))) bar.classList.toggle("dje-dragging", drag?.section === true && firstOf(bar) === drag.id);
}

/** What stands beside the pointer: the name, which may be cut short, and the number of pages, which never is. */
export function sectionLabel(ed: EditorInstance, drag: PageDrag): HTMLElement[] {
	const name = ed.deck.pages.find((p) => p.id === drag.id)?.section ?? "";
	const count = ed.t(drag.ids.length === 1 ? "・{0} 頁\u0004one" : "・{0} 頁", drag.ids.length);
	return [h(ed.doc, "span", { cls: "dje-drag-name", text: name }), h(ed.doc, "span", { cls: "dje-drag-pages", text: count })];
}
