/* The state of the whole-deck settings dialog (K37) and the one way a change is made. Kept apart from
 * the handlers so the profile section can make a change without importing them (they import it). */
import type { Deck } from "../core/model/types";
import type { EditorInstance } from "./instance";

/** What the dialog keeps between draws: the palette open under a colour box, and how to draw it all again. */
export interface DeckUi {
	modal: HTMLElement;
	body: HTMLElement;
	/** The settings the body was last drawn from; a change that did not come from the dialog (undo) shows as a different key. */
	key: string;
	palette: { role: string; key: string } | null;
	/** Whether a profile is remembered for new decks (K37 profile section). */
	remembered: boolean;
	redraw(): void;
	/** The deck changed and the body already shows it: only notes the settings, so the next draw does not rebuild the body. */
	mark(): void;
	close(): void;
}

/** Records an undo step and applies `fn` to the deck; `fn` returns false to refuse the change. */
export function edit(ed: EditorInstance, ui: DeckUi, fn: (deck: Deck) => boolean | void, rebuild = true): void {
	const before = ed.snapshot();
	if (fn(ed.deck) === false) {
		ui.redraw();
		return;
	}
	ed.commitUndo(before);
	if (rebuild) ui.redraw();
	else ui.mark();
	void ed.render();
}
