/* Text that reaches the in-place editor other than by typing: the clipboard and the no-break
 * shortcuts. */
import { CLIPBOARD_FORMAT, elementsFromClipboard } from "./clipboard";
import { tableText } from "./table-paste";
import { isTableEl } from "./table-structure";
import { isObj } from "./util";

/** The plain text of a paste. HTML from web pages and other apps is never taken: it would carry
 *  markup and styles into the slide. Line ends become "\n". */
export function pastedText(data: { getData(type: string): string } | null | undefined): string {
	const t = (data && data.getData("text/plain")) || "";
	return cellsAsText(t) ?? t.replace(/\r\n?/g, "\n");
}

/** The plain text of a drop on text being edited, taken like a paste. A file dragged from Obsidian's file list brings
 *  no text, only its address, one line for each file (K90); that is not what the person dragged, so it is left out. */
export function droppedText(data: { getData(type: string): string } | null | undefined): string {
	const t = pastedText(data);
	const lines = t.split("\n").filter((line) => line.trim() !== "");
	return lines.length > 0 && lines.every((line) => /^\s*obsidian:\/\/open\?\S+\s*$/.test(line)) ? "" : t;
}

/** Cells or a table copied in the editor (K72) are JSON in the clipboard; as text they are what they say. */
function cellsAsText(t: string): string | null {
	if (!t.slice(0, 80).includes(`"${CLIPBOARD_FORMAT}"`)) return null;
	const els = elementsFromClipboard(t);
	const el = els?.[0];
	if (els?.length !== 1 || !el || !isTableEl(el) || !Array.isArray(el.cells) || !el.cells.every((row) => Array.isArray(row) && row.every(isObj))) return null;
	return tableText(el);
}

export interface KeyLike {
	key: string;
	code?: string;
	shiftKey: boolean;
	metaKey: boolean;
	ctrlKey: boolean;
	altKey: boolean;
}

/* No-break characters, typed as in Word: Cmd/Ctrl+Shift+Space is a no-break space (U+00A0),
   Cmd/Ctrl+Shift+Minus a no-break hyphen (U+2011). Words such as "2 GHz" or "F-42%" must not be
   broken across lines, and PowerPoint and browsers only honour these two characters (pptx has no
   "do not wrap this" format), so the editor offers a way to type them, not a new format. U+2060
   (word joiner) works in browsers but not in PowerPoint (checked in PowerPoint), so it is not used. */

/** The no-break character a key types, or null. `code` is the physical key; `key` is the fallback
 *  for layouts and tools that send no code (with Shift, the minus key's `key` is "_"). */
export function noBreakChar(e: KeyLike): string | null {
	if (!e.shiftKey || !(e.metaKey || e.ctrlKey) || e.altKey) return null;
	if (e.code === "Space" || e.key === " ") return " ";
	if (e.code === "Minus" || e.key === "-" || e.key === "_") return "‑";
	return null;
}

/** The format a Cmd/Ctrl shortcut asks for: B is bold, I is italic. The letter is the key typed;
 *  only when the key is no Latin letter (an input method layout) does the physical key decide. */
export function formatShortcut(e: KeyLike): "bold" | "italic" | null {
	if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey) return null;
	const k = e.key.toLowerCase();
	const letter = /^[a-z]$/.test(k) ? k : (e.code ?? "").startsWith("Key") ? (e.code ?? "").slice(3).toLowerCase() : "";
	return letter === "b" ? "bold" : letter === "i" ? "italic" : null;
}
