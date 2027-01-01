/* The slide show (P01): the slides one at a time over the whole screen, from the open page on. The keys and the
 * pointer are here, what is drawn is in present-stage.ts, the order of the pages in core/model/show.ts.
 *
 * It lies in the body of the window the editor is in, not inside the editor: a tab of the program around it can be
 * smaller than the window and cut off what is inside. The full screen is asked for; refused, the show covers the window.
 *
 * Nothing in the deck may change meanwhile. What is under way on the slide is ended before (as for the slide sorter),
 * nothing stays selected, the editor is inert, and every key ends here: the shell hands them over before its own
 * shortcuts see them (`services.holdKeys`), and those that come anyway are caught on the show itself. */
import { deadLink, firstShown, lastShown, linkTarget, nextShown, previousShown, showTransition } from "../core/model/show";
import type { Link } from "../core/model/types";
import { applyTyped } from "./chart-json";
import { geomOpen } from "./geom-state";
import type { EditorInstance } from "./instance";
import { focusPages, showPage } from "./page-keys";
import { deadLinkLine } from "./present-note";
import { PresentStage } from "./present-stage";
import { isNode } from "./realm";
import { dialogOpen, endWork } from "./sorter";
import { sorterOpen } from "./sorter-state";
import { drop, later, type Timer } from "./timers";
import { tryTyped, typedAtRisk } from "./typed-field";

interface Show {
	readonly stage: PresentStage;
	readonly doc: Document;
	/** The page that is shown, or was before the black page at the end. */
	index: number;
	/** The black page after the last one is shown. */
	over: boolean;
	/** A key went down since the show began; before that, a repeating one is the key that opened it. */
	fresh: boolean;
	/** The full screen was given. */
	full: boolean;
	focus: Timer | null;
	/** Brings windows of the editor back that hold something typed. */
	readonly held: readonly (() => void)[];
	/** Gives the keys back to the shell. */
	release: () => void;
}

const shows = new WeakMap<EditorInstance, Show>();

const NEXT = new Set(["ArrowRight", "ArrowDown", " ", "PageDown", "Enter"]);
const BACK = new Set(["ArrowLeft", "ArrowUp", "PageUp", "Backspace"]);
const MODIFIERS = new Set(["Shift", "Control", "Alt", "Meta", "CapsLock", "Fn"]);

/** Quit, hide and minimize on a Mac: the system's own, and nothing in the program sees them. */
const systemKey = (e: KeyboardEvent): boolean => e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey && /^[qhm]$/i.test(e.key);

function go(ed: EditorInstance, s: Show, to: number | null): void {
	if (to === null || (to === s.index && !s.over)) return;
	const win = s.doc.defaultView;
	const calm = win?.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
	const move = s.over || calm ? null : showTransition(ed.deck.pages, s.index, to);
	s.index = to;
	s.over = false;
	s.stage.show(to, move);
}

/** One page on; after the last one the black page, and from there out of the show. */
function forward(ed: EditorInstance, s: Show): void {
	if (s.over) return void endPresent(ed);
	const next = nextShown(ed.deck.pages, s.index);
	if (next !== null) return go(ed, s, next);
	s.over = true;
	s.stage.showEnd();
}

const back = (ed: EditorInstance, s: Show): void => go(ed, s, s.over ? s.index : previousShown(ed.deck.pages, s.index));

function press(ed: EditorInstance, s: Show, e: KeyboardEvent): void {
	if (MODIFIERS.has(e.key)) return;
	if (!e.repeat) s.fresh = true;
	else if (!s.fresh || s.over) return; // a key that is held neither opens and turns, nor ends and leaves
	if (e.key === "Escape") return void endPresent(ed);
	if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
	const { pages } = ed.deck;
	if (BACK.has(e.key)) back(ed, s);
	else if (e.key === "Home") go(ed, s, firstShown(pages));
	else if (e.key === "End") go(ed, s, lastShown(pages));
	else if (NEXT.has(e.key) || s.over) forward(ed, s);
}

/** A key while the show is on: whether it was used, which is every key but the system's. Null without a show. */
export function presentKey(ed: EditorInstance, e: KeyboardEvent): boolean | null {
	const s = shows.get(ed);
	if (!s) return null;
	if (systemKey(e)) return false;
	/* The shell had it already, and the page gets it too. */
	if (!e.defaultPrevented) {
		e.preventDefault();
		press(ed, s, e);
	}
	return true;
}

function follow(ed: EditorInstance, s: Show, link: Link): void {
	const to = linkTarget(link, ed.deck.pages.length);
	if (!to) return s.stage.note.say(deadLinkLine(ed.t, deadLink(link), link));
	if (!("url" in to)) return go(ed, s, to.page);
	s.stage.note.clear();
	try {
		if (ed.services.openLink) return ed.services.openLink(to.url);
	} catch {
		/* An address the window will not take. */
	}
	s.stage.note.say(deadLinkLine(ed.t, "address", link));
}

/** Listeners on the show's own area; they go with it. */
function listen(ed: EditorInstance, s: Show): void {
	const { area } = s.stage;
	area.addEventListener("keydown", (e) => void presentKey(ed, e));
	let single = false;
	area.addEventListener("click", (e) => {
		if (e.button !== 0) return;
		/* The second press of a double-click on the button that opened the show. */
		if (!single && e.detail > 1) return;
		single = true;
		const link = s.over ? null : s.stage.linkAt(isNode(e.target) ? e.target : null);
		if (link) follow(ed, s, link);
		else forward(ed, s);
	});
	/* No menu, and nothing is dropped into the program behind the show or pasted there. */
	for (const type of ["contextmenu", "dragstart", "dragover", "drop", "paste", "cut"]) {
		area.addEventListener(type, (e) => {
			e.preventDefault();
			e.stopPropagation();
		});
	}
	/* The browser leaves the full screen on Escape by itself, and may keep the key. */
	area.addEventListener("fullscreenchange", () => {
		if (s.doc.fullscreenElement === area) s.full = true;
		else if (s.full) endPresent(ed);
	});
	/* A list of commands that was used to start the show gives the focus back to where it was. */
	area.addEventListener("focusout", () => {
		const win = s.doc.defaultView;
		drop(s.focus);
		if (win && shows.get(ed) === s) s.focus = later(win, () => {
			if (s.doc.hasFocus() && !area.contains(s.doc.activeElement)) area.focus({ preventScroll: true });
		}, 0);
	});
}

async function fullScreen(s: Show): Promise<void> {
	const { area } = s.stage;
	try {
		if ("requestFullscreen" in area) await area.requestFullscreen();
	} catch {
		/* Refused: the show covers the window as it is. */
	}
}

/** The button takes no focus while something is typed in a field: leaving the field would give up what the deck does
 *  not take, before present() could say so. */
export function holdTyped(ed: EditorInstance, button: HTMLElement): void {
	ed.listen(button, "pointerdown", (e) => {
		if (typedAtRisk(ed)) e.preventDefault();
	});
}

/** Whether nothing typed would be lost by a show: it is written, or comes back afterwards (endWork). Else the person is
 *  told why there is no show, and the text stays where it is. */
function typedSafe(ed: EditorInstance): boolean {
	if (tryTyped(ed)) return applyTyped(ed);
	ed.services.notify?.(ed.t("沒有開始放映：有一格輸入的內容不能用，請先改好"));
	return false;
}

/** Starts the show on the open page. False when it cannot: it is on already, or something is open whose content is not
 *  in the deck yet and cannot be put there (the shape editor, a dialog, a text that is not finished). */
export function present(ed: EditorInstance): boolean {
	const doc = ed.viewDoc;
	const win = doc.defaultView;
	if (!win || ed.isDestroyed() || shows.has(ed) || dialogOpen(ed)) return false;
	if (geomOpen(ed)) {
		ed.services.notify?.(ed.t("圖形編輯器開著時不能用，請先按「確定」或「取消」"));
		return false;
	}
	if (!typedSafe(ed)) return false;
	const { held, redraw } = endWork(ed);
	const stage = new PresentStage(win, ed.deck, { idPrefix: `${ed.idPrefix}-show`, lang: ed.envLang, defaults: ed.defaults }, { name: ed.t("放映"), end: ed.t("放映結束，按任意鍵離開") });
	const s: Show = { stage, doc, index: ed.pageIndex(), over: false, fresh: false, full: false, focus: null, held, release: () => undefined };
	shows.set(ed, s);
	if (redraw) void ed.render();
	listen(ed, s);
	ed.root.toggleAttribute("inert", true);
	doc.body.appendChild(stage.area);
	stage.fit();
	stage.area.focus({ preventScroll: true });
	s.release = ed.services.holdKeys?.((e) => presentKey(ed, e) ?? false) ?? s.release;
	void fullScreen(s);
	stage.show(s.index, null);
	return true;
}

/** Ends the show; the editor is on the page that was seen last and has the focus. False when there was none. */
export function endPresent(ed: EditorInstance): boolean {
	const s = shows.get(ed);
	if (!s) return false;
	shows.delete(ed);
	drop(s.focus);
	s.release();
	if (s.doc.fullscreenElement === s.stage.area) s.doc.exitFullscreen().catch(() => undefined);
	s.stage.remove();
	ed.root.toggleAttribute("inert", false);
	if (ed.isDestroyed()) return true;
	const id = ed.deck.pages[s.index]?.id;
	if (id !== undefined && id !== ed.pageId) showPage(ed, id, sorterOpen(ed));
	for (const bring of s.held) bring();
	if (sorterOpen(ed)) focusPages(ed);
	else ed.focusEditor();
	return true;
}
