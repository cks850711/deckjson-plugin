/* What the slide sorter (K94) keeps, and its button. Apart from sorter.ts, which opens and closes it, because many
 * files only have to know whether it is open. */
import type { EditorInstance } from "./instance";
import { geomOpen } from "./geom-state";
import type { Timer } from "./timers";

/** The second press of a double-click comes within this time after the first. */
export const DOUBLE_CLICK_MS = 500;

/** Widths of a thumbnail: in the list, whose column is 150 px wide, minus its border, padding and a scrollbar; and in
 *  the sorter. */
const LIST_THUMB_W = 112;
const SORTER_THUMB_W = 220;

export interface SorterState {
	open: boolean;
	button: HTMLButtonElement | null;
	/** The last press became a drag, whatever came of it: the click and the double-click it ends with open no page. */
	dragged: boolean;
	/** The page the last press was on, and when: the next one may be the second of a double-click. */
	press: { id: string; t: number };
	/** A page was clicked and is brought into sight when no second click can follow any more (page-keys.ts). */
	reveal: Timer | null;
	/** Windows with something typed that is not in the deck, taken away while the sorter is open; each call brings one back. */
	held: (() => void)[];
	/** The pages picked to be moved together (sorter-pick.ts); empty when there is only the marked one. */
	picked: Set<string>;
	/** The page Shift+click counts from: the last one clicked with Cmd/Ctrl. Null: the marked page. */
	anchor: string | null;
	/** Draws the page list now, without waiting for the slide. */
	draw: () => void;
}

export const newSorterState = (): SorterState => ({ open: false, button: null, dragged: false, press: { id: "", t: 0 }, reveal: null, held: [], picked: new Set(), anchor: null, draw: () => undefined });

export const sorterOpen = (ed: EditorInstance): boolean => ed.pagesState.sorter.open;

export const thumbWidth = (ed: EditorInstance): number => (sorterOpen(ed) ? SORTER_THUMB_W : LIST_THUMB_W);

/** Text and state of the button. While the shape editor is open the sorter cannot be: what is drawn there and not
 *  confirmed with OK would be out of sight. */
export function syncSorterButton(ed: EditorInstance): void {
	const { open, button } = ed.pagesState.sorter;
	if (!button) return;
	const blocked = !open && geomOpen(ed);
	button.textContent = ed.t(open ? "回到投影片" : "光桌");
	button.title = ed.t(open ? "回到投影片，打開框起來的那一頁（Enter 或 Esc）" : blocked ? "圖形編輯器開著時不能用，請先按「確定」或「取消」" : "光桌：把全部頁面攤開來看，拖曳換順序，雙擊打開那一頁");
	button.setAttribute("aria-pressed", String(open));
	button.disabled = blocked;
}
