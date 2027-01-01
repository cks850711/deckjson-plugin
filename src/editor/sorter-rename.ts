/* The name of a section typed in its bar in the slide sorter (G03): after "Rename", and right after a section was
 * started. Enter keeps the name, Escape the one from before, and leaving the field in any other way keeps what is
 * typed.
 *
 * It is a field like those of the property panel (typed-field.ts), so saving, closing the tab, a slide show and undo
 * find what is typed in it. It writes to the page it was opened for, whichever page is marked by then. While it is
 * open its bar is one node, which the page list leaves where it is (pages.ts). */
import { renameSection, SECTION_MAX } from "../core/model/page-props";
import type { Snapshot } from "../core/model/history";
import { restoreInto } from "../core/model/restore-into";
import type { Deck } from "../core/model/types";
import { h } from "./dom";
import type { EditorInstance } from "./instance";
import { focusPages, revealPage } from "./page-keys";
import { isInput } from "./realm";
import { COMPOSE_ENTER_MS } from "./text-edit";
import { leaveTyped, listenTyped } from "./typed-field";

interface Rename {
	/** The page the section starts on. */
	readonly id: string;
	readonly bar: HTMLElement;
	readonly input: HTMLInputElement;
	/** The name when the field was opened. */
	readonly name: string;
	/** The undo step that started the section, and the deck it is in: the name becomes part of that step. */
	readonly started: { readonly step: Snapshot; readonly deck: Deck } | null;
	/** When an input method last finished. */
	composed: number;
	ending: boolean;
}

const renames = new WeakMap<EditorInstance, Rename>();

const sectionOf = (ed: EditorInstance, id: string): string | undefined => ed.deck.pages.find((p) => p.id === id)?.section;

/** The bar of page `id` while its name is typed in it, or null. */
export function renamedBar(ed: EditorInstance, id: string | undefined): HTMLElement | null {
	const r = renames.get(ed);
	return r && r.id === id ? r.bar : null;
}

/** Whether `target` is the field: what is pressed or pasted there is its own. */
export const inRename = (ed: EditorInstance, target: EventTarget | null): boolean => isInput(target) && renames.get(ed)?.input === target;

function close(ed: EditorInstance, r: Rename): void {
	r.ending = true;
	if (ed.viewDoc.activeElement === r.input) focusPages(ed);
	renames.delete(ed);
}

/** Takes the field away when its section is gone. Called before the page list is drawn. */
export function dropRename(ed: EditorInstance): void {
	const r = renames.get(ed);
	if (r && !r.ending && !sectionOf(ed, r.id)) close(ed, r);
}

/** Closes the field and keeps what is typed in it. */
export function endRename(ed: EditorInstance): void {
	const r = renames.get(ed);
	if (!r || r.ending) return;
	r.ending = true; // leaving the field comes back here
	leaveTyped(ed);
	close(ed, r);
	if (!ed.isDestroyed()) ed.pagesState.sorter.draw();
}

/** Closes the field with the name from before, also when a save has written another one meanwhile. */
function cancel(ed: EditorInstance, r: Rename): void {
	r.input.value = r.name;
	r.input.dispatchEvent(new ed.win.Event("input", { bubbles: true }));
	endRename(ed);
}

/** Writes the name that is in `node`. */
function enter(ed: EditorInstance, node: HTMLElement): void {
	const r = renames.get(ed);
	if (!r || !isInput(node) || node.dataset.sectionPage !== r.id || !sectionOf(ed, r.id)) return;
	const fallback = ed.t("章節");
	const write = (): void => renameSection(ed.deck.pages, ed.deck.pages.findIndex((p) => p.id === r.id), node.value, fallback);
	if (r.started?.deck === ed.deck && ed.history.top() === r.started.step) {
		/* From before the section was started: its first name may have given another section a number. */
		restoreInto(ed.deck, r.started.step.deck);
		write();
	} else {
		const before = ed.snapshot();
		const names = (): string => JSON.stringify(ed.deck.pages.map((p) => p.section));
		const was = names();
		write();
		if (names() === was) return;
		ed.commitUndo(before);
	}
	ed.pagesState.sorter.draw();
	void ed.render();
}

/** A key while the name is typed; true when it was used. It comes from the shell and, those it does not claim, from the
 *  field itself. */
export function renameKey(ed: EditorInstance, e: KeyboardEvent): boolean {
	const r = renames.get(ed);
	if (!r || ed.viewDoc.activeElement !== r.input) return false;
	if (e.isComposing || e.key === "Process" || e.altKey || e.shiftKey) return false;
	const mod = e.metaKey || e.ctrlKey;
	/* With nothing typed the field has nothing to undo; the section that was just started is what is meant. */
	const undo = mod && e.key.toLowerCase() === "z" && r.input.value === r.name;
	if (!undo && (mod || (e.key !== "Enter" && e.key !== "Escape"))) return false;
	if (e.defaultPrevented) return true;
	e.preventDefault();
	if (undo) {
		endRename(ed);
		ed.undo();
		ed.pagesState.sorter.draw();
	} else if (e.key === "Escape") cancel(ed, r);
	else if (Date.now() - r.composed < COMPOSE_ENTER_MS) r.composed = 0; // it confirms the character
	else if (!e.repeat) endRename(ed); // one that is held chose the command in the menu
	return true;
}

/** Opens the field in the bar of the section that starts on page `id`. `step`: the undo step that has just started it. */
export function startRename(ed: EditorInstance, id: string, step: Snapshot | null = null): void {
	endRename(ed);
	const name = sectionOf(ed, id);
	if (!name) return;
	const input = h(ed.doc, "input", { cls: "dje-section-name", role: "sorter-section-name", attrs: { type: "text", maxlength: String(SECTION_MAX), "aria-label": ed.t("章節名"), "data-section-page": id } });
	input.value = name;
	const bar = h(ed.doc, "div", { cls: "dje-section-bar dje-renaming", role: "section-bar" }, [input]);
	const r: Rename = { id, bar, input, name, started: step && { step, deck: ed.deck }, composed: 0, ending: false };
	renames.set(ed, r);
	input.addEventListener("compositionend", () => void (r.composed = Date.now()));
	input.addEventListener("keydown", (e) => {
		if (renameKey(ed, e)) e.stopPropagation();
	});
	input.addEventListener("focusout", (e) => {
		/* The window losing the focus says so too; the field stays the focused one then. */
		if (e.relatedTarget || ed.viewDoc.activeElement !== input) endRename(ed);
	});
	ed.pagesState.sorter.draw();
	revealPage(ed, id);
	input.focus({ preventScroll: true });
	input.select();
}

export function attachRename(ed: EditorInstance): void {
	listenTyped(ed, ed.layout.pages, (node) => enter(ed, node));
}
