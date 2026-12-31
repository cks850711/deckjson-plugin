/* The boxes that are written when they are left (`change`): the speaker notes and the fields of the property
 * panel, the whole-deck settings and the chart window. Until then what is typed is not in the deck. Two things
 * cannot wait for the browser to say that a box was left:
 *
 *  - Saving, closing the tab, quitting, a change of the file outside. enterTyped() writes what is typed without
 *    leaving the box: the box is not touched (focus, caret and an input method's composition stay), its change
 *    handler is given a copy of it. The panel is not built again under it, a draw does not take the focus from it.
 *    What is written later in the same visit takes the place of what was written before: the deck goes back to how
 *    it was before the first one and there is one undo step, so a width typed as 2, saved, and finished as 250 is
 *    the same as 250 typed at once.
 *  - Whatever changes what the box writes to. By the time the browser sends `change`, the press that left the box
 *    may have selected another element or opened another page. leaveTyped() writes it before that. Its callers:
 *    target.ts (the deck, page, selection, master and text edit cannot change without it), any press or click in
 *    the editor outside the box (attachLeaving), undo and redo, and the end of a text edit.
 *
 * Not blur() and focus() again: that ends a composition, and the draw after a change may put the focus in the
 * slide's text or replace the box, where the next Backspace deletes something else. */
import type { Snapshot } from "../core/model/history";
import { restoreInto } from "../core/model/restore-into";
import { sameJson } from "../core/model/same-json";
import { cloneJson } from "../core/model/util";
import { backToBlock, refreshBlocks } from "./edit-blocks";
import type { EditorInstance } from "./instance";
import { isElement, isInput, isSelect, isTextArea } from "./realm";

type Box = HTMLInputElement | HTMLTextAreaElement;
type Control = Box | HTMLSelectElement;
type Enter = (node: Control) => void;

/** The box being typed into, from the moment it has the focus until it loses it. */
interface Visit {
	readonly node: Box;
	readonly enter: Enter;
	/** The value on arrival, or the one written last. */
	base: string;
	/** `base` was written, so the `change` that is still to come has nothing to add. */
	written: boolean;
	/** Typed into since then. A value the editor itself put there is not typing. */
	typed: boolean;
	/** Typed into at all: the panel may have been left out of date meanwhile. */
	touched: boolean;
	/** The value an input method is composing on top of; null while none is. */
	composing: string | null;
	/** Written without being left: the panel stays as it is meanwhile. */
	held: boolean;
	/** The undo step of this visit; what is written next takes its place. */
	step: Snapshot | null;
	/** Drawn heights of the tables before that step (a table's height is not in the deck). */
	heights: ReadonlyMap<string, number>;
	/** What was typed, while the box shows what its handler put there instead (a scale goes back to 100). */
	shown: string | null;
	/** Its handler is running. */
	busy: boolean;
	/** Draws asked for before the box got the focus are still to come. */
	fresh: boolean;
}

const visits = new WeakMap<EditorInstance, Visit>();

/* Boxes whose value is not written into the deck when they are left: the code in the palette waits for its
   Apply button, the border pen is a setting of the panel. */
const NOT_DECK = new Set(["palette-hex", "table-pen-width"]);

function isBox(n: unknown): n is Box {
	if (isTextArea(n)) return n.dataset.role === "page-notes";
	return isInput(n) && (n.type === "text" || n.type === "number") && !NOT_DECK.has(n.dataset.role ?? "");
}

/** The box that holds typing which is not in the deck, finished or not. A box of a window that was closed without
 *  it keeps what was typed to itself. */
function unwritten(ed: EditorInstance): Visit | null {
	const v = visits.get(ed);
	return v && (v.typed || v.composing !== null) && v.node.value !== v.base && !ed.isDestroyed() && !v.node.closest("[hidden]") ? v : null;
}

/** The box whose typing can be written now, or null. */
function waiting(ed: EditorInstance): Visit | null {
	const v = unwritten(ed);
	if (!v?.typed) return null;
	const value = v.composing ?? v.node.value;
	if (value === v.base) return null;
	/* An emptied or unreadable number box is half typed; a chart field left empty means "automatic". */
	if (v.node.type === "number" && (v.node.validity.badInput || (value === "" && v.node.dataset.role !== "chart-field"))) return null;
	return v;
}

export const typedWaiting = (ed: EditorInstance): boolean => waiting(ed) !== null;

/** Whether the focused box under `within` was typed into or written without being left: what holds it must not be
 *  built again, and nothing else may take the focus. */
export function holding(ed: EditorInstance, within: HTMLElement): boolean {
	const v = visits.get(ed);
	return !!v && (v.held || v.typed) && v.node === ed.viewDoc.activeElement && within.contains(v.node);
}

/** Whether a draw must leave the focus where it is and not give it to the text being edited. Also when it was asked
 *  for before the person went to the field: with a chart it comes a second later, and what is typed in the field
 *  would replace the text. */
export function keepsFocus(ed: EditorInstance): boolean {
	const v = visits.get(ed);
	return holding(ed, ed.root) || (!!v?.fresh && v.node === ed.viewDoc.activeElement);
}

function tableHeights(ed: EditorInstance): Map<string, number> {
	return new Map(ed.selected().filter((e) => e.type === "table").map((e) => [e.id, ed.sizeOf(e).h]));
}

function putBack(ed: EditorInstance, deck: Snapshot["deck"]): void {
	restoreInto(ed.deck, deck);
	refreshBlocks(ed);
}

/** Writes once more in a visit whose step is still the newest: from the deck as it was before the step. */
function rewrite(ed: EditorInstance, v: Visit, step: Snapshot, node: Control): boolean {
	const value = node.value;
	const last = cloneJson(ed.deck);
	ed.heightsBefore = v.heights;
	let recorded: boolean;
	try {
		recorded = ed.history.join(() => {
			putBack(ed, step.deck);
			v.enter(node);
		});
	} finally {
		ed.heightsBefore = null;
	}
	const back = sameJson(ed.deck, step.deck);
	if (recorded && !back) return true;
	/* The value is the one from before the visit, or it was refused (its handler has then put another value in the
	   box) and the one written before it stays. */
	if (!recorded && node.value !== value) {
		putBack(ed, last);
		node.value = v.base;
		return false;
	}
	ed.history.drop();
	v.step = null;
	void ed.render();
	return true;
}

/** Gives `node` to the box's handler. False when it recorded nothing (the value was refused). */
function write(ed: EditorInstance, v: Visit, node: Control): boolean {
	const top = ed.history.top();
	v.busy = true;
	try {
		if (v.step !== null && top === v.step) return rewrite(ed, v, v.step, node);
		v.heights = tableHeights(ed);
		v.enter(node);
	} finally {
		v.busy = false;
	}
	if (ed.history.top() === top) return false;
	v.step = ed.history.top();
	return true;
}

function copyOf(node: Box, value: string): Box {
	const copy = node.cloneNode(false) as Box;
	copy.value = value;
	return copy;
}

/** Writes what is typed in a box that has not been left, leaving the box as it is. */
export function enterTyped(ed: EditorInstance): void {
	const v = waiting(ed);
	if (!v) return;
	const value = v.composing ?? v.node.value;
	const copy = copyOf(v.node, value);
	/* Set first: the handler may draw at once. */
	v.held = true;
	/* Refused. A size for what is typed next at the caret is not in the deck either, but it was taken. */
	if (!write(ed, v, copy) && copy.value !== value) return;
	v.base = value;
	v.written = true;
	v.typed = v.composing !== null;
	/* What the handler set at once (the scale) is shown. A value it holds to a range is not: the person may be in
	   the middle of it, and 4 in place of the 2 of 250 would come out as 450. Leaving the box shows it. */
	if (v.composing !== null || copy.value === value) return;
	v.shown = value;
	v.node.value = v.base = copy.value;
}

/** Whether something is typed in a box that enterTyped() cannot write yet: half a number, or characters an input
 *  method is still composing. */
export const typedUnfinished = (ed: EditorInstance): boolean => unwritten(ed) !== null;

/** Whether a number box shows something typed that is no number ("-"); its value is empty then, as if it were. */
function unreadable(ed: EditorInstance): boolean {
	const v = visits.get(ed);
	return !!v?.typed && v.node.validity.badInput && !v.node.closest("[hidden]");
}

/** Whether leaving the box now could give up something that is typed in it. */
export const typedAtRisk = (ed: EditorInstance): boolean => typedUnfinished(ed) || unreadable(ed);

/** Writes what is typed, as enterTyped() does. False when the deck does not take it: it is still in the box then, where
 *  leaving the box would put the old value back. An emptied box has nothing to lose, and a composition is finished by
 *  leaving the box. */
export function tryTyped(ed: EditorInstance): boolean {
	enterTyped(ed);
	if (unreadable(ed)) return false;
	const v = unwritten(ed);
	return !v || v.composing !== null || v.node.value === "";
}

/** Writes what is typed, as leaving the box does, before what it writes to changes. The focus stays where it is. */
export function leaveTyped(ed: EditorInstance): void {
	const at = visits.get(ed);
	if (!at || at.busy) return;
	/* The browser finishes the composition and says that the box was left. */
	if (at.composing !== null) at.node.blur();
	const v = visits.get(ed);
	if (!v || v.busy) return;
	const { node } = v;
	/* Not into another page when the one it was typed for is gone. */
	if (v.composing === null && unwritten(ed) && ed.deck.pages.some((p) => p.id === ed.pageId)) {
		const value = node.value;
		const copy = copyOf(node, value);
		v.held = false;
		write(ed, v, copy);
		if (node.value === value) node.value = copy.value;
		v.written = true;
	}
	v.base = node.value;
	v.typed = v.held = false;
	v.step = null;
	v.shown = null;
}

/** Shows in a field what the deck made of its value, once that is `drawn`: `read` tells it, undefined for nothing to
 *  show. Not over what the person has begun to type there by then. */
export function showEntered(ed: EditorInstance, node: Control, drawn: Promise<void>, read: () => string | undefined): void {
	void drawn.then(() => {
		const v = visits.get(ed);
		const here = v?.node === node ? v : null;
		const value = here?.typed || here?.composing != null ? undefined : read();
		if (value === undefined) return;
		node.value = value;
		if (here) here.base = node.value;
	});
}

/** Puts what the deck says now into a box, which may have the focus; not over typing, nor over what was saved from it
 *  while it is still being typed in. */
export function showValue(ed: EditorInstance, node: Box, value: string): void {
	const v = visits.get(ed);
	const here = v?.node === node ? v : null;
	if (here && (here.typed || here.held || here.composing !== null)) return;
	if (node.value !== value) node.value = value;
	if (here) here.base = node.value;
}

/** For a handler: whether it runs because the deck is being saved, while the person is still typing. */
export function enteringTyped(ed: EditorInstance): boolean {
	const v = visits.get(ed);
	return !!v?.busy && v.held;
}

/** The browser's `change`: the box was left, or Enter was pressed in it. */
function changed(ed: EditorInstance, enter: Enter, node: Control): void {
	const v = visits.get(ed);
	if (v?.node !== node) {
		enter(node);
		return;
	}
	/* The handler moved the focus out of the box it is writing. */
	if (v.busy) return;
	/* With Tab this comes before the focus moves on. A draw now would build the panel again, and the control that
	   was to get the focus would be gone from it. */
	ed.drawAfterEvent();
	/* Nor typed in any more: a handler that refuses the value builds the panel again to show the one of the deck. */
	v.typed = v.held = v.fresh = false;
	/* Written already. Once more only for Enter, and only when nothing has happened since: some boxes are left by
	   their handler then. Otherwise it would undo that, or scale twice; only the panel catches up. */
	const again = v.step !== null && ed.history.top() === v.step && v.shown === null && ed.viewDoc.activeElement === node;
	if (v.written && node.value === v.base && !again) void ed.render();
	else write(ed, v, node);
	v.base = node.value;
	v.written = false;
	v.step = null;
	v.shown = null;
}

function arrive(ed: EditorInstance, enter: Enter, node: Box): Visit {
	const have = visits.get(ed);
	/* The window getting the focus back sends focusin again for the box that already has a visit. */
	if (have?.node === node) return have;
	const v: Visit = { node, enter, base: node.value, written: false, typed: false, touched: false, composing: null, held: false, step: null, heights: new Map(), shown: null, busy: false, fresh: true };
	visits.set(ed, v);
	void ed.drawsDone().then(() => (v.fresh = false));
	return v;
}

/** About to be typed into while it shows what its handler put there: typing goes on from what was typed. With
 *  the shown value selected, what is typed replaces it and is a change of its own. */
function resume(ed: EditorInstance, v: Visit): void {
	if (v.shown === null || v.node.value !== v.base) return;
	/* A number box does not tell its selection; the document does. */
	if (ed.viewDoc.getSelection()?.toString()) return;
	v.node.value = v.base = v.shown;
	v.shown = null;
}

function typedInto(v: Visit): void {
	v.typed = v.touched = true;
	/* Stepped or replaced from the shown value, not typed on. */
	if (v.shown !== null) v.step = null;
	v.shown = null;
}

/** Handles `change` under `container` with `enter`, and keeps track of what is typed there meanwhile. `left` is
 *  called after a box that was typed into has lost the focus: the panel may be out of date. */
export function listenTyped(ed: EditorInstance, container: HTMLElement, enter: Enter, left?: () => void): void {
	const on = (type: "focusin" | "beforeinput" | "input" | "compositionstart" | "compositionend", run: (v: Visit) => void): void => {
		ed.listen(container, type, (e) => {
			if (isBox(e.target)) run(arrive(ed, enter, e.target));
		});
	};
	on("focusin", () => undefined);
	on("beforeinput", (v) => resume(ed, v));
	on("input", typedInto);
	on("compositionstart", (v) => void (v.composing = v.node.value));
	on("compositionend", (v) => void (v.composing = null));
	ed.listen(container, "change", (e) => {
		const node = e.target;
		if (isInput(node) || isSelect(node) || isTextArea(node)) changed(ed, enter, node);
	});
	ed.listen(container, "focusout", (e) => {
		const v = visits.get(ed);
		/* The window losing the focus sends focusout too; the box stays the focused one then. */
		if (!v || e.target !== v.node || ed.viewDoc.activeElement === v.node) return;
		/* The browser sends no `change` when the box holds what it held on arrival, and something else may have been
		   written meanwhile: 44, saved at the first 4, and 44 again. */
		leaveTyped(ed);
		visits.delete(ed);
		/* Not before the focus has arrived at the next control: building the panel now would take that away. */
		ed.win.setTimeout(() => {
			if (ed.isDestroyed()) return;
			backToBlock(ed);
			if (v.touched) left?.();
		}, 0);
	});
}

/* Saving writes the box without leaving it, and so does a slide show before it starts (present.ts); undo and
 * redo leave it themselves (history-buttons.ts). */
const STAY = '[data-role="tb-save"], [data-role="tb-undo"], [data-role="tb-redo"], [data-role="present-open"]';
const BUTTONS = "button, input[type=checkbox]";

/** A press outside the box leaves it before anything acts on the press: what the press does starts from the value,
 *  and the buttons of the panel, which do not take the focus, act on it. Those are left to the click: the value may
 *  change the rows of the panel, and a button that is replaced between press and release gets no click. Any other
 *  click counts only when no press came before it (a key, or a program); after a drag out of the box it is sent to
 *  whatever holds both ends. */
export function attachLeaving(ed: EditorInstance): void {
	const away = (e: Event, onButton: (button: Element | null) => boolean): void => {
		const v = visits.get(ed);
		if (!v || e.target === v.node || !isElement(e.target) || e.target.closest(STAY)) return;
		const button = e.target.closest(BUTTONS);
		if (!onButton(button && ed.layout.props.contains(button) ? button : null)) return;
		/* A draw may run between two listeners of one event, and what was pressed would be gone from the page. */
		ed.drawAfterEvent();
		leaveTyped(ed);
	};
	ed.listen(ed.root, "pointerdown", (e) => away(e, (button) => !button), true);
	ed.listen(ed.root, "click", (e) => away(e, (button) => !!button || e.detail === 0), true);
}
