/* The keys the editor takes from Obsidian while a deck tab is active. Obsidian runs its own
 * hotkeys (Mod+B toggles bold in a note, Mod+Z undoes in the note editor, ...) before anything the
 * page does, so the tab's Scope claims them and passes each one to the editor. A key the editor does
 * not use (a bare arrow key typed into a field, Delete while text is edited) is handed back to
 * Obsidian and the browser untouched. */
import type { KeymapEventListener, Modifier, Scope } from "obsidian";

interface Binding {
	readonly mods: Modifier[];
	readonly key: string;
}

const ARROWS = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"];

export const EDITOR_KEYS: readonly Binding[] = [
	{ mods: ["Mod"], key: "z" },
	{ mods: ["Mod", "Shift"], key: "z" },
	{ mods: ["Mod"], key: "d" },
	{ mods: ["Mod"], key: "b" },
	{ mods: ["Mod"], key: "i" },
	/* All pages of the slide sorter (G01). Everywhere else it is handed back, so a field still selects its text. */
	{ mods: ["Mod"], key: "a" },
	{ mods: [], key: "Delete" },
	{ mods: [], key: "Backspace" },
	{ mods: [], key: "Escape" },
	/* Enter ends the crop of a picture (K34). The number pad's Enter has the same key value, so one binding takes both. */
	{ mods: [], key: "Enter" },
	...ARROWS.flatMap((key): Binding[] => [{ mods: [], key }, { mods: ["Shift"], key }]),
];

/** Obsidian's convention: a listener that returns false has used the key (preventDefault, no
 *  further hotkeys); anything else lets the key continue. */
export function registerEditorKeys(scope: Scope, use: (e: KeyboardEvent) => boolean): void {
	const listener: KeymapEventListener = (e: KeyboardEvent) => (use(e) ? false : true);
	for (const b of EDITOR_KEYS) scope.register(b.mods, b.key, listener);
}

/** Mod+S saves the deck in the active tab (W05). The key is always used, even when nothing is different, so Obsidian
 *  and the browser never see it. */
export function registerSaveKey(scope: Scope, save: () => void): void {
	scope.register(["Mod"], "s", () => {
		save();
		return false;
	});
}
