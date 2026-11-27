/* Snapping while an element is dragged, free of the DOM so it can be tested in Node. The guides are
 * the slide's centre lines and edges and the outer edges of the reserved zones; an optional grid
 * only applies where no guide is in range. The tolerance is measured in screen pixels and turned
 * back into slide pixels with the zoom, because 6 slide pixels at a 30 percent view are 2 pixels on
 * screen and would never catch anything. */
import type { Box } from "./selection";

/** Slide size and reserved zones: what a dragged box can stick to. */
export interface SnapGuides {
	stage: { w: number; h: number };
	zones: readonly Box[];
}

/** Snap range in screen pixels. */
export const SNAP_TOL = 6;
const SNAP_TOL_MAX = 12;
const MIN_ZOOM = 0.05;

/** Snap range in slide pixels at `zoom`. */
export function snapTolerance(zoom: number): number {
	return Math.min(SNAP_TOL_MAX, SNAP_TOL / Math.max(zoom, MIN_ZOOM));
}

/** `v` moved to the nearest candidate closer than `tol` (the first one of equals), else to the
 *  nearest grid line closer than `tol` when `gridStep` is set, else unchanged. Guides win over the
 *  grid: a dense grid would otherwise take the centre line away. */
export function snapPick(v: number, cands: readonly number[], tol: number, gridStep = 0): number {
	let best: number | null = null;
	let bestDist = tol;
	for (const c of cands) {
		const d = Math.abs(v - c);
		if (d < bestDist) {
			bestDist = d;
			best = c;
		}
	}
	if (best !== null) return best;
	if (gridStep > 0) {
		const g = Math.round(v / gridStep) * gridStep;
		if (Math.abs(v - g) < tol) return g;
	}
	return v;
}

/** Where the top-left corner of a `size` box proposed at `pos` ends up. The candidates are where
 *  the corner has to be for the box to be centred, to sit on an edge, or to touch a zone's outer
 *  edge. The grid only catches the left and top edge: with all four edges the box of a width that
 *  is not a multiple of the grid would be pulled back and forth between two sets of grid lines. */
export function snapMove(pos: { x: number; y: number }, size: { w: number; h: number }, guides: SnapGuides, zoom: number, gridStep = 0): { x: number; y: number } {
	const { stage, zones } = guides;
	const tol = snapTolerance(zoom);
	return {
		x: snapPick(pos.x, [(stage.w - size.w) / 2, 0, stage.w - size.w, ...zones.flatMap((z) => [z.x - size.w, z.x + z.w])], tol, gridStep),
		y: snapPick(pos.y, [(stage.h - size.h) / 2, 0, stage.h - size.h, ...zones.flatMap((z) => [z.y - size.h, z.y + z.h])], tol, gridStep),
	};
}

export interface MovedPosition {
	id: string;
	x: number;
	y: number;
}

/** New positions of the dragged elements: the bounding box `bb` (taken when the drag began, never
 *  re-measured, or it would drift as the elements move) goes where the pointer took it, is snapped
 *  as one, and every member shifts by the same correction so the group keeps its shape. Positions
 *  are whole slide pixels. */
export function moveSelection(orig: readonly MovedPosition[], bb: Box, dx: number, dy: number, guides: SnapGuides, zoom: number, gridStep = 0): MovedPosition[] {
	const p = snapMove({ x: bb.x + dx, y: bb.y + dy }, bb, guides, zoom, gridStep);
	const ax = p.x - bb.x;
	const ay = p.y - bb.y;
	return orig.map((o) => ({ id: o.id, x: Math.round(o.x + ax), y: Math.round(o.y + ay) }));
}
