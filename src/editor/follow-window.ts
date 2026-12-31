/* A deck tab moved to another window (T10). Obsidian carries the editor's DOM into the new window's
 * document and nothing else: the slide's constructed stylesheets are missing there (measured in
 * 1.13.7: every box stacked at the top left corner, bold gone), the old window's ResizeObserver does
 * not report for the new one, and once the old window is closed its timers never run. The editor is
 * moved over here; nothing is drawn again, so a text being typed is left as it is. */
import { adoptSlideStyles } from "../core/render/styles";
import { flushBreakHint } from "./break-hint";
import type { EditorInstance } from "./instance";
import { closeMenu } from "./menu-box";
import { endPageDrag } from "./page-drag";
import { revealPage } from "./page-keys";
import { thumbsLeaveWindow } from "./page-thumbs";
import { endPresent } from "./present";
import { watchArea } from "./view";

/** Brings the editor into the window its root is in now; nothing happens when it has not moved. */
export function followWindow(ed: EditorInstance): void {
	const doc = ed.viewDoc;
	const win = doc.defaultView;
	if (!win || win === ed.win || ed.isDestroyed()) return;
	endPresent(ed); // it is in the window being left
	closeMenu(ed);
	endPageDrag(ed);
	/* What waits on a timer of the window being left is done now: that window may be closing. */
	thumbsLeaveWindow(ed);
	flushBreakHint(ed);
	ed.doc = doc;
	ed.win = win;
	adoptSlideStyles(ed.layout.host, win);
	watchArea(ed);
	if (ed.pagesState.sorter.reveal) revealPage(ed); // its timer is the old window's
}
