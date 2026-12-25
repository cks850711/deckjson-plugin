/* Resizing with the selection handles, free of the DOM so it can be tested in Node: one element
 * dragged by one of its eight handles (with rotation, minimum sizes, snapping, aspect lock and font
 * sync), and a group dragged by a corner (one uniform scale about the opposite corner, applied to
 * positions, sizes, fonts and line widths).
 *
 * Every function works from the snapshot taken when the press began and returns a patch of the
 * fields that change; the editor assigns it to the live element. Nothing here mutates its input. */
import { scaleCells, scaleChartOption, scaleParas, round1 } from "./scale-content";
import type { HandleDir, Box } from "./selection";
import { isLineEl } from "./shapes";
import { snapEdgeX, snapEdgeY, type SnapGuides } from "./snap";

/** The fields of a page element resizing reads. */
export interface ResizableElement {
	id: string;
	type: unknown;
	x?: unknown;
	y?: unknown;
	w?: unknown;
	h?: unknown;
	rot?: unknown;
	shape?: unknown;
	colW?: unknown;
	rowH?: unknown;
	cells?: unknown;
	paras?: unknown;
	linePt?: unknown;
	option?: unknown;
}

/** Fields to assign to an element. */
export type ElementPatch = Record<string, unknown>;

export interface ResizeOptions {
	/** Keep the width-to-height ratio (images always do). */
	ratioLock?: boolean;
	/** Scale font sizes with the box. */
	fontSync?: boolean;
	/** Alt held: let an image change its ratio. */
	free?: boolean;
}

const MIN_W = 16;
const MIN_H = 12;
const MIN_GROUP_SCALE = 0.05;
const MIN_GROUP_W = 4;
const MIN_GROUP_CELL = 8;

/** Whole pixels; `+ 0` turns -0 into 0 so a patch never carries a negative zero. */
const int = (v: number): number => Math.round(v) + 0;
const nums = (v: unknown): number[] => (Array.isArray(v) ? v.map(Number) : []);

interface Frame {
	cos: number;
	sin: number;
	rotated: boolean;
}

/** The drag as seen in the element's own, unrotated frame. */
function localDelta(dx: number, dy: number, f: Frame): { x: number; y: number } {
	return { x: dx * f.cos + dy * f.sin, y: -dx * f.sin + dy * f.cos };
}

interface Edges {
	e: boolean;
	w: boolean;
	s: boolean;
	n: boolean;
}

const edgesOf = (dir: HandleDir): Edges => ({ e: dir.includes("e"), w: dir.includes("w"), s: dir.includes("s"), n: dir.includes("n") });

/* Snapping puts the moving edge on a guide and turns that back into a drag distance. Only when the
   element is not rotated: a rotated element's edges are not parallel to the guides, and snapping
   them only makes the handle feel off. */
function snapLocal(d: { x: number; y: number }, box: Box, ed: Edges, guides: SnapGuides, zoom: number, grid: number | undefined): { x: number; y: number } {
	let { x, y } = d;
	if (ed.e) x = snapEdgeX(box.x + box.w + x, guides, zoom, grid) - (box.x + box.w);
	if (ed.w) x = snapEdgeX(box.x + x, guides, zoom, grid) - box.x;
	if (ed.s) y = snapEdgeY(box.y + box.h + y, guides, zoom, grid) - (box.y + box.h);
	if (ed.n) y = snapEdgeY(box.y + y, guides, zoom, grid) - box.y;
	return { x, y };
}

/** New size and the direction of the corner (or edge midpoint) that stays where it is. */
function newSize(box: Box, ed: Edges, d: { x: number; y: number }, lock: boolean, minH: number): { w: number; h: number; signX: number; signY: number } {
	let { w, h } = box;
	let signX = 0;
	let signY = 0;
	if (ed.e) {
		w = box.w + d.x;
		signX = -1;
	}
	if (ed.w) {
		w = box.w - d.x;
		signX = 1;
	}
	if (ed.s) {
		h = box.h + d.y;
		signY = -1;
	}
	if (ed.n) {
		h = box.h - d.y;
		signY = 1;
	}
	if (lock && box.w > 0 && box.h > 0) {
		const ratio = box.w / box.h;
		if (Math.abs(d.x) >= Math.abs(d.y)) h = w / ratio;
		else w = h * ratio;
	}
	return { w: Math.max(MIN_W, w), h: Math.max(minH, h), signX, signY };
}

/** Top-left corner that leaves the fixed corner at the same place on screen: the fixed corner is
 *  turned about the box centre with the element, before and after. */
function anchoredOrigin(box: Box, n: { w: number; h: number; signX: number; signY: number }, f: Frame): { x: number; y: number } {
	const turn = (vx: number, vy: number) => ({ x: vx * f.cos - vy * f.sin, y: vx * f.sin + vy * f.cos });
	const before = turn((n.signX * box.w) / 2, (n.signY * box.h) / 2);
	const after = turn((n.signX * n.w) / 2, (n.signY * n.h) / 2);
	return { x: box.x + box.w / 2 + before.x - after.x - n.w / 2, y: box.y + box.h / 2 + before.y - after.y - n.h / 2 };
}

/** What the new box changes inside the element: a table's columns and rows, fonts when they follow
 *  the box, a chart's drawing layer. `factor` is the square root of the area ratio. */
function contentPatch(orig: ResizableElement, box: Box, next: { w: number; h: number }, fontSync: boolean): ElementPatch {
	const factor = box.w > 0 && box.h > 0 ? Math.sqrt((next.w * next.h) / (box.w * box.h)) : 1;
	const patch: ElementPatch = {};
	if (orig.type === "table") {
		const fw = box.w > 0 ? next.w / box.w : 1;
		const fh = box.h > 0 ? next.h / box.h : 1;
		patch.colW = nums(orig.colW).map((v) => Math.max(MIN_W, Math.round(v * fw)));
		patch.rowH = nums(orig.rowH).map((v) => Math.max(MIN_H, Math.round(v * fh)));
		if (fontSync && Array.isArray(orig.cells)) patch.cells = scaleCells(orig.cells, factor);
		return patch;
	}
	if (fontSync && Array.isArray(orig.paras)) patch.paras = scaleParas(orig.paras, factor);
	return patch;
}

/** The element after one of its handles was dragged by (dx, dy) slide pixels from where the press
 *  began. `size` is the element's size as drawn then (a table's drawn height, not the sum of its
 *  rows). Minimum size is 16 by 12 (a line may be flat). */
export function resizeElement(orig: ResizableElement, size: { w: number; h: number }, dir: HandleDir, dx: number, dy: number, guides: SnapGuides, zoom: number, opts: ResizeOptions = {}, gridStep?: number): ElementPatch {
	const deg = Number(orig.rot) || 0;
	const frame: Frame = { cos: Math.cos((deg * Math.PI) / 180), sin: Math.sin((deg * Math.PI) / 180), rotated: deg !== 0 };
	const box: Box = { x: Number(orig.x), y: Number(orig.y), w: size.w, h: size.h };
	const line = isLineEl(orig);
	const lock = !opts.free && (orig.type === "image" || (!!opts.ratioLock && !line));
	const ed = edgesOf(dir);
	let d = localDelta(dx, dy, frame);
	if (!frame.rotated && !lock) d = snapLocal(d, box, ed, guides, zoom, gridStep);
	const next = newSize(box, ed, d, lock, line ? 0 : MIN_H);
	/* Placed by the size it is stored with, so the side that stays does not move by a pixel now and then. */
	const origin = anchoredOrigin(box, orig.type === "table" ? next : { ...next, w: int(next.w), h: int(next.h) }, frame);
	const patch: ElementPatch = { x: int(origin.x), y: int(origin.y), ...contentPatch(orig, box, next, !!opts.fontSync) };
	if (orig.type === "table") return patch;
	patch.w = int(next.w);
	patch.h = int(next.h);
	const option = scaleChartOption(orig.option, Number(patch.w) / box.w, Number(patch.h) / box.h);
	if (option !== undefined) patch.option = option;
	return patch;
}

export interface GroupStart {
	/** The corner that stays: opposite the handle. */
	anchor: { x: number; y: number };
	/** The corner the handle sits on. */
	ox: number;
	oy: number;
}

export function groupStart(bb: Box, dir: HandleDir): GroupStart {
	const ed = edgesOf(dir);
	return {
		anchor: { x: ed.w ? bb.x + bb.w : bb.x, y: ed.n ? bb.y + bb.h : bb.y },
		ox: ed.w ? bb.x : bb.x + bb.w,
		oy: ed.n ? bb.y : bb.y + bb.h,
	};
}

/** The one scale a group takes while its corner is dragged by (dx, dy). A group keeps its shape, so
 *  the two axes cannot both land on a guide; the axis the pointer moved more decides, and that edge
 *  snaps. Dragging past the anchor mirrors the scale (the group does not flip), and it never drops
 *  below 0.05. */
export function groupScale(start: GroupStart, dx: number, dy: number, guides: SnapGuides, zoom: number, gridStep?: number): number {
	const nx = snapEdgeX(start.ox + dx, guides, zoom, gridStep);
	const ny = snapEdgeY(start.oy + dy, guides, zoom, gridStep);
	const sx = Math.abs(nx - start.anchor.x) / (Math.abs(start.ox - start.anchor.x) || 1);
	const sy = Math.abs(ny - start.anchor.y) / (Math.abs(start.oy - start.anchor.y) || 1);
	return Math.max(MIN_GROUP_SCALE, Math.abs(dx) >= Math.abs(dy) ? sx : sy);
}

export interface ScaledElement {
	id: string;
	patch: ElementPatch;
}

function scaleOne(o: ResizableElement, a: { x: number; y: number }, sx: number, sy: number, s: number, scaleFont: boolean): ElementPatch {
	const patch: ElementPatch = { x: int(a.x + (Number(o.x) - a.x) * sx), y: int(a.y + (Number(o.y) - a.y) * sy) };
	if (o.type === "table") {
		patch.colW = nums(o.colW).map((v) => Math.max(MIN_GROUP_CELL, Math.round(v * sx)));
		patch.rowH = nums(o.rowH).map((v) => Math.max(MIN_GROUP_CELL, Math.round(v * sy)));
		if (scaleFont && Array.isArray(o.cells)) patch.cells = scaleCells(o.cells, s);
	} else if (Number.isFinite(Number(o.w)) && Number.isFinite(Number(o.h))) {
		patch.w = Math.max(isLineEl(o) ? 0 : MIN_GROUP_W, int(Number(o.w) * sx));
		patch.h = Math.max(0, int(Number(o.h) * sy));
		const option = scaleChartOption(o.option, Number(patch.w) / Number(o.w), Number(patch.h) / Number(o.h));
		if (option !== undefined) patch.option = option;
	}
	if (scaleFont && Array.isArray(o.paras)) patch.paras = scaleParas(o.paras, s);
	if (o.linePt !== undefined && o.linePt !== null) patch.linePt = round1(Number(o.linePt) * s);
	return patch;
}

/** Every member scaled about `anchor`: positions and sizes by (sx, sy), fonts and line widths by
 *  the square root of their product (the same factor a single element gets from its area ratio).
 *  Rotation is not part of it: a member's box is scaled as drawn before rotating. */
export function scaleElements(orig: readonly ResizableElement[], anchor: { x: number; y: number }, sx: number, sy: number, scaleFont = true): ScaledElement[] {
	const s = Math.sqrt(Math.abs(sx * sy)) || 1;
	return orig.map((o) => ({ id: o.id, patch: scaleOne(o, anchor, sx, sy, s, scaleFont) }));
}
