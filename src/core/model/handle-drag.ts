/* Dragging the two kinds of handle that are not resize handles, free of the DOM so Node can test
 * them: the end points of a line, and the yellow dots (adjust handles) of a shape or an elbow
 * line. */
import { adjDots, ahPos, applyAdjDot } from "./adjust";
import { adjVals, geomKey, lineEnds } from "./shapes";
import { snapEdgeX, snapEdgeY, type SnapGuides } from "./snap";

export interface Point {
	x: number;
	y: number;
}

/** A moving end that comes within this many slide pixels of the other end's row or column lines
 *  up with it. Not scaled by the zoom: it is the same distance in the document at any view. */
export const LINE_ALIGN = 8;

/** What the drag of one end of a line remembers from the press: the other end stays where it
 *  was, and the dragged end moves from its own start. Positions are on the slide. */
export interface LineEndDrag {
	movingStart: boolean;
	fixed: Point;
	moving: Point;
}

export interface LinePatch {
	x: number;
	y: number;
	w: number;
	h: number;
	flipH: boolean;
	flipV: boolean;
}

/** Start of the drag of end 1 (`movingStart`) or end 2 of a line. */
export function lineEndDrag(el: { x: number; y: number; w: number; h: number; flipH?: boolean; flipV?: boolean }, movingStart: boolean): LineEndDrag {
	const e = lineEnds(el);
	const p1 = { x: el.x + e.x1, y: el.y + e.y1 };
	const p2 = { x: el.x + e.x2, y: el.y + e.y2 };
	return { movingStart, fixed: movingStart ? p2 : p1, moving: movingStart ? p1 : p2 };
}

/** The line after its dragged end moved by (dx, dy) from the press. The end sticks to the slide's
 *  guides first, then lines up with the other end. A line is a box plus flips, so passing the
 *  other end turns the flips over. The dragged end is put on a whole pixel before the box is worked out:
 *  rounding the corner and the size apart would move the end that stays by a pixel now and then (K65). */
export function lineEndPatch(d: LineEndDrag, dx: number, dy: number, guides: SnapGuides, zoom: number): LinePatch {
	let px = snapEdgeX(d.moving.x + dx, guides, zoom);
	let py = snapEdgeY(d.moving.y + dy, guides, zoom);
	if (Math.abs(px - d.fixed.x) < LINE_ALIGN) px = d.fixed.x;
	if (Math.abs(py - d.fixed.y) < LINE_ALIGN) py = d.fixed.y;
	const moved = { x: Math.round(px), y: Math.round(py) };
	const p1 = d.movingStart ? moved : d.fixed;
	const p2 = d.movingStart ? d.fixed : moved;
	return {
		x: Math.round(Math.min(p1.x, p2.x)),
		y: Math.round(Math.min(p1.y, p2.y)),
		w: Math.round(Math.abs(p2.x - p1.x)),
		h: Math.round(Math.abs(p2.y - p1.y)),
		flipH: p1.x > p2.x,
		flipV: p1.y > p2.y,
	};
}

interface AdjFrame {
	x: number;
	y: number;
	rot?: unknown;
	flipH?: unknown;
	flipV?: unknown;
}

/** A slide point in the element's own coordinates (origin at its top-left corner, unrotated,
 *  unflipped). The element turns about its centre, so the point is turned back the same way; a
 *  flipped shape is drawn mirrored, so the point is mirrored back. A line's flip is already part
 *  of its end positions, so a line is not mirrored. */
export function adjLocalPoint(el: AdjFrame, size: { w: number; h: number }, p: Point, line: boolean): Point {
	let x = p.x - el.x;
	let y = p.y - el.y;
	const rot = Number(el.rot);
	if (rot) {
		const a = (-rot * Math.PI) / 180;
		const cx = x - size.w / 2;
		const cy = y - size.h / 2;
		x = size.w / 2 + cx * Math.cos(a) - cy * Math.sin(a);
		y = size.h / 2 + cx * Math.sin(a) + cy * Math.cos(a);
	}
	if (!line) {
		if (el.flipH) x = size.w - x;
		if (el.flipV) y = size.h - y;
	}
	return { x, y };
}

/** Where the element's yellow dots are drawn, in the element's own box (the box turns with the
 *  element, so no rotation here). A shape's dots mirror with its flips; an elbow line has one dot
 *  on its middle row at the bend. */
export function adjDotPoints(el: { shape?: unknown; adjs?: unknown; flipH?: unknown; flipV?: unknown }, size: { w: number; h: number }, line: boolean): Point[] {
	const vals = adjVals(el);
	return adjDots(el).map((ah) => {
		const [px, py] = ahPos(geomKey(el.shape), size.w, size.h, vals, ah);
		if (line) return { x: px, y: size.h / 2 };
		return { x: el.flipH ? size.w - px : px, y: el.flipV ? size.h - py : py };
	});
}

/** Drags dot `index` of `el` to the slide point `p`: writes the adjust values it is bound to. */
export function dragAdjDot(el: AdjFrame & { shape?: unknown; adjs?: (number | null)[] }, index: number, p: Point, size: { w: number; h: number }, line: boolean): void {
	const ah = adjDots(el)[index];
	if (!ah) return;
	const l = adjLocalPoint(el, size, p, line);
	applyAdjDot(el, ah, l.x, l.y, size.w, size.h);
}
