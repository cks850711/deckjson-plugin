/* The notes of the bar under the canvas, kept to one line (K67). Shown in full they made the bar grow, and
 * the canvas above it shrink, with every note that came. The bar holds a button with the number of notes and,
 * after it, each note in a few words (K89) with the whole of it in the tooltip; the button opens a panel over
 * the bottom of the canvas where every note is read in full.
 *
 * Which of the few words there is room for is up to editor.css: the row wraps and is one row high, so a note
 * that does not fit goes to a row that is not seen, whole. The browser scrolls to it when the keyboard gets
 * there, and it is scrolled back here when the focus leaves.
 *
 * The notes themselves are made by link-bar.ts, break-hint.ts and overflow-hint.ts, which say their few words
 * with setShortNote() and call updateNotesBar() after one of them came or went. */
import { h, setWarningText } from "./dom";
import type { EditorInstance } from "./instance";

/** The `data-role` of each note in the panel, in the order they are in there. */
const NOTE_ROLES = ["link-bar", "font-warn", "break-hint", "overflow-hint"] as const;
export type NoteRole = (typeof NOTE_ROLES)[number];

interface NotesState {
	toggle: HTMLButtonElement;
	count: HTMLElement;
	arrow: HTMLElement;
	shorts: ReadonlyMap<NoteRole, HTMLButtonElement>;
	open: boolean;
}

const states = new WeakMap<EditorInstance, NotesState>();

/** Shows the number of notes and the few words of each, and closes the panel when none is left. */
export function updateNotesBar(ed: EditorInstance): void {
	const st = states.get(ed);
	if (!st) return;
	const there = new Set(Array.from(ed.layout.notes.children).filter((c) => !(c as HTMLElement).hidden).map((c) => (c as HTMLElement).dataset.role));
	const n = NOTE_ROLES.filter((r) => there.has(r)).length;
	if (!n) st.open = false;
	st.toggle.hidden = !n;
	st.count.textContent = String(n);
	st.arrow.textContent = st.open ? "▾" : "▴";
	st.toggle.setAttribute("aria-expanded", String(st.open));
	st.toggle.title = ed.t(st.open ? "收起提醒" : "展開看全部提醒，會蓋在畫布下緣，不會擠到畫布");
	for (const [r, short] of st.shorts) {
		short.hidden = !there.has(r);
		/* The panel or a note that is gone takes the few words away: the focus must not fall to nothing. */
		if ((st.open || short.hidden) && ed.viewDoc.activeElement === short) st.toggle.focus({ preventScroll: true });
	}
	ed.layout.notes.classList.toggle("dje-notes-open", st.open);
}

/** Says a note in a few words in the bar. `whole` is the node of the panel that has all of it and, in its title,
 *  the advice. `room` is the longest the words will get: the note takes that width from the start, so that a press
 *  on it never makes it too wide to stay. */
export function setShortNote(ed: EditorInstance, role: NoteRole, words: string, whole: HTMLElement, room = ""): void {
	const short = states.get(ed)?.shorts.get(role);
	if (!short) return;
	setWarningText(ed.doc, short, words);
	short.title = [whole.textContent, whole.title].filter((s) => s).join("\n");
	short.dataset.room = room;
	whole.id = `${ed.idPrefix}-note-${role}`;
	short.setAttribute("aria-describedby", whole.id);
}

/** What a press on the few words of a note does. */
export function onShortNote(ed: EditorInstance, role: NoteRole, press: () => void): void {
	const short = states.get(ed)?.shorts.get(role);
	if (short) ed.listen(short, "click", press);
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
	const shorts = new Map(NOTE_ROLES.map((r) => [r, h(d, "button", { cls: "dje-note-short", attrs: { type: "button", hidden: "", "data-note": r } })]));
	const row = h(d, "div", { cls: "dje-notes-short", role: "notes-short" }, [...shorts.values()]);
	ed.layout.notes.before(toggle);
	ed.layout.notes.after(row);
	const st: NotesState = { toggle, count, arrow, shorts, open: false };
	states.set(ed, st);
	ed.listen(toggle, "click", () => {
		st.open = !st.open;
		updateNotesBar(ed);
	});
	ed.listen(row, "focusout", () => {
		row.scrollTop = 0;
	});
}

export function destroyNotesBar(ed: EditorInstance): void {
	states.delete(ed);
}
