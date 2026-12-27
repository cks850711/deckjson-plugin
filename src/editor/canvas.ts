/* Pointer input on the slide: pressing selects (Shift, Cmd or Ctrl toggles), pressing on blank
 * space starts a marquee, dragging a pressed element moves the selection and snaps it to the guides
 * (K07). Listeners sit on the instance's slide node; a drag keeps receiving moves outside it
 * through pointer capture instead of listeners on the document.
 *
 * Dragging a handle resizes the selected element, or scales the whole selection from a corner of
 * its group box (K08). The end handles of a line and the yellow dots of a shape are in handles.ts
 * (K09).
 *
 * A second press on the same element within 450 ms and 8 px edits its text in place (K13). It is
 * detected by hand: preventDefault() on pointerdown swallows the native dblclick.
 *
 * A press on a cell of a selected table highlights cells instead (table-cells.ts, K20).
 *
 * A double-click on a table cell edits its text (cell-enter.ts, cell-edit.ts, K21).
 *
 * While text is edited, the first press beside it only ends the edit, but it is also the first press of a
 * double-click (K55).
 *
 * A double-click on a picture starts crop mode, whose presses are taken first (crop.ts, K34).
 *
 * A press on the gray around the slide clears the selection (K51).
 *
 * A press of the right button does nothing here; it opens a menu (context-menu.ts, K78).
 *
 * Extension point, filled by a later item: double-clicking a chart (data). */
import { groupScale, groupStart, resizeElement, scaleElements, type GroupStart, type ResizableElement } from "../core/model/resize";
import { BOX_DIRS, groupBBox, marqueeRect, marqueeSelection, pointerDownAction, type Box, type HandleDir } from "../core/model/selection";
import type { ImageFix } from "../core/model/crop";
import { moveSelection, type MovedPosition } from "../core/model/snap";
import { cloneJson } from "../core/model/util";
import { startCellEditAt } from "./cell-enter";
import { openChart } from "./chart-modal";
import { attachCrop, cropFix, cropFrameMoved, cropMove, cropPress, showCrop, startCrop, type CropDrag } from "./crop";
import { closeGallery } from "./gallery";
import { handleMove, startAdj, startLineEnd, type HandleDrag } from "./handles";
import { openTextNow } from "./edit-blocks";
import type { EditorInstance } from "./instance";
import { drawMarquee } from "./overlay";
import { paintPress } from "./painter";
import { attachContextMenu, isMenuPress } from "./context-menu";
import { capturePointer, hitId, slidePoint, snapGuides } from "./pointer";
import { attachCellButtons, cellButtonOf, cellSelMove, pressCellButton, startCellSel, type CellDrag } from "./table-cells";
import { attachTableGrips, DELETE_ROLES, GRIP_ROLES, pressDeleteArea, startTableDrag, tableDragMove, type TableDrag } from "./table-drag";
import { canEditText, commitTextEdit, startTextEdit } from "./text-edit";
import { isTableEl } from "../core/model/table-structure";
import { isElement, isNode } from "./realm";

export { slidePoint };

/** Double-click limits, as in the reference. */
const DBL_MS = 450;
const DBL_PX = 8;

export type DragState =
	| { type: "marquee"; pointerId: number; ox: number; oy: number; add: boolean; base: string[]; rect: Box | null }
	| {
			type: "move" | "gmove";
			pointerId: number;
			sx: number;
			sy: number;
			/** Bounding box and positions of the dragged elements when the press began. Taken once:
			 *  measured again mid-drag they would already include the drag so far. */
			bb: Box;
			orig: MovedPosition[];
			moved: boolean;
	  }
	| {
			type: "resize";
			pointerId: number;
			sx: number;
			sy: number;
			dir: HandleDir;
			/** The element and its size as drawn, both as they were when the press began. */
			orig: ResizableElement;
			size: { w: number; h: number };
			/** Alt held at the press, or the picture is in crop mode: it may change its aspect ratio. */
			free: boolean;
			/** In crop mode: where the whole picture lies, which the frame's pull leaves alone (K34). */
			fix: ImageFix | null;
			moved: boolean;
	  }
	| {
			type: "gresize";
			pointerId: number;
			sx: number;
			sy: number;
			start: GroupStart;
			orig: ResizableElement[];
			moved: boolean;
	  }
	| HandleDrag
	| CropDrag
	| TableDrag
	| CellDrag;

/** The handle's direction, or null for the end handles of a line (see startLineEnd in handles.ts). */
function handleDir(handle: HTMLElement): HandleDir | null {
	return BOX_DIRS.find((d) => d === handle.dataset.dir) ?? null;
}

/** Pressing a handle starts a resize: of the one selected element, or of the whole selection when
 *  the handle belongs to the group box. */
function startResize(ed: EditorInstance, e: PointerEvent, handle: HTMLElement): void {
	e.preventDefault();
	const dir = handleDir(handle);
	const sel = ed.selected();
	const first = sel[0];
	if (!dir || !first) return;
	const base = { pointerId: e.pointerId, sx: e.clientX, sy: e.clientY, moved: false };
	if (handle.dataset.group && sel.length > 1) {
		ed.drag = { ...base, type: "gresize", start: groupStart(groupBBox(sel, ed.sizeOf), dir), orig: cloneJson(sel) };
	} else if (sel.length === 1) {
		const fix = cropFix(ed, first);
		ed.drag = { ...base, type: "resize", dir, orig: cloneJson(first), size: ed.sizeOf(first), free: e.altKey || fix !== null, fix };
	} else {
		return;
	}
	capturePointer(ed, e);
}

/** Detects the second press of a double-click on an element and opens its editor. Shift, Cmd and
 *  Ctrl presses toggle the selection instead and do not count. */
function doublePress(ed: EditorInstance, e: PointerEvent, id: string | null): boolean {
	const el = id === null ? undefined : ed.elements().find((x) => x.id === id);
	if (!el || el.locked || e.shiftKey || e.metaKey || e.ctrlKey) return false;
	const last = ed.lastPress;
	if (last.id === el.id && e.timeStamp - last.t < DBL_MS && Math.hypot(e.clientX - last.x, e.clientY - last.y) < DBL_PX) {
		ed.lastPress = { id: null, t: 0, x: 0, y: 0 };
		/* Without this the press moves focus to the body and the new editor would lose it at once. */
		e.preventDefault();
		ed.setSelection([el.id]);
		if (canEditText(el)) {
			startTextEdit(ed, el);
			openTextNow(ed);
		} else if (isTableEl(el)) startCellEditAt(ed, e, el);
		else if (el.type === "image") startCrop(ed, el);
		else if (el.type === "chart") openChart(ed, el);
		return true;
	}
	ed.lastPress = { id: el.id, t: e.timeStamp, x: e.clientX, y: e.clientY };
	return false;
}

/** A press while text is being edited; returns whether it is dealt with. It is left to the browser: on the
 *  text it moves the caret, beside it it takes the focus away, which ends the edit a moment later. */
function pressWhileEditing(ed: EditorInstance, e: PointerEvent): boolean {
	const root = (ed.textEdit ?? ed.cellEdit)?.root;
	if (root && (ed.textEdit ?? ed.cellEdit)?.leaving === root) {
		/* An earlier press has taken the focus, and only the timer that ends the edit has not run yet
		   (a slow draw holds it up): this press is not one on text being edited any more. */
		commitTextEdit(ed);
		return false;
	}
	const counts = !(isNode(e.target) && root?.contains(e.target)) && !e.shiftKey && !e.metaKey && !e.ctrlKey;
	ed.lastPress = { id: counts ? hitId(ed, e.target) : null, t: e.timeStamp, x: e.clientX, y: e.clientY };
	return true;
}

/* A press that is cancelled with preventDefault() no longer moves focus, which the browser would
 * have taken from whatever held it. Another tab's text block that is being edited holds it too
 * (two tabs side by side), and keeps taking keys unless the press takes the focus for this editor
 * (which also keeps a paste coming to it, K12). */
function releaseFocus(ed: EditorInstance): void {
	ed.focusEditor();
}

/** A press on one of the editing aids drawn over the slide (table grips, the cell buttons, resize handles,
 *  yellow dots, line ends): starts what the aid does and returns true. */
function pressAid(ed: EditorInstance, e: PointerEvent): boolean {
	const target = isElement(e.target) ? e.target : null;
	const handle = target?.closest<HTMLElement>('[data-role="handle"]');
	const dot = target?.closest<HTMLElement>('[data-role="adj-handle"]');
	const grip = target?.closest<HTMLElement>(GRIP_ROLES.map((r) => `[data-role="${r}"]`).join(","));
	const area = target?.closest<HTMLElement>(DELETE_ROLES.map((r) => `[data-role="${r}"]`).join(","));
	if (grip || area) {
		releaseFocus(ed);
		if (grip) startTableDrag(ed, e, grip);
		else if (area) pressDeleteArea(ed, e, area);
		return true;
	}
	const cellButton = cellButtonOf(target);
	if (cellButton) {
		releaseFocus(ed);
		pressCellButton(ed, e, cellButton);
		return true;
	}
	if (handle || dot) {
		releaseFocus(ed);
		if (dot) startAdj(ed, e, dot);
		else if (handle?.dataset.end) startLineEnd(ed, e, handle);
		else if (handle) startResize(ed, e, handle);
		return true;
	}
	return false;
}

function onDown(ed: EditorInstance, e: PointerEvent): void {
	closeGallery(ed);
	/* Left to the browser, which moves the focus and then asks for a menu; what is pressed is dealt with there. */
	if (isMenuPress(ed, e)) {
		ed.lastPress = { id: null, t: 0, x: 0, y: 0 };
		return;
	}
	if (ed.editing !== null && pressWhileEditing(ed, e)) return;
	/* The format painter is armed (K28): the press paints the element under it, or puts the painter down. */
	if (ed.propsState.painter) {
		e.preventDefault();
		releaseFocus(ed);
		paintPress(ed, hitId(ed, e.target));
		return;
	}
	/* A picture in crop mode takes the press inside it (a pan); a press elsewhere ends the mode first (K34). */
	if (cropPress(ed, e, hitId(ed, e.target))) return;
	/* A selection made with the mouse opens the panel on its layout tab (props-state.ts). */
	ed.propsState.clicked = true;
	if (pressAid(ed, e)) return;
	const hit = hitId(ed, e.target);
	if (doublePress(ed, e, hit)) return;
	if (startCellSel(ed, e, hit)) return;
	const action = pointerDownAction({ hitId: hit, selIds: ed.selIds, elements: ed.elements(), shift: e.shiftKey, meta: e.metaKey, ctrl: e.ctrlKey });
	if (action.kind === "toggle") {
		ed.setSelection(action.selection);
		return;
	}
	if (action.kind === "select") {
		ed.setSelection(action.selection);
		const sel = ed.selected();
		const orig = sel.map((el) => ({ id: el.id, x: Number(el.x), y: Number(el.y) }));
		ed.drag = { type: action.drag, pointerId: e.pointerId, sx: e.clientX, sy: e.clientY, bb: groupBBox(sel, ed.sizeOf), orig, moved: false };
	} else {
		const p = slidePoint(ed, e);
		const base = action.selection;
		ed.setSelection(action.selection);
		ed.drag = { type: "marquee", pointerId: e.pointerId, ox: p.x, oy: p.y, add: action.add, base, rect: null };
	}
	/* Without this the press moves focus to the body (and would end in-place editing). */
	e.preventDefault();
	releaseFocus(ed);
	capturePointer(ed, e);
}

/** A press on the gray around the slide (K51) does to the selection what a press on a blank spot of the
 *  slide does, but starts no marquee; what is being typed is kept and its editing ends first. The
 *  scrollbars of the scroll area send their presses to it too, and are left alone. */
function onGrayDown(ed: EditorInstance, e: PointerEvent): void {
	const { scroll, outer } = ed.layout;
	if (e.button !== 0 || (e.target !== scroll && e.target !== outer)) return;
	if (e.target === scroll) {
		const box = scroll.getBoundingClientRect();
		if (e.clientX - box.left >= scroll.clientWidth || e.clientY - box.top >= scroll.clientHeight) return;
	}
	e.preventDefault();
	/* The focus leaves the block while it is still editable, as with a press on the slide: an input
	   method then finishes what it is composing, and only after that is the text read back. */
	releaseFocus(ed);
	if (ed.editing !== null) commitTextEdit(ed);
	closeGallery(ed);
	if (ed.propsState.painter) {
		paintPress(ed, null);
		return;
	}
	cropPress(ed, e, null);
	ed.propsState.clicked = true;
	ed.setSelection(pointerDownAction({ hitId: null, selIds: ed.selIds, elements: ed.elements(), shift: e.shiftKey, meta: e.metaKey, ctrl: e.ctrlKey }).selection);
}

function onMove(ed: EditorInstance, e: PointerEvent): void {
	const d = ed.drag;
	if (!d || d.pointerId !== e.pointerId) return;
	if (d.type === "marquee") {
		const p = slidePoint(ed, e);
		d.rect = marqueeRect(d.ox, d.oy, p.x, p.y);
		drawMarquee(ed, d.rect);
		return;
	}
	if (d.type === "lineEnd" || d.type === "adj") {
		handleMove(ed, d, e);
		return;
	}
	if (d.type === "crop") {
		cropMove(ed, d, e);
		return;
	}
	if (d.type === "tcol" || d.type === "trow") {
		tableDragMove(ed, d, e);
		return;
	}
	if (d.type === "cellsel") {
		cellSelMove(ed, d, e);
		return;
	}
	const dx = (e.clientX - d.sx) / ed.zoom;
	const dy = (e.clientY - d.sy) / ed.zoom;
	if (d.type === "resize" || d.type === "gresize") {
		resizeMove(ed, d, dx, dy);
		return;
	}
	if (!d.moved) ed.commitUndo();
	const els = ed.elements();
	const moved = moveSelection(d.orig, d.bb, dx, dy, snapGuides(ed), ed.zoom);
	const touched = [];
	for (const m of moved) {
		const el = els.find((x) => x.id === m.id);
		if (!el) continue;
		el.x = m.x;
		el.y = m.y;
		touched.push(el);
	}
	d.moved = true;
	/* Only the boxes move while the pointer is down; the page is drawn again on release. */
	ed.placeBoxes(touched);
	ed.setSelection(ed.selIds);
}

function resizeMove(ed: EditorInstance, d: Extract<DragState, { type: "resize" | "gresize" }>, dx: number, dy: number): void {
	if (!d.moved) ed.commitUndo();
	const els = ed.elements();
	const guides = snapGuides(ed);
	let patches: { id: string; patch: Record<string, unknown> }[];
	if (d.type === "resize") {
		/* The panel's lock and font sync are the same settings as the shell's. */
		const opts = { ratioLock: ed.settings.ratioLock === true || ed.propsState.ratioLock, fontSync: ed.settings.fontSync === true || ed.propsState.fontSync, free: d.free };
		patches = [{ id: d.orig.id, patch: resizeElement(d.orig, d.size, d.dir, dx, dy, guides, ed.zoom, opts) }];
	} else {
		const s = groupScale(d.start, dx, dy, guides, ed.zoom);
		patches = scaleElements(d.orig, d.start.anchor, s, s);
	}
	const touched = [];
	for (const { id, patch } of patches) {
		const el = els.find((x) => x.id === id);
		if (!el) continue;
		Object.assign(el, patch);
		if (d.type === "resize" && d.fix) cropFrameMoved(el, d.orig, d.dir, d.fix);
		touched.push(el);
	}
	d.moved = true;
	/* The boxes follow at once; the page is drawn again as fast as it can be (shapes, text and
	   tables are drawn at their size, so they need it), and finally on release. */
	ed.placeBoxes(touched);
	ed.setSelection(ed.selIds);
	if (d.type === "resize" && d.fix) for (const el of touched) showCrop(ed, el);
	else ed.renderLive();
}

function onUp(ed: EditorInstance, e: PointerEvent, apply: boolean): void {
	const d = ed.drag;
	if (!d || d.pointerId !== e.pointerId) return;
	ed.drag = null;
	if (d.type !== "marquee") {
		if (d.moved) void ed.render();
		return;
	}
	drawMarquee(ed, null);
	if (!apply || !d.rect) return;
	const sel = marqueeSelection({ rect: d.rect, base: d.base, add: d.add, elements: ed.elements(), sizeOf: ed.sizeOf });
	if (sel) ed.setSelection(sel);
}

export function attachCanvas(ed: EditorInstance): void {
	const slide = ed.layout.slide;
	ed.listen(slide, "pointerdown", (e) => onDown(ed, e));
	ed.listen(ed.layout.scroll, "pointerdown", (e) => onGrayDown(ed, e));
	ed.listen(slide, "pointermove", (e) => onMove(ed, e));
	ed.listen(slide, "pointerup", (e) => onUp(ed, e, true));
	ed.listen(slide, "pointercancel", (e) => onUp(ed, e, false));
	attachTableGrips(ed);
	attachCellButtons(ed);
	attachCrop(ed);
	attachContextMenu(ed);
}
