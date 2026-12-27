/* The browser's own undo of the text being typed in, and putting text in as a step of it (K83). */
import type { EditorInstance } from "./instance";
import { isHtml } from "./realm";

/* The DOM typings mark execCommand() deprecated, and nothing else reaches the browser's own undo stack
 * of an editable block; only these commands are asked of it. Optional: a DOM without editing has none. */
interface NativeEditing {
	execCommand?(command: "undo" | "redo" | "insertLineBreak"): boolean;
	execCommand?(command: "insertText", ui: false, text: string): boolean;
}

/** What Chrome does with the undo keys that handleKey() did not take: its own undo in the focused text. */
export function browserStep(ed: EditorInstance, redo: boolean): void {
	const a = ed.viewDoc.activeElement;
	if (!a || !ed.root.contains(a) || !isHtml(a) || !(a.isContentEditable || a.hasAttribute("contenteditable") || /^(INPUT|TEXTAREA)$/.test(a.tagName))) return;
	(ed.viewDoc as NativeEditing).execCommand?.(redo ? "redo" : "undo");
}

/** Puts `text` in place of the selection as if it had been typed. False when the browser takes none of it.
 *  Each line break is asked for by its own command: given one inside a text, Chrome makes a <div> of every line. */
export function browserInsert(ed: EditorInstance, text: string): boolean {
	const doc = ed.viewDoc as NativeEditing;
	let done = false;
	text.split("\n").forEach((line, i) => {
		if (i && doc.execCommand?.("insertLineBreak")) done = true;
		if (line && doc.execCommand?.("insertText", false, line)) done = true;
	});
	return done;
}
