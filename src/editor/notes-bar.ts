/* The notes of the bar under the canvas, kept to one line (K67). Shown in full they made the bar grow, and
 * the canvas above it shrink, with every note that came. The bar now holds the first note, cut to the room
 * there is, behind a button with the number of notes; the button opens a panel over the bottom of the canvas
 * where each note is read in full. The panel is the same box as in the bar (editor.css places it by the
 * class), so a note works the same in both.
 *
 * The notes themselves are made by link-bar.ts, break-hint.ts and overflow-hint.ts, which call
 * updateNotesBar() after one of them came or went. */
import { h } from "./dom";
import type { EditorInstance } from "./instance";

const NOTE_ROLES: ReadonlySet<string> = new Set(["link-bar", "font-warn", "break-hint", "overflow-hint"]);

interface NotesState {
	toggle: HTMLButtonElement;
	count: HTMLElement;
	arrow: HTMLElement;
	open: boolean;
}

const states = new WeakMap<EditorInstance, NotesState>();

/** Shows the number of notes, and closes the panel when none is left. */
export function updateNotesBar(ed: EditorInstance): void {
	const st = states.get(ed);
	if (!st) return;
	const n = Array.from(ed.layout.notes.children).filter((c) => NOTE_ROLES.has((c as HTMLElement).dataset.role ?? "") && !(c as HTMLElement).hidden).length;
	if (!n) st.open = false;
	st.toggle.hidden = !n;
	st.count.textContent = String(n);
	st.arrow.textContent = st.open ? "▾" : "▴";
	st.toggle.setAttribute("aria-expanded", String(st.open));
	const title = ed.t(st.open ? "收起提醒" : "展開看全部提醒，會蓋在畫布下緣，不會擠到畫布");
	st.toggle.title = title;
	ed.layout.notes.classList.toggle("dje-notes-open", st.open);
}

/** Opens the panel (the View button of the link reminder needs its list to be seen). */
export function openNotes(ed: EditorInstance): void {
	const st = states.get(ed);
	if (!st) return;
	st.open = true;
	updateNotesBar(ed);
}

export const notesOpen = (ed: EditorInstance): boolean => states.get(ed)?.open ?? false;

export function attachNotesBar(ed: EditorInstance): void {
	const d = ed.doc;
	const label = h(d, "span", { cls: "dje-notes-label", text: ed.t("提醒") });
	const count = h(d, "span", { role: "notes-count" });
	const arrow = h(d, "span", { attrs: { "aria-hidden": "true" } });
	const toggle = h(d, "button", { cls: "dje-vb dje-notes-toggle", role: "notes-toggle", attrs: { type: "button", hidden: "", "aria-expanded": "false" } }, [label, count, arrow]);
	ed.layout.notes.before(toggle);
	const st: NotesState = { toggle, count, arrow, open: false };
	states.set(ed, st);
	ed.listen(toggle, "click", () => {
		st.open = !st.open;
		updateNotesBar(ed);
	});
}

export function destroyNotesBar(ed: EditorInstance): void {
	states.delete(ed);
}
