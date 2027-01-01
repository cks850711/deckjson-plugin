/* The pop-up menu of an editor (K78): building it, placing it, its keys, and everything that closes it. What is in
 * it and what it is opened for is context-menu.ts.
 *
 * The editor draws the menu itself instead of asking the shell for the host's: there is one behaviour to test, it is
 * the same wherever the editor runs, and Escape and the arrows stay with the editor.
 *
 * The menu holds the focus while it is open. That is how it learns of a press outside the editor, of another tab or
 * of another window without a listener on the document: the focus leaves it. Keys reach it on two ways, from the
 * shell through handleKey() and, those the shell does not claim, from the page; a key is used only once. */
import { menuPlace, type Place } from "../core/model/layers";
import { h } from "./dom";
import type { EditorInstance } from "./instance";
import { focusPages } from "./page-keys";
import { frameOf } from "./panel-drag";
import { isElement, isNode } from "./realm";
import { sorterOpen } from "./sorter-state";

export interface MenuCommand {
	role: string;
	label: string;
	/** The shortcut as shown, when there is one. */
	keys?: string;
	disabled: boolean;
	run(): void;
}

interface OpenMenu {
	node: HTMLElement;
	/** The commands that are not grey, by their row. */
	live: Map<HTMLElement, MenuCommand>;
	/** What it was opened for; when that changes the menu closes. */
	for: string;
}

const menus = new WeakMap<EditorInstance, OpenMenu>();

/** In the slide sorter also what its menu says of the pages (G03). */
const subject = (ed: EditorInstance): string =>
	JSON.stringify([ed.pageId, ed.masterEdit, ed.selIds, ...(sorterOpen(ed) ? [[...ed.pagesState.sorter.picked], ed.deck.pages.map((p) => [p.id, p.skip, p.section])] : [])]);

/** Closes the menu; false when none is open. The editor, or the list of the slide sorter, gets the focus back if the
 *  menu had it. */
export function closeMenu(ed: EditorInstance): boolean {
	const m = menus.get(ed);
	if (!m) return false;
	const had = m.node.contains(ed.viewDoc.activeElement);
	menus.delete(ed); // first: taking the node out can send the focusout that closes it
	m.node.remove();
	if (!had || ed.isDestroyed()) return true;
	if (sorterOpen(ed)) focusPages(ed);
	else ed.focusEditor();
	return true;
}

/** Closes a menu whose page or selection is not the one it was opened for. Called whenever the selection is drawn. */
export function closeStaleMenu(ed: EditorInstance): void {
	const m = menus.get(ed);
	if (m && m.for !== subject(ed)) closeMenu(ed);
}

const inMenu = (ed: EditorInstance, target: EventTarget | null): boolean => isNode(target) && !!menus.get(ed)?.node.contains(target);

function run(ed: EditorInstance, row: Element | null): void {
	const command = row ? menus.get(ed)?.live.get(row as HTMLElement) : undefined;
	if (!command) return;
	closeMenu(ed);
	command.run();
}

/** Marks the command `step` further on, around the ends; from none marked, the first or the last one. */
function move(ed: EditorInstance, m: OpenMenu, step: 1 | -1, fromEnd = false): void {
	const rows = [...m.live.keys()];
	const at = fromEnd ? -1 : rows.findIndex((r) => r === ed.viewDoc.activeElement);
	const next = at < 0 ? (step > 0 ? 0 : rows.length - 1) : (at + step + rows.length) % rows.length;
	rows[next]?.focus({ preventScroll: true });
}

/** A key while the menu is open; returns whether the menu used it. A key it has no use for closes it and goes on. */
export function menuKey(ed: EditorInstance, e: KeyboardEvent): boolean {
	const m = menus.get(ed);
	if (!m) return false;
	if (e.defaultPrevented) return true;
	if (/^(Shift|Control|Alt|Meta|CapsLock)$/.test(e.key)) return false;
	if (e.metaKey || e.ctrlKey || e.altKey) {
		/* Mod+C is sent to the node in focus after this: it has to be the editor's by then. */
		closeMenu(ed);
		return false;
	}
	switch (e.key) {
		case "ArrowDown": move(ed, m, 1); break;
		case "ArrowUp": move(ed, m, -1); break;
		case "Home": move(ed, m, 1, true); break;
		case "End": move(ed, m, -1, true); break;
		case "Enter":
		case " ": run(ed, ed.viewDoc.activeElement); break;
		case "Escape":
		case "Tab": closeMenu(ed); break;
		default:
			closeMenu(ed);
			return false;
	}
	e.preventDefault();
	return true;
}

function buildRow(ed: EditorInstance, c: MenuCommand): HTMLElement {
	const label = h(ed.doc, "span", { text: c.label });
	const keys = c.keys === undefined ? [] : [h(ed.doc, "span", { cls: "dje-menu-keys", text: c.keys })];
	return h(ed.doc, "div", { cls: "dje-menu-row", role: c.role, attrs: { role: "menuitem", tabindex: "-1", ...(c.disabled ? { "aria-disabled": "true" } : {}) } }, [label, ...keys]);
}

/** Opens a menu with its corner at `at` (a position in the window). `groups` have a line between them. */
export function openMenu(ed: EditorInstance, label: string, groups: readonly (readonly MenuCommand[])[], at: Place): void {
	closeMenu(ed);
	const live = new Map<HTMLElement, MenuCommand>();
	const node = h(ed.doc, "div", { cls: "dje-menu", role: "context-menu", attrs: { role: "menu", tabindex: "-1", "aria-label": label } });
	groups.forEach((group, i) => {
		if (i) node.appendChild(h(ed.doc, "div", { cls: "dje-menu-line", attrs: { role: "separator" } }));
		for (const c of group) {
			const row = buildRow(ed, c);
			if (!c.disabled) live.set(row, c);
			node.appendChild(row);
		}
	});
	const rowOf = (e: Event): HTMLElement | null => (isElement(e.target) ? e.target.closest<HTMLElement>('[role="menuitem"]') : null);
	node.addEventListener("click", (e) => run(ed, rowOf(e)));
	/* One mark for the mouse and the keys: the row in focus. Over a grey row or a line nothing is marked. */
	node.addEventListener("pointerover", (e) => {
		const row = rowOf(e);
		(row && live.has(row) ? row : node).focus({ preventScroll: true });
	});
	node.addEventListener("keydown", (e) => {
		if (menuKey(ed, e)) e.stopPropagation();
	});
	node.addEventListener("focusout", (e) => {
		if (!inMenu(ed, e.relatedTarget)) closeMenu(ed);
	});
	node.addEventListener("contextmenu", (e) => {
		e.preventDefault();
		e.stopPropagation();
	});
	ed.root.appendChild(node);
	menus.set(ed, { node, live, for: subject(ed) });
	const frame = frameOf(ed, ed.root);
	const size = node.getBoundingClientRect();
	const place = menuPlace({ left: at.left - frame.left, top: at.top - frame.top }, { w: size.width, h: size.height }, frame);
	node.style.left = `${String(place.left)}px`;
	node.style.top = `${String(place.top)}px`;
	node.focus({ preventScroll: true });
}

/** A press or the wheel anywhere else in the editor closes the menu, and so does scrolling the canvas. */
export function attachMenuClosing(ed: EditorInstance): void {
	const outside = (e: Event): void => {
		if (!inMenu(ed, e.target)) closeMenu(ed);
	};
	ed.listen(ed.root, "pointerdown", outside, true);
	ed.listen(ed.root, "wheel", outside, { capture: true, passive: true });
	/* The slide under the slide sorter may scroll when another page is marked: the menu is not for it then. */
	ed.listen(ed.layout.scroll, "scroll", () => {
		if (!sorterOpen(ed)) closeMenu(ed);
	});
}
