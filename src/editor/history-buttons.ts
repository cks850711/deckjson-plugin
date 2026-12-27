/* Undo, redo and save at the left of the toolbar (K47). A press goes the way the shortcut goes: the
 * same handleKey() the shell calls, and where that leaves the key to the browser (text being edited, a
 * text area), the browser's own undo. The buttons take no focus, so an edit goes on as it was.
 *
 * Greying follows whose undo a press would reach: the shape editor's own while it is open; the edited
 * block's while text is edited (the deck's history is out of reach there); else the deck's history. */
import { h } from "./dom";
import { geomSession } from "./geom-state";
import type { EditorInstance } from "./instance";
import { isHtml } from "./realm";
import { typedWaiting } from "./typed-field";

interface Buttons {
	readonly undo: HTMLButtonElement;
	readonly redo: HTMLButtonElement;
	/** Only when the shell can save. */
	readonly save: HTMLButtonElement | null;
	unsaved: boolean;
	composing: boolean;
	/** `composing` as the pointer went down: the press may end the composition before the click. */
	held: boolean;
	/** The block being edited, and how many undo steps the browser has taken in it that it can redo.
	 *  The browser says nothing about its stack, so this counts its historyUndo and historyRedo. */
	block: HTMLElement | null;
	redoable: number;
}

const states = new WeakMap<EditorInstance, Buttons>();

/* The DOM typings mark execCommand() deprecated, and nothing else reaches the browser's own undo stack
 * of an editable block; only these two commands are asked of it. Optional: a DOM without editing has none. */
interface NativeUndo {
	execCommand?(command: "undo" | "redo"): boolean;
}

/** Whether undo and redo would do something now. */
function reachable(ed: EditorInstance, s: Buttons): readonly [boolean, boolean] {
	const g = geomSession(ed);
	if (g) return [g.undo.length > 0, g.redo.length > 0];
	const edit = ed.textEdit ?? ed.cellEdit;
	const block = edit?.root ?? null;
	/* A redraw puts a new block there, and the browser's steps of the old one are gone. */
	if (s.block !== block) {
		s.block = block;
		s.redoable = 0;
	}
	return edit ? [edit.pushed, s.redoable > 0] : [ed.history.canUndo(), ed.history.canRedo()];
}

const SAVE_TIP = "存檔（Cmd/Ctrl+S）";

/* Two things are not in the deck yet though they are on the screen. What is typed in a field and not left:
 * saving enters it. The steps of the shape editor: they wait for its OK, which saving does not press for the
 * person, so the button stays lit and says so. */
function syncSave(ed: EditorInstance, s: Buttons, save: HTMLButtonElement): void {
	const unapplied = !!geomSession(ed)?.undo.length;
	save.disabled = !s.unsaved && !unapplied && !typedWaiting(ed);
	save.title = unapplied ? `${ed.t(SAVE_TIP)}\n${ed.t("圖形編輯器裡的改動要先按「確定」")}` : ed.t(SAVE_TIP);
}

export function syncHistoryButtons(ed: EditorInstance): void {
	const s = states.get(ed);
	if (!s) return;
	const [undo, redo] = reachable(ed, s);
	s.undo.disabled = !undo;
	s.redo.disabled = !redo;
	if (s.save) syncSave(ed, s, s.save);
}

/** The shell says whether the deck holds changes its file does not (the mark in the tab title). */
export function setUnsaved(ed: EditorInstance, unsaved: boolean): void {
	const s = states.get(ed);
	if (s) s.unsaved = unsaved;
	syncHistoryButtons(ed);
}

/** What Chrome does with the undo keys that handleKey() did not take: its own undo in the focused text. */
function browserStep(ed: EditorInstance, redo: boolean): void {
	const a = ed.viewDoc.activeElement;
	if (!a || !ed.root.contains(a) || !isHtml(a) || !(a.isContentEditable || a.hasAttribute("contenteditable") || /^(INPUT|TEXTAREA)$/.test(a.tagName))) return;
	(ed.viewDoc as NativeUndo).execCommand?.(redo ? "redo" : "undo");
}

/* Leaves a one-line field or list of the panel that still holds the focus after its value was entered:
 * the keys would undo inside the field there, which leaves the slide as it is, and a button for the
 * slide must not do nothing. Leaving also enters a value still being typed, so that is what gets undone. */
function leaveField(ed: EditorInstance): void {
	const a = ed.viewDoc.activeElement;
	if (!ed.textEdit && !ed.cellEdit && a && ed.root.contains(a) && /^(INPUT|SELECT)$/.test(a.tagName)) ed.focusEditor();
}

function step(ed: EditorInstance, s: Buttons, redo: boolean): void {
	/* Undoing under an input method could take the characters being composed with it. */
	const held = s.held;
	s.held = false;
	if (held) return;
	leaveField(ed);
	const key = new ed.win.KeyboardEvent("keydown", { key: "z", metaKey: true, shiftKey: redo, cancelable: true });
	if (!ed.handleKey(key)) browserStep(ed, redo);
}

function button(ed: EditorInstance, role: string, label: string, tip: string, run: () => void): HTMLButtonElement {
	const b = h(ed.doc, "button", { cls: "dje-tb", role, text: ed.t(label), attrs: { title: ed.t(tip), type: "button" } });
	ed.listen(b, "click", run);
	ed.layout.toolbar.appendChild(b);
	return b;
}

/* The focus stays in the text being edited, on a grey button too: an edit ends when the focus leaves it.
 * ⚠ Keep this on the toolbar, capturing, and on pointerdown. Chrome sends a disabled button no mouse
 * event, neither to it nor to the toolbar, yet still moves the focus; preventing its pointerdown from
 * above is what holds it (measured in Chrome, December 2026). */
function holdFocus(ed: EditorInstance, s: Buttons): void {
	const own: readonly (Node | null)[] = [s.undo, s.redo, s.save];
	const press = (e: PointerEvent): void => {
		if (!own.includes(e.target as Node)) return;
		e.preventDefault();
		s.held = s.composing;
	};
	ed.listen(ed.layout.toolbar, "pointerdown", press, true);
}

function track(ed: EditorInstance, s: Buttons): void {
	ed.listen(ed.root, "compositionstart", () => void (s.composing = true));
	ed.listen(ed.root, "compositionend", () => void (s.composing = false));
	/* A block that a draw removes may never send compositionend; the next focus means it is over. */
	ed.listen(ed.root, "focusin", () => void (s.composing = false));
	ed.listen(ed.root, "input", (e) => {
		syncHistoryButtons(ed); // settles which block is being edited
		if (!s.block?.contains(e.target as Node)) return;
		const type = "inputType" in e ? String(e.inputType) : "";
		s.redoable = type === "historyUndo" ? s.redoable + 1 : type === "historyRedo" ? Math.max(0, s.redoable - 1) : 0;
		syncHistoryButtons(ed);
	});
	/* The shape editor's own buttons change its steps without a draw of the slide. */
	ed.listen(ed.root, "click", () => syncHistoryButtons(ed));
	ed.history.onChange = () => syncHistoryButtons(ed);
}

export function buildHistoryButtons(ed: EditorInstance): void {
	const s: Buttons = {
		undo: button(ed, "tb-undo", "復原", "復原（Cmd/Ctrl+Z）", () => step(ed, s, false)),
		redo: button(ed, "tb-redo", "重做", "重做（Cmd/Ctrl+Shift+Z）", () => step(ed, s, true)),
		save: ed.services.save ? button(ed, "tb-save", "存檔", SAVE_TIP, () => ed.services.save?.()) : null,
		unsaved: false,
		composing: false,
		held: false,
		block: null,
		redoable: 0,
	};
	states.set(ed, s);
	holdFocus(ed, s);
	track(ed, s);
	syncHistoryButtons(ed);
}
