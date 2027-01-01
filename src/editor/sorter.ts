/* The slide sorter (K94): all pages at once, in rows. It is the page list itself, spread over the whole area under the
 * toolbar with larger thumbnails, so a page looks the same in both and is drawn once. The slide stays where it is
 * underneath, with its zoom and scroll position. A press marks a page, a double-click or Enter opens it, the arrows go
 * from page to page, Escape goes back; dragging changes the order (K95, page-drag.ts and sorter-drag.ts), of several
 * pages too when they are picked (G01, sorter-pick.ts), and of a whole section by its bar (G02, sorter-section.ts). The right button has a menu (G03, sorter-menu.ts).
 *
 * The slide, the bar under it and the property panel are covered, and nothing may change a page nobody can see. So
 * the way in puts everything down that was under way there; while it is open nothing is selected, those parts take
 * no focus and get no events, the toolbar keeps only undo, redo, save and help, and what goes to the editor as a
 * whole (paste, cut, a dropped picture, the keys) is stopped here. */
import { gridStep, type ArrowKey } from "../core/model/page-grid";
import { hideChart } from "./chart-modal";
import { cropId, endCrop } from "./crop";
import { deckSettingsOpen } from "./deck-settings";
import { closeGallery } from "./gallery";
import { geomOpen } from "./geom-state";
import { helpOpen } from "./help/panel";
import { hasFiles } from "./images";
import type { EditorInstance } from "./instance";
import { jsonViewOpen } from "./json-view";
import { toggleLayers } from "./layers";
import { endRowDrag } from "./layers-drag";
import { closeMenu } from "./menu-box";
import { endPageDrag } from "./page-drag";
import { hidePageJson } from "./page-json";
import { dropReveal, focusPages, revealPage, showPage } from "./page-keys";
import { sizeThumb } from "./page-thumbs";
import { cancelPainter } from "./painter";
import { closePalette } from "./props";
import { isElement, isNode } from "./realm";
import { snapshotOpen } from "./snapshot";
import { gridPages } from "./sorter-drag";
import { clearPicked, keyHeld, pickAllKey } from "./sorter-pick";
import { endRename, inRename, renameKey } from "./sorter-rename";
import { sorterOpen, syncSorterButton, thumbWidth } from "./sorter-state";
import { templatesOpen } from "./templates";
import { commitTextEdit } from "./text-edit";
import { videoOpen } from "./video";

/** The toolbar buttons that work in the sorter. */
const KEEP = new Set(["tb-undo", "tb-redo", "tb-save", "help-open"]);

/** What the parts that are covered are told nothing of. */
const EVENTS = ["pointerdown", "pointermove", "pointerup", "mousedown", "click", "dblclick", "contextmenu", "wheel", "beforeinput", "input", "change"] as const;

/** A dialog over the whole window. The button is under it; Tab gets there all the same, and what is typed in the
 *  dialog must not be lost by that. */
export const dialogOpen = (ed: EditorInstance): boolean => [jsonViewOpen, templatesOpen, snapshotOpen, videoOpen, deckSettingsOpen, helpOpen].some((open) => open(ed));

/** Shows the page list as the state says: as the list or spread out. */
function show(ed: EditorInstance): void {
	const { main, pages, stagecol, props, toolbar } = ed.layout;
	const { open, draw } = ed.pagesState.sorter;
	/* The column is wider than usual when a page has a long name. */
	if (open) main.style.setProperty("--dje-column", `${pages.parentElement?.getBoundingClientRect().width || 150}px`);
	main.classList.toggle("dje-sorting", open);
	for (const part of [stagecol, props]) part.toggleAttribute("inert", open);
	for (const b of Array.from(toolbar.querySelectorAll<HTMLButtonElement>("button[data-role]"))) if (!KEEP.has(b.dataset.role ?? "")) b.disabled = open;
	for (const { thumb } of ed.pagesState.nodes.values()) sizeThumb(thumb, ed.deck.stage, thumbWidth(ed));
	syncSorterButton(ed);
	draw();
	revealPage(ed);
	focusPages(ed);
}

/** Ends what is under way on the slide before something covers it (the sorter, a slide show): text and fields that are
 *  being typed in go into the deck, nothing stays selected, and the windows over the slide are taken away. `held` brings
 *  those back that have something typed that is not in the deck; `redraw`: the slide has to be drawn again. */
export function endWork(ed: EditorInstance): { held: (() => void)[]; redraw: boolean } {
	endPageDrag(ed);
	endRename(ed);
	const redraw = ed.editing !== null || ed.masterEdit || ed.drag !== null || cropId(ed) !== null;
	commitTextEdit(ed, false); // and what is typed in a field
	endCrop(ed, false);
	if (ed.masterEdit) ed.setMasterEdit(false, false);
	ed.drag = null;
	closeMenu(ed);
	closeGallery(ed);
	closePalette(ed);
	cancelPainter(ed);
	endRowDrag(ed);
	const held = [hideChart(ed), hidePageJson(ed)].filter((back) => back !== null);
	ed.setSelection([]);
	return { held, redraw };
}

export function openSorter(ed: EditorInstance): void {
	const st = ed.pagesState.sorter;
	if (st.open || ed.isDestroyed() || geomOpen(ed) || dialogOpen(ed)) return;
	const { held, redraw } = endWork(ed);
	st.held = held;
	if (ed.layersState.panel?.hidden === false) toggleLayers(ed);
	/* Before the panel is covered: the field that is left still tells it. */
	focusPages(ed);
	st.open = true;
	show(ed);
	if (redraw) void ed.render();
}

/** Back to the slide, with the page that is marked. False when the sorter was not open. */
export function closeSorter(ed: EditorInstance): boolean {
	const st = ed.pagesState.sorter;
	if (!st.open) return false;
	endPageDrag(ed);
	endRename(ed);
	closeMenu(ed);
	st.open = false;
	st.dragged = false;
	clearPicked(ed);
	show(ed);
	for (const back of st.held.splice(0)) back();
	return true;
}

/** Undo and redo bring the selection back too, and a slide with a chart takes a second to be drawn: the order of the
 *  pages is shown at once, and nothing gets selected under the sorter. */
export function syncSorter(ed: EditorInstance): void {
	if (!sorterOpen(ed)) return;
	ed.cellSel = null;
	ed.selIds = [];
	ed.pagesState.sorter.draw();
}

function arrow(ed: EditorInstance, key: ArrowKey): void {
	if (ed.pagesState.drag?.started) return;
	clearPicked(ed);
	const at = ed.pageIndex();
	const next = ed.deck.pages[gridStep(gridPages(ed).map((p) => p.box), at, key)];
	if (next && next.id !== ed.pageId) showPage(ed, next.id, true);
}

const isArrow = (key: string): key is ArrowKey => /^Arrow(Left|Right|Up|Down)$/.test(key);

/** A key while the sorter is open: whether it was used. Null when it is for the usual handling: the sorter is not
 *  open, help is over it, or it is undo or redo. */
export function sorterKey(ed: EditorInstance, e: KeyboardEvent, field: boolean): boolean | null {
	if (!sorterOpen(ed) || helpOpen(ed)) return null;
	if (renameKey(ed, e)) return true;
	const mod = e.metaKey || e.ctrlKey;
	if (mod && e.key.toLowerCase() === "z") return null;
	if (!field && pickAllKey(ed, e)) {
		e.preventDefault();
		return true;
	}
	if (field || mod || e.altKey || e.shiftKey || e.isComposing) return false;
	/* A button that Tab went to is pressed by Enter. */
	if (e.key === "Enter" && ed.viewDoc.activeElement?.tagName === "BUTTON") return false;
	if (isArrow(e.key)) arrow(ed, e.key);
	else if (e.key === "Escape" && ed.pagesState.drag?.started) endPageDrag(ed);
	else if (e.key !== "Enter" && e.key !== "Escape") return false;
	/* The key that opened the sorter, still held, must not close it. Escape first lets go of the pages picked. */
	else if (!e.repeat && !(e.key === "Escape" && clearPicked(ed))) closeSorter(ed);
	e.preventDefault();
	return true;
}

/** Keeps from the covered parts, and from the editor as a whole, what would change a page. */
function guard(ed: EditorInstance): void {
	const covered = (t: EventTarget | null): boolean => isNode(t) && [ed.layout.stagecol, ed.layout.props, ed.pagesState.master].some((part) => part?.contains(t));
	for (const type of EVENTS) {
		ed.listen(ed.root, type, (e) => {
			if (sorterOpen(ed) && covered(e.target)) e.stopImmediatePropagation();
		}, true);
	}
	for (const type of ["cut", "paste"] as const) {
		ed.listen(ed.root, type, (e) => {
			if (!sorterOpen(ed) || inRename(ed, e.target)) return;
			e.preventDefault();
			e.stopImmediatePropagation();
		}, true);
	}
	/* Taken and refused, or the window around the editor would open the file. Other things that are dragged, such as a
	   tab of the program around it, are not the editor's. */
	for (const type of ["dragover", "drop"] as const) {
		ed.listen(ed.root, type, (e) => {
			const dt = e.dataTransfer;
			if (!sorterOpen(ed) || !dt || !(hasFiles(dt) || ed.services.draggedImage?.(e))) return;
			e.preventDefault();
			e.stopImmediatePropagation();
			dt.dropEffect = "none";
		}, true);
	}
}

/** The button, the double-click and the guard. `draw` draws the page list. */
export function attachSorter(ed: EditorInstance, draw: () => void): void {
	const st = ed.pagesState.sorter;
	st.draw = draw;
	const button = ed.doc.createElement("button");
	button.type = "button";
	button.className = "dje-sorter-item";
	button.dataset.role = "sorter-toggle";
	st.button = button;
	syncSorterButton(ed);
	ed.listen(button, "click", () => {
		if (!closeSorter(ed)) openSorter(ed);
	});
	ed.listen(ed.layout.pages, "dblclick", (e) => {
		const id = isElement(e.target) ? e.target.closest<HTMLElement>('[data-role="page-item"]')?.dataset.pageId : undefined;
		if (!st.open || st.dragged || id === undefined || keyHeld(e)) return;
		showPage(ed, id);
		closeSorter(ed);
	});
	/* The next press, or the wheel: the page that was clicked is not brought into sight under the pointer. */
	for (const type of ["pointerdown", "wheel"] as const) {
		ed.listen(ed.layout.pages, type, () => {
			dropReveal(ed);
		});
	}
	guard(ed);
}
