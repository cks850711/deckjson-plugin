/* The right mouse button in the slide sorter (G03). On a page: show or hide it in the slide show, start a section on it
 * or end the one that starts there. On the bar of a section: rename it, show or hide all its pages, end it. The menu
 * itself is the one of the slide (menu-box.ts), and every command does what its control in the page panel does.
 *
 * A press on a page that is not picked marks it and lets go of the others, as a click does; on a picked one the menu
 * is for all that are picked. Beside the pages, and in the page list, there is no menu. */
import { endSection, setPageFlag, startSection } from "../core/model/page-props";
import { sectionPages } from "../core/model/sections";
import type { Page } from "../core/model/types";
import type { EditorInstance } from "./instance";
import { closeMenu, openMenu, type MenuCommand } from "./menu-box";
import { endPageDrag } from "./page-drag";
import { dropReveal, showPage } from "./page-keys";
import { isElement } from "./realm";
import { chosen, clearPicked } from "./sorter-pick";
import { endRename, inRename, startRename } from "./sorter-rename";
import { barPage } from "./sorter-section";
import { sorterOpen } from "./sorter-state";

/** Changes the pages as one undo step. The slide under the sorter may take a second to be drawn; the list does not wait. */
function change(ed: EditorInstance, fn: (pages: Page[]) => void): void {
	ed.commitUndo();
	fn(ed.deck.pages);
	ed.pagesState.sorter.draw();
	void ed.render();
}

const indexOf = (ed: EditorInstance, id: string): number => ed.deck.pages.findIndex((p) => p.id === id);

/** Hides the pages `ids` in the slide show; when all of them are hidden, shows them. */
function skipCommand(ed: EditorInstance, role: string, ids: readonly string[], hide: string, show: string): MenuCommand {
	const pages = ed.deck.pages.filter((p) => ids.includes(p.id));
	const on = !pages.every((p) => p.skip === true);
	return {
		role,
		label: ed.t(on ? hide : show, ids.length),
		disabled: false,
		run: () => change(ed, (all) => {
			for (const p of all) if (ids.includes(p.id)) setPageFlag(p, "skip", on);
		}),
	};
}

const endCommand = (ed: EditorInstance, id: string): MenuCommand => ({ role: "menu-section-end", label: ed.t("取消這個章節"), disabled: false, run: () => change(ed, (all) => endSection(all, indexOf(ed, id))) });

/** Starts a section on page `id` with the name the page panel gives it, which can be typed over at once. */
function startHere(ed: EditorInstance, id: string): void {
	const at = indexOf(ed, id);
	const before = ed.snapshot();
	startSection(ed.deck.pages, at, ed.t("章節 {0}", at + 1));
	ed.commitUndo(before);
	void ed.render();
	startRename(ed, id, before);
}

function pageCommands(ed: EditorInstance, ids: readonly string[]): MenuCommand[][] {
	const [id] = ids;
	if (id === undefined) return [];
	const several = ids.length > 1;
	const skip = several ? skipCommand(ed, "menu-skip", ids, "不放映這 {0} 頁", "恢復放映這 {0} 頁") : skipCommand(ed, "menu-skip", ids, "不放映\u0004menu", "恢復放映");
	if (!several && ed.deck.pages[indexOf(ed, id)]?.section) return [[skip], [endCommand(ed, id)]];
	return [[skip], [{ role: "menu-section-start", label: ed.t(several ? "從這頁開始新章節（一次只能選一頁）" : "從這頁開始新章節"), disabled: several, run: () => startHere(ed, id) }]];
}

function sectionCommands(ed: EditorInstance, first: string): MenuCommand[][] {
	return [
		[{ role: "menu-section-rename", label: ed.t("重新命名"), disabled: false, run: () => startRename(ed, first) }],
		[skipCommand(ed, "menu-section-skip", sectionPages(ed.deck.pages, first), "不放映這一章", "恢復放映這一章")],
		[endCommand(ed, first)],
	];
}

/** Marks page `id` unless it is picked. It is not scrolled into sight: the menu is at the place that was pressed. */
function pressed(ed: EditorInstance, id: string): void {
	if (ed.pagesState.sorter.picked.has(id)) return;
	clearPicked(ed);
	if (id !== ed.pageId) showPage(ed, id);
	dropReveal(ed);
}

function onContextMenu(ed: EditorInstance, e: MouseEvent): void {
	if (!sorterOpen(ed) || inRename(ed, e.target)) return;
	e.preventDefault();
	if (ed.pagesState.drag?.started) return;
	endPageDrag(ed); // one that is only pressed for: a long press on a touch screen
	const first = barPage(ed, e.target);
	const id = first ?? (isElement(e.target) ? e.target.closest<HTMLElement>('[data-role="page-item"]')?.dataset.pageId : undefined);
	endRename(ed); // after that: it puts another bar in the place of the one pressed
	if (id === undefined || indexOf(ed, id) < 0) return;
	if (first === undefined) pressed(ed, id);
	const commands = first === undefined ? pageCommands(ed, chosen(ed)) : sectionCommands(ed, first);
	openMenu(ed, ed.t(first === undefined ? "頁面的指令" : "章節的指令"), commands, { left: e.clientX, top: e.clientY });
}

export function attachSorterMenu(ed: EditorInstance): void {
	ed.listen(ed.layout.pages, "contextmenu", (e) => onContextMenu(ed, e));
	ed.listen(ed.layout.pages, "scroll", () => void closeMenu(ed));
}
