/* The floating panels (chart window, layer list) and moving them by their title bar.
 *
 * They are `position: fixed`, but their left and top do not have to count from the window: inside Obsidian's tab
 * (`.workspace-leaf` has `contain: strict`, 1.13.7) they count from the tab, and so does where they are clipped. Pointer
 * positions and getBoundingClientRect() count from the window, so every position is moved into that frame first. Writing
 * window positions into left/top made a panel jump by the tab's offset (the width of the file list) at each drag. */

import { clampPanel, type Place } from "../core/model/layers";
import { h } from "./dom";
import type { EditorInstance } from "./instance";
import { isElement } from "./realm";

/** The box that fixed children of `parent` count from, measured with a child that fills it. */
export function frameOf(ed: EditorInstance, parent: HTMLElement): { left: number; top: number; w: number; h: number } {
	const probe = h(ed.doc, "div", { cls: "dje-drag-frame", role: "drag-frame" });
	parent.appendChild(probe);
	const r = probe.getBoundingClientRect();
	probe.remove();
	if (r.width > 0 && r.height > 0) return { left: r.left, top: r.top, w: r.width, h: r.height };
	/* No layout to measure (nothing is shown): the window. */
	return { left: 0, top: 0, w: ed.win.innerWidth, h: ed.win.innerHeight };
}

/** Puts the panel at `at` (a position in the window), pulled back so that all of it stays in its frame. */
function placeAt(ed: EditorInstance, panel: HTMLElement, at: Place, size: { w: number; h: number }): void {
	const frame = frameOf(ed, panel.parentElement ?? ed.root);
	const inside = clampPanel({ left: at.left - frame.left, top: at.top - frame.top }, size, frame);
	panel.style.left = `${String(inside.left)}px`;
	panel.style.top = `${String(inside.top)}px`;
}

/** A tab or window that got smaller while a moved panel was closed must not leave it out of reach. */
export function keepPanelInFrame(ed: EditorInstance, panel: HTMLElement): void {
	if (panel.style.left === "") return;
	const r = panel.getBoundingClientRect();
	placeAt(ed, panel, r, { w: r.width, h: r.height });
}

/** Room left between a docked panel and what is next to it: the toolbar, an edge of its frame. */
const GAP = 8;

/** Fits a panel into its frame. One that was never dragged gets its top just under `bar`, however many rows the
 *  bar takes, and ends inside the frame (K81); when it does not fit where the stylesheet puts it from the right, it
 *  goes to the left edge (K87). One that was `moved` stays where it is, pulled back as far as it has to be.
 *  Nothing is done when there is no layout to measure. */
export function dockPanel(ed: EditorInstance, panel: HTMLElement, bar: HTMLElement, moved: boolean): void {
	const frame = frameOf(ed, panel.parentElement ?? ed.root);
	const r = bar.getBoundingClientRect();
	if (r.height <= 0) return;
	const top = Math.round(r.bottom - frame.top) + GAP;
	const s = panel.style;
	/* The frame is the tab, not the window that vw and vh in the stylesheet count from. */
	s.maxHeight = `${String(Math.max(0, frame.h - top - GAP))}px`;
	s.maxWidth = `${String(Math.max(0, frame.w - 2 * GAP))}px`;
	if (moved) {
		keepPanelInFrame(ed, panel);
		return;
	}
	s.top = `${String(top)}px`;
	s.left = s.right = "";
	if (panel.getBoundingClientRect().left - frame.left >= GAP) return;
	s.left = `${String(GAP)}px`;
	s.right = "auto";
}

/** Lets `head` drag `panel`. A press on a button in the title bar is not a drag. */
export function attachPanelDrag(ed: EditorInstance, head: HTMLElement, panel: HTMLElement, movedClass: string): void {
	let drag: { id: number; dx: number; dy: number; w: number; h: number } | null = null;
	ed.listen(head, "pointerdown", (e) => {
		if (e.button !== 0 || (isElement(e.target) && e.target.closest("button"))) return;
		const r = panel.getBoundingClientRect();
		drag = { id: e.pointerId, dx: e.clientX - r.left, dy: e.clientY - r.top, w: r.width, h: r.height };
		/* From here on only left and top place it (the stylesheet's default is right and top). */
		panel.classList.add(movedClass);
		placeAt(ed, panel, r, drag);
		try {
			head.setPointerCapture(e.pointerId);
		} catch {
			/* Without capture the drag still works while the pointer stays over the title bar. */
		}
	});
	ed.listen(head, "pointermove", (e) => {
		if (!drag || e.pointerId !== drag.id) return;
		placeAt(ed, panel, { left: e.clientX - drag.dx, top: e.clientY - drag.dy }, drag);
	});
	const end = (e: PointerEvent): void => {
		if (drag && e.pointerId === drag.id) drag = null;
	};
	ed.listen(head, "pointerup", end);
	ed.listen(head, "pointercancel", end);
}
