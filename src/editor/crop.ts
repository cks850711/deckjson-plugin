/* Crop mode of a picture (K34). A double-click on a picture, or the panel's Crop button, starts it; the
 * whole picture is then shown faded with a bright window on the frame. Dragging inside the window
 * reframes the picture, the wheel zooms, and pulling a corner or a side (K79) of the frame moves only the
 * window (the picture stays where it was drawn). Enter, Escape, the panel button and a press outside the picture
 * all just end it: every change was written as it was made, and taking one back is Undo.
 *
 * The rules (view, limits, edges) are in core/model/crop.ts. The crop-mode state is the id of the
 * picture, kept per instance; it is not part of the deck. The aids on the drawn picture (the faded
 * copy, the bright window, the thirds) are added after each draw by drawCrop(). */
import { alongPicture, cropOfView, cropView, fixedFrameCrop, pannedView, setCrop, zoomedView, type CropView, type ImageFix } from "../core/model/crop";
import { pullCropEdges } from "../core/model/crop-pull";
import { normCrop } from "../core/model/normalize-media";
import type { ResizableElement } from "../core/model/resize";
import type { HandleDir } from "../core/model/selection";
import { cropOf, imgGeom } from "../core/render/media";
import type { ImageElement, PageElement } from "../core/model/types";
import { h } from "./dom";
import type { EditorInstance } from "./instance";
import { syncPageJson } from "./page-json";
import { capturePointer } from "./pointer";
import { isElement } from "./realm";

export type CropDrag = { type: "crop"; pointerId: number; sx: number; sy: number; id: string; start: CropView; moved: boolean };

const sessions = new WeakMap<EditorInstance, string>();

const isImage = (el: PageElement | undefined): el is ImageElement => el?.type === "image";

/** The picture that is in crop mode, or null. A picture that is no longer on the open page (another page
 *  was opened, or an undo took it away) ends the mode. */
export function croppingEl(ed: EditorInstance): ImageElement | null {
	const id = sessions.get(ed);
	if (id === undefined) return null;
	const el = ed.elements().find((e) => e.id === id);
	if (isImage(el)) return el;
	sessions.delete(ed);
	return null;
}

export const cropId = (ed: EditorInstance): string | null => croppingEl(ed)?.id ?? null;

/** Enters crop mode on `el`. Entering changes nothing about the framing. */
export function startCrop(ed: EditorInstance, el: PageElement): void {
	if (!isImage(el)) return;
	ed.commitUndo();
	normCrop(el as unknown as Record<string, unknown>);
	sessions.set(ed, el.id);
	void ed.render();
}

/** Ends crop mode (nothing is undone). `draw` false when the caller draws anyway. */
export function endCrop(ed: EditorInstance, draw = true): void {
	if (!sessions.delete(ed)) return;
	if (draw) void ed.render();
	syncPageJson(ed);
}

/** Enter and Escape end crop mode. They are taken even with the selection empty. */
export function cropKey(ed: EditorInstance, e: KeyboardEvent): boolean {
	if ((e.key !== "Enter" && e.key !== "Escape") || !croppingEl(ed)) return false;
	e.preventDefault();
	endCrop(ed);
	return true;
}

/** The picture's own place on the slide as drawn now: the fixed point while the frame is pulled. */
export function cropFix(ed: EditorInstance, el: PageElement): ImageFix | null {
	if (!isImage(el) || croppingEl(ed)?.id !== el.id) return null;
	const g = imgGeom(el, cropOf(el));
	return { ix: el.x + g.left, iy: el.y + g.top, dw: g.dw, dh: g.dh };
}

/** After the handle `dir` moved the frame of `el`, which was `before` when it was pressed: the picture stays, so the crop
 *  and the frame follow from where it is. `fix` knows nothing of a turn or a flip, and a side alone must not touch
 *  the other sides, so only the corners of an upright picture go by it. */
export function cropFrameMoved(el: PageElement, before: ResizableElement, dir: HandleDir, fix: ImageFix): void {
	if (!isImage(el)) return;
	const orig = before as ImageElement;
	const rot = Number(orig.rot) || 0;
	const upright = !rot && !orig.flipH && !orig.flipV;
	const { x, y, w, h: tall } = el;
	const r = upright && dir.length === 2
		? fixedFrameCrop({ x, y, w, h: tall }, fix)
		: pullCropEdges({ x: orig.x, y: orig.y, w: orig.w, h: orig.h, rot, flipH: !!orig.flipH, flipV: !!orig.flipV, crop: cropOf(orig) }, dir, { w, h: tall });
	Object.assign(el, r.frame);
	setCrop(el, r.crop);
}

/** Moves the picture inside its frame without drawing the page again (the drawn images only). A drag in crop mode
 *  shows itself this way: drawing the page on every move left out the faded picture and the thirds, which are added
 *  after a draw, for a moment each time, and the whole picture flickered (K66). */
export function showCrop(ed: EditorInstance, el: PageElement): void {
	const box = ed.boxOf(el.id);
	if (!box || !isImage(el)) return;
	const g = imgGeom(el, cropOf(el));
	const css = `width:${String(g.dw)}px;height:${String(g.dh)}px;left:${String(g.left)}px;top:${String(g.top)}px`;
	for (const im of Array.from(box.querySelectorAll<HTMLElement>(".imgc img"))) im.style.cssText = css;
}

/** A press on the slide while a picture is in crop mode. Inside that picture it starts a pan (true).
 *  On a handle it is left to the resize (false). Anywhere else it ends crop mode and the press goes on
 *  as it would have (false). */
export function cropPress(ed: EditorInstance, e: PointerEvent, hit: string | null): boolean {
	const el = croppingEl(ed);
	if (!el) return false;
	const target = isElement(e.target) ? e.target : null;
	if (target?.closest('[data-role="handle"], [data-role="adj-handle"]')) return false;
	if (hit !== el.id) {
		endCrop(ed);
		return false;
	}
	e.preventDefault();
	ed.focusEditor();
	ed.drag = { type: "crop", pointerId: e.pointerId, sx: e.clientX, sy: e.clientY, id: el.id, start: cropView(cropOf(el)), moved: false };
	capturePointer(ed, e);
	return true;
}

/** The pointer moved while the picture is dragged: the same step of the undo history for the whole drag. */
export function cropMove(ed: EditorInstance, d: CropDrag, e: PointerEvent): void {
	const el = croppingEl(ed);
	if (!el || el.id !== d.id) return;
	if (!d.moved) ed.commitUndo();
	d.moved = true;
	const [dx, dy] = alongPicture((e.clientX - d.sx) / ed.zoom, (e.clientY - d.sy) / ed.zoom, el);
	setCrop(el, cropOfView(pannedView(d.start, dx, dy, el.w, el.h)));
	showCrop(ed, el);
}

function onWheel(ed: EditorInstance, e: WheelEvent): void {
	/* Ctrl and the wheel is the view's zoom (view.ts). */
	if (e.ctrlKey) return;
	const el = croppingEl(ed);
	if (!el) return;
	e.preventDefault();
	setCrop(el, cropOfView(zoomedView(cropView(cropOf(el)), e.deltaY)));
	showCrop(ed, el);
}

export function attachCrop(ed: EditorInstance): void {
	ed.listen(ed.layout.slide, "wheel", (e) => onWheel(ed, e), { passive: false });
}

/** Adds the crop aids to the drawn picture: the faded whole picture (the picture's own image), a bright
 *  copy in a window the size of the frame, and the thirds frame. Drawn again after every draw of the
 *  page; does nothing when they are there already. */
export function drawCrop(ed: EditorInstance): void {
	const el = croppingEl(ed);
	const box = el ? ed.boxOf(el.id) : undefined;
	const wrap = box?.querySelector<HTMLElement>(".imgc");
	const img = wrap?.querySelector("img");
	if (!el || !box || !wrap || !img || wrap.querySelector('[data-role="crop-window"]')) return;
	box.classList.add("dje-cropping");
	box.dataset.cropping = "true";
	const bright = img.cloneNode(true);
	img.dataset.role = "crop-image";
	const win = h(ed.doc, "div", { cls: "dje-cropwin", role: "crop-window" }, [bright]);
	wrap.append(win, h(ed.doc, "div", { cls: "dje-cropfrm" }));
}
