/* The browser's own undo of the text being typed in. */
import type { EditorInstance } from "./instance";
import { isHtml } from "./realm";

/* The DOM typings mark execCommand() deprecated, and nothing else reaches the browser's own undo stack
 * of an editable block; only these two commands are asked of it. Optional: a DOM without editing has none. */
interface NativeUndo {
	execCommand?(command: "undo" | "redo"): boolean;
}

/** What Chrome does with the undo keys that handleKey() did not take: its own undo in the focused text. */
export function browserStep(ed: EditorInstance, redo: boolean): void {
	const a = ed.viewDoc.activeElement;
	if (!a || !ed.root.contains(a) || !isHtml(a) || !(a.isContentEditable || a.hasAttribute("contenteditable") || /^(INPUT|TEXTAREA)$/.test(a.tagName))) return;
	(ed.viewDoc as NativeUndo).execCommand?.(redo ? "redo" : "undo");
}
