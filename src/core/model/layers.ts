/* Rules of the layer panel (K27), kept free of the DOM: what a row says, where a dragged row lands,
 * what a lock does to the selection, and where a floating panel may sit. The panel lists the
 * elements of the page being edited with the top-most one first, so a row's place in the list is the
 * reverse of the element's place in the array. */
import type { PageElement } from "./types";
import { groupMembers } from "./selection";
import { plainText } from "./text";

/** How many characters of an element's text a row shows. */
export const LABEL_MAX = 18;

/** The text part of a row's name: the first 18 characters of the text of a text box or of a shape
 *  that has text, with white space squeezed into single spaces; "" when there is no text. */
export function layerText(el: { type?: unknown; paras?: unknown }): string {
	if (el.type !== "text" && !(el.type === "shape" && el.paras)) return "";
	return plainText(el).replace(/\s+/g, " ").trim().slice(0, LABEL_MAX);
}

/** Moves the element `dragId` next to `targetId` in the array, as dropping a row on another row does:
 *  on the upper half of the row it goes over that element, on the lower half under it. Returns false
 *  (and changes nothing) when the two are the same element or either is not in the list. */
export function reorderLayer(els: PageElement[], dragId: string, targetId: string, upper: boolean): boolean {
	if (dragId === targetId) return false;
	const from = els.findIndex((e) => e.id === dragId);
	if (from < 0 || !els.some((e) => e.id === targetId)) return false;
	const [moved] = els.splice(from, 1);
	if (!moved) return false;
	const to = els.findIndex((e) => e.id === targetId);
	els.splice(upper ? to + 1 : to, 0, moved);
	return true;
}

/** Whether the elements `ids` are at that end of the order already, whatever their order there. */
export function atEnd(els: readonly PageElement[], ids: readonly string[], front: boolean): boolean {
	const moving = els.map((e) => ids.includes(e.id));
	const n = moving.filter(Boolean).length;
	return (front ? moving.slice(moving.length - n) : moving.slice(0, n)).every(Boolean);
}

/** Moves the elements `ids` over (`front`) or under all others; among themselves they keep their order. Returns
 *  false, and changes nothing, when they are there already. */
export function moveToEnd(els: PageElement[], ids: readonly string[], front: boolean): boolean {
	if (atEnd(els, ids, front)) return false;
	const moved = els.filter((e) => ids.includes(e.id));
	const rest = els.filter((e) => !ids.includes(e.id));
	els.splice(0, els.length, ...(front ? [...rest, ...moved] : [...moved, ...rest]));
	return true;
}

/** The vertical extent of one row on screen. */
export interface RowSpan {
	top: number;
	bottom: number;
}

/** Which row a drop at height `y` is on, and whether it is on the row's upper half (the middle line
 *  counts as the lower half); null when `y` is not on any row. */
export function dropRow(rows: readonly RowSpan[], y: number): { index: number; upper: boolean } | null {
	const index = rows.findIndex((r) => y >= r.top && y < r.bottom);
	const row = rows[index];
	if (!row) return null;
	return { index, upper: y < (row.top + row.bottom) / 2 };
}

/** The selection after `id` is locked: a locked element cannot be picked on the slide, so it leaves
 *  the selection, and so do the other members of its group (half a group is never left selected). */
export function selectionAfterLock(els: readonly PageElement[], selIds: readonly string[], id: string): string[] {
	const el = els.find((e) => e.id === id);
	if (!el) return [...selIds];
	const out = new Set(groupMembers(els, el).map((m) => m.id));
	return selIds.filter((s) => !out.has(s));
}

/** Switches the element's `hidden` or `locked` flag: set to true, or removed when it was on. Returns
 *  whether the flag is on afterwards. */
export function toggleFlag(el: PageElement, key: "hidden" | "locked"): boolean {
	if (el[key]) {
		delete el[key];
		return false;
	}
	el[key] = true;
	return true;
}

export interface Place {
	left: number;
	top: number;
}

/** Where a menu of `size` opens for a pointer at `at` (K78): its corner at the pointer, on the other side of the
 *  pointer where it would leave the window, and inside the window in any case. */
export function menuPlace(at: Place, size: { w: number; h: number }, view: { w: number; h: number }): Place {
	return clampPanel({ left: at.left + size.w > view.w ? at.left - size.w : at.left, top: at.top + size.h > view.h ? at.top - size.h : at.top }, size, view);
}

/** Keeps a floating panel of `size` inside a window of `view`: dragged past an edge it stops at that
 *  edge, each side on its own (a panel larger than the window sits at the top left). */
export function clampPanel(at: Place, size: { w: number; h: number }, view: { w: number; h: number }): Place {
	return {
		left: Math.max(0, Math.min(view.w - size.w, at.left)),
		top: Math.max(0, Math.min(view.h - size.h, at.top)),
	};
}
