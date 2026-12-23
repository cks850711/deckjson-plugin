/* The boxes that are written when they are left (`change`): the speaker notes and the fields of the property
 * panel, the whole-deck settings and the chart window. Until then what is typed is not in the deck, so saving,
 * closing the tab and quitting would miss it.
 *
 * enterTyped() writes it without leaving the box: the box is not touched (focus, caret and an input method's
 * composition stay), its change handler is given a copy of it. The panel is not built again under a box entered
 * this way, a draw does not take the focus from it, and what leaving it records later joins the same undo step.
 *
 * Not blur() and focus() again: that ends a composition, and the draw after a change may put the focus in the
 * slide's text or replace the box, where the next Backspace deletes something else. */
import type { Snapshot } from "../core/model/history";
import type { EditorInstance } from "./instance";
import { isInput, isSelect, isTextArea } from "./realm";

type Box = HTMLInputElement | HTMLTextAreaElement;
type Control = Box | HTMLSelectElement;
type Enter = (node: Control) => void;

/** The box being typed into, from the moment it has the focus until it loses it. */
interface Visit {
	readonly node: Box;
	readonly enter: Enter;
	/** The value on arrival, or the one entered last. */
	base: string;
	/** Typed into since then. A value the editor itself put there is not typing. */
	typed: boolean;
	/** The value an input method is composing on top of; null while none is. */
	composing: string | null;
	/** Set once it was entered without being left, to what was selected then: the panel stays as it is meanwhile. */
	held: string | null;
	/** The undo step recorded for this box since it was last left, and what was selected then. */
	step: Snapshot | null;
	at: string;
}

const visits = new WeakMap<EditorInstance, Visit>();

/* Boxes whose value is not written into the deck when they are left: the code in the palette waits for its
   Apply button, the border pen is a setting of the panel. */
const NOT_DECK = new Set(["palette-hex", "table-pen-width"]);

function isBox(n: unknown): n is Box {
	if (isTextArea(n)) return n.dataset.role === "page-notes";
	return isInput(n) && (n.type === "text" || n.type === "number") && !NOT_DECK.has(n.dataset.role ?? "");
}

const selected = (ed: EditorInstance): string => JSON.stringify([ed.pageId, ed.masterEdit, ed.selIds]);

/** The box whose typing is not in the deck yet, or null. */
function waiting(ed: EditorInstance): Visit | null {
	const v = visits.get(ed);
	/* A box of a window that was closed without it keeps what was typed to itself. */
	if (!v?.typed || ed.isDestroyed() || v.node.closest("[hidden]")) return null;
	const value = v.composing ?? v.node.value;
	if (value === v.base) return null;
	/* An emptied or unreadable number box is half typed; a chart field left empty means "automatic". */
	if (v.node.type === "number" && (v.node.validity.badInput || (value === "" && v.node.dataset.role !== "chart-field"))) return null;
	return v;
}

export const typedWaiting = (ed: EditorInstance): boolean => waiting(ed) !== null;

/** Whether the focused box under `within` was entered without being left: what holds it must not be built again. */
export function holding(ed: EditorInstance, within: HTMLElement): boolean {
	const v = visits.get(ed);
	return !!v && v.held === selected(ed) && v.node === ed.viewDoc.activeElement && within.contains(v.node);
}

/** Gives `node` to the box's handler. What it records joins the step this box already made, when nothing else
 *  happened in between. False when it recorded nothing (the value was refused). */
function apply(ed: EditorInstance, v: Visit, node: Control): boolean {
	const top = ed.history.top();
	if (top !== null && top === v.step && v.at === selected(ed)) return ed.history.join(() => v.enter(node));
	v.enter(node);
	if (ed.history.top() === top) return false;
	v.step = ed.history.top();
	v.at = selected(ed);
	return true;
}

/** Shows in a number box what its handler made of the value (held to its range, or a scale back at 100%), as
 *  leaving it would; left alone when more has been typed meanwhile. */
async function mirror(ed: EditorInstance, v: Visit, copy: Box, entered: string): Promise<void> {
	const show = (): void => {
		if (v.node.value !== entered || copy.value === entered) return;
		v.node.value = copy.value;
		v.base = copy.value;
	};
	/* What the handler set at once (the scale): a field left before the draw must not apply it twice. */
	show();
	await ed.render();
	show();
}

/** Writes what is typed in a box that has not been left, leaving the box as it is. */
export function enterTyped(ed: EditorInstance): void {
	const v = waiting(ed);
	if (!v) return;
	const value = v.composing ?? v.node.value;
	const copy = v.node.cloneNode(false) as Box;
	copy.value = value;
	/* Set first: the handler may draw at once. */
	v.held = selected(ed);
	if (!apply(ed, v, copy)) return;
	/* A text block being edited shows the old text until the next draw. Reading it back before then (currentDeck(),
	   which closing and quitting call at once) would undo the change; with no block, nothing is read. */
	if (ed.textEdit) {
		ed.textEdit.root = null;
		void ed.render();
	}
	v.base = value;
	v.typed = v.composing !== null;
	if (v.node.type === "number") void mirror(ed, v, copy, value);
}

/** The browser's `change`: the box was left, or Enter was pressed in it. */
function changed(ed: EditorInstance, enter: Enter, node: Control): void {
	const v = visits.get(ed);
	if (v?.node !== node) {
		enter(node);
		return;
	}
	v.held = null;
	/* Nothing typed since it was entered, and something else has happened since (a button, another element):
	   writing the value again would undo that, so only the panel catches up. */
	const stale = node.value === v.base && v.step !== null && (ed.history.top() !== v.step || v.at !== selected(ed));
	if (stale) void ed.render();
	else apply(ed, v, node);
	v.base = node.value;
	v.typed = false;
	v.step = null;
}

function arrive(ed: EditorInstance, enter: Enter, node: Box): Visit {
	const have = visits.get(ed);
	/* The window getting the focus back sends focusin again for the box that already has a visit. */
	if (have?.node === node) return have;
	const v: Visit = { node, enter, base: node.value, typed: false, composing: null, held: null, step: null, at: "" };
	visits.set(ed, v);
	return v;
}

/** Handles `change` under `container` with `enter`, and keeps track of what is typed there meanwhile. `left` is
 *  called after a box that was entered without being left has lost the focus: the panel may be out of date. */
export function listenTyped(ed: EditorInstance, container: HTMLElement, enter: Enter, left?: () => void): void {
	const mine = (e: Event): Visit | null => (isBox(e.target) ? arrive(ed, enter, e.target) : null);
	ed.listen(container, "focusin", mine);
	ed.listen(container, "input", (e) => {
		const v = mine(e);
		if (v) v.typed = true;
	});
	ed.listen(container, "compositionstart", (e) => {
		const v = mine(e);
		if (v) v.composing = v.node.value;
	});
	ed.listen(container, "compositionend", (e) => {
		const v = mine(e);
		if (v) v.composing = null;
	});
	ed.listen(container, "change", (e) => {
		const node = e.target;
		if (isInput(node) || isSelect(node) || isTextArea(node)) changed(ed, enter, node);
	});
	ed.listen(container, "focusout", (e) => {
		const v = visits.get(ed);
		/* The window losing the focus sends focusout too; the box stays the focused one then. */
		if (!v || e.target !== v.node || ed.viewDoc.activeElement === v.node) return;
		visits.delete(ed);
		if (v.held !== null && left) void Promise.resolve().then(left);
	});
}
