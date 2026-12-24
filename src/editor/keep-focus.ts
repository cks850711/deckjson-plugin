/* A panel that is built again takes the control that has the focus away, and the browser then gives the focus to
 * nothing: the next Tab starts from the top of the window, and the next Backspace deletes the selected element.
 * Leaving a link field with Tab did that, since a link brings a row with it. */
import type { EditorInstance } from "./instance";
import { isHtml, isInput } from "./realm";

const CONTROLS = "input, select, textarea, button, [tabindex]";

/** What a control is, whichever time it was built: its role and the data that tells it from others of that role. */
const nameOf = (n: HTMLElement): string => JSON.stringify([n.tagName, Object.entries(n.dataset).filter(([k]) => k !== "on").sort()]);

const controls = (within: HTMLElement): HTMLElement[] => Array.from(within.querySelectorAll<HTMLElement>(CONTROLS)).filter((n) => !(n as HTMLButtonElement).disabled);

const isTextBox = (n: HTMLElement): n is HTMLInputElement => isInput(n) && (n.type === "text" || n.type === "number");

/** Where the caret or the selection of a text field is; a number box does not tell. */
function caretOf(n: HTMLElement): [number, number] | null {
	return isInput(n) && n.type === "text" && n.selectionStart !== null ? [n.selectionStart, n.selectionEnd ?? n.selectionStart] : null;
}

/** What each panel was last built for. */
const builtFor = new WeakMap<HTMLElement, string>();

/** Runs `build`, which may fill `within` again (its values too), and gives the focus back to the control that had it;
 *  when that one is gone, to the next one that is still there. Not when the panel was for something else than `what`
 *  before: a person who selects another element has left the field. `boxes`: only for a text or number box. */
export function keepFocus(ed: EditorInstance, within: HTMLElement, what: string, build: () => void, boxes = false): void {
	const same = builtFor.get(within) === what;
	builtFor.set(within, what);
	const a = ed.viewDoc.activeElement;
	const had = same && isHtml(a) && within.contains(a) && (!boxes || isTextBox(a)) ? a : null;
	if (!had) {
		build();
		return;
	}
	const before = controls(within);
	const caret = caretOf(had);
	/* Tab selects the value of the box it goes to, and what is typed replaces it. The document tells that. */
	const picked = !!ed.viewDoc.getSelection()?.toString();
	build();
	if (had.isConnected) return;
	const at = Math.max(0, before.indexOf(had));
	const now = new Map(controls(within).reverse().map((n) => [nameOf(n), n]));
	const next = [...before.slice(at), ...before.slice(0, at).reverse()].map((n) => now.get(nameOf(n))).find((n) => n !== undefined);
	if (!next) return;
	next.focus({ preventScroll: true });
	if (!isInput(next) || nameOf(next) !== nameOf(had)) return;
	if (caret) next.setSelectionRange(...caret);
	else if (picked && next.type === "number") next.select();
}
