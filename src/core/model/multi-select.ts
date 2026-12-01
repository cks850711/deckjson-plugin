/* What the panel does to a selection of several elements (K17), free of the DOM: aligning to the
 * selection's bounding box, spreading with equal gaps, moving and centring the box on the slide,
 * and scaling the elements from the box. Positions come out as whole pixels; the editor assigns
 * what is returned to the live elements. A line counts with the height it has (none); rotation is
 * not part of an element's box, as in the reference implementation. */
import { scaleElements, type ElementPatch, type ResizableElement } from "./resize";
import type { Box, SelectableElement, SizeOf } from "./selection";
import { groupBBox } from "./selection";

export type Axis = "h" | "v";
export type AlignMode = "start" | "middle" | "end";

/** One element's new position along an axis (x for "h", y for "v"). */
export interface Placed {
	id: string;
	at: number;
}

/** Whole pixels; `+ 0` turns -0 into 0. */
const int = (v: number): number => Math.round(v) + 0;

const sizeAlong = (size: { w: number; h: number }, axis: Axis): number => (axis === "h" ? size.w : size.h);
const startOf = (el: SelectableElement, axis: Axis): number => Number(axis === "h" ? el.x : el.y);

/** Puts every element's start, middle or end on that of the selection's bounding box. */
export function alignAxis(els: readonly SelectableElement[], sizeOf: SizeOf, axis: Axis, mode: AlignMode): Placed[] {
	const bb = groupBBox(els, sizeOf);
	const origin = axis === "h" ? bb.x : bb.y;
	const span = sizeAlong(bb, axis);
	return els.map((el) => {
		const own = sizeAlong(sizeOf(el), axis);
		const at = mode === "start" ? origin : mode === "middle" ? origin + (span - own) / 2 : origin + span - own;
		return { id: el.id, at: int(at) };
	});
}

/** Spreads three or more elements with equal gaps, keeping the first and the last by position. The
 *  span runs from the first one's start to the end of the last one by position (not of whichever
 *  reaches furthest); each position is rounded on its own while the gap keeps its fraction. Null
 *  when there are fewer than three. */
export function distributeAxis(els: readonly SelectableElement[], sizeOf: SizeOf, axis: Axis): Placed[] | null {
	if (els.length < 3) return null;
	const items = els.map((el) => ({ id: el.id, start: startOf(el, axis), len: sizeAlong(sizeOf(el), axis) }));
	items.sort((a, b) => a.start - b.start);
	const first = items[0];
	const last = items[items.length - 1];
	if (!first || !last) return null;
	const total = items.reduce((sum, o) => sum + o.len, 0);
	const gap = (last.start + last.len - first.start - total) / (items.length - 1);
	let cur = first.start;
	return items.map((o) => {
		const placed = { id: o.id, at: int(cur) };
		cur += o.len + gap;
		return placed;
	});
}

/** The elements moved by (dx, dy), each position rounded. */
export function shiftAll(els: readonly SelectableElement[], dx: number, dy: number): { id: string; x: number; y: number }[] {
	return els.map((el) => ({ id: el.id, x: int(Number(el.x) + dx), y: int(Number(el.y) + dy) }));
}

/** How far a box has to move along an axis to sit in the middle of the slide. */
export function centerInStage(box: Box, axis: Axis, stage: { w: number; h: number }): number {
	return int((sizeAlong(stage, axis) - sizeAlong(box, axis)) / 2) - (axis === "h" ? box.x : box.y);
}

export interface BoxScaleOptions {
	ratioLock: boolean;
	fontSync: boolean;
}

/** Scales the elements from the top-left corner of their bounding box so the box gets the typed
 *  width or height (the other side stays, unless the ratio lock makes it follow). Fonts follow the
 *  area when font sync is on. Null when nothing is typed that is above zero, the box has no area,
 *  or the size would stay as it is. */
export function boxScale(els: readonly ResizableElement[], box: Box, width: number | undefined, height: number | undefined, opts: BoxScaleOptions): { id: string; patch: ElementPatch }[] | null {
	if (!(box.w > 0 && box.h > 0)) return null;
	const typed = width !== undefined ? width : height;
	if (typed === undefined || !(typed > 0)) return null;
	let fx = width !== undefined ? width / box.w : 1;
	let fy = height !== undefined ? height / box.h : 1;
	if (opts.ratioLock) {
		const f = fx !== 1 ? fx : fy;
		fx = f;
		fy = f;
	}
	if (fx === 1 && fy === 1) return null;
	return scaleElements(els, { x: box.x, y: box.y }, fx, fy, opts.fontSync);
}

/** Scales the elements by `percent` about the centre of their bounding box, fonts included. Null
 *  when the percentage is not above zero. */
export function groupScaleAround(els: readonly ResizableElement[], box: Box, percent: number): { id: string; patch: ElementPatch }[] | null {
	const s = percent / 100;
	if (!(s > 0)) return null;
	return scaleElements(els, { x: box.x + box.w / 2, y: box.y + box.h / 2 }, s, s);
}
