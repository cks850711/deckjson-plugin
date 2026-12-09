/* The node model of the shape editor (K32). A custom geometry stores its path as `points`, where a curve
 * hangs on the END point of its segment (x1, y1 is really the previous point's out-handle). That makes
 * dragging one point touch two entries. The editor therefore works on nodes: one anchor with two
 * optional handles (null = that side is straight), so dragging, inserting and straight/curve toggles
 * each change one place. Converting in and out of `points` lives here, with no DOM.
 *
 * ⚠ Converting in turns a quadratic curve into the equal cubic one and an arc into one cubic per 90
 * degrees (the usual 4/3·tan(d/4) approximation). An arc cannot be recovered afterwards, which is why
 * `pointsToSubs` reports `lossy` so the editor can ask first. */
import { D2R, OOX_DEG } from "./geom-types";
import { custScale } from "./geom";
import type { PathPoint } from "./types";
import { isObj } from "./util";

export type Pt = [number, number];
export interface GNode {
	x: number;
	y: number;
	hIn: Pt | null;
	hOut: Pt | null;
}
export interface GSub {
	closed: boolean;
	nodes: GNode[];
}

/** Coordinates are saved with two decimals (path space is about one pixel per unit). */
export const r2 = (v: number): number => Math.round(v * 100) / 100;
const n0 = (v: unknown): number => Number(v) || 0;
const xy = (n: GNode): Pt => [n.x, n.y];
const node = (x: number, y: number, hIn: Pt | null = null, hOut: Pt | null = null): GNode => ({ x, y, hIn, hOut });

/** A quadratic Bezier (start, control, end) as the equal cubic one: its two control points. */
export function quadToCubic(p0: Pt, q: Pt, p1: Pt): [Pt, Pt] {
	return [
		[p0[0] + (2 / 3) * (q[0] - p0[0]), p0[1] + (2 / 3) * (q[1] - p0[1])],
		[p1[0] + (2 / 3) * (q[0] - p1[0]), p1[1] + (2 / 3) * (q[1] - p1[1])],
	];
}

interface ArcStep {
	x: number;
	y: number;
	h1: Pt;
	h2: Pt;
}

/* The angle convention is the one of arcSeg (true geometric angles, not the ellipse's parametric
   angle), at most 90 degrees per piece. */
function arcToCubics(cur: Pt, wR: number, hR: number, st: number, sw: number, out: ArcStep[]): void {
	const par = (a: number): number => Math.atan2(wR * Math.sin(a * D2R), hR * Math.cos(a * D2R));
	let ph = par(st);
	const cx = cur[0] - wR * Math.cos(ph);
	const cy = cur[1] - hR * Math.sin(ph);
	const P = (p: number): Pt => [cx + wR * Math.cos(p), cy + hR * Math.sin(p)];
	const T = (p: number): Pt => [-wR * Math.sin(p), hR * Math.cos(p)];
	let rest = sw;
	let a = st;
	let guard = 0;
	while (Math.abs(rest) > 1e-6 && guard++ < 64) {
		const step = (rest > 0 ? 1 : -1) * Math.min(Math.abs(rest), 90 * OOX_DEG);
		a += step;
		rest -= step;
		let p2 = par(a);
		/* atan2 jumps at the half turn; unwrap it along the sweep. */
		if (step > 0) while (p2 <= ph) p2 += 2 * Math.PI;
		else while (p2 >= ph) p2 -= 2 * Math.PI;
		const al = (4 / 3) * Math.tan((p2 - ph) / 4);
		const A = P(ph);
		const B = P(p2);
		const TA = T(ph);
		const TB = T(p2);
		out.push({ x: B[0], y: B[1], h1: [A[0] + al * TA[0], A[1] + al * TA[1]], h2: [B[0] - al * TB[0], B[1] - al * TB[1]] });
		cur[0] = B[0];
		cur[1] = B[1];
		ph = p2;
	}
}

/** Adds the segment ending at `pt` to `sub`. Returns true when an arc was folded into cubics. `cur`
 *  is the pen position before the segment and is moved to its end. */
function addSegment(sub: GSub, cur: Pt, pt: Record<string, unknown>): boolean {
	const prev = sub.nodes[sub.nodes.length - 1];
	if (!prev) return false;
	const x = n0(pt.x);
	const y = n0(pt.y);
	const c = isObj(pt.curve) ? pt.curve : null;
	if (c?.type === "cubic") {
		prev.hOut = [n0(c.x1), n0(c.y1)];
		sub.nodes.push(node(x, y, [n0(c.x2), n0(c.y2)]));
	} else if (c?.type === "quadratic") {
		const hh = quadToCubic(cur, [n0(c.x1), n0(c.y1)], [x, y]);
		prev.hOut = hh[0];
		sub.nodes.push(node(x, y, hh[1]));
	} else if (c?.type === "arc") {
		const segs: ArcStep[] = [];
		arcToCubics(cur, n0(c.wR), n0(c.hR), n0(c.stAng), n0(c.swAng), segs);
		let p = prev;
		for (const s of segs) {
			p.hOut = s.h1;
			p = node(s.x, s.y, s.h2);
			sub.nodes.push(p);
		}
		/* `cur` was moved to the arc's end by arcToCubics; the point's own x and y mean nothing here. */
		return segs.length > 0;
	} else sub.nodes.push(node(x, y));
	if (c?.type !== "arc") {
		cur[0] = x;
		cur[1] = y;
	}
	return false;
}

/** A closed subpath whose last node is the first one again (the way back to the start): that node is
 *  folded into the first node's in-handle, so the closing segment can be a curve too. */
function foldClosing(s: GSub): void {
	if (!s.closed || s.nodes.length < 3) return;
	const f = s.nodes[0];
	const l = s.nodes[s.nodes.length - 1];
	if (!f || !l) return;
	if (Math.abs(l.x - f.x) < 0.01 && Math.abs(l.y - f.y) < 0.01 && !l.hOut) {
		f.hIn = l.hIn;
		s.nodes.pop();
	}
}

/** `points` as nodes. `lossy` is true when an arc was folded into cubic curves. */
export function pointsToSubs(pts: readonly unknown[] | undefined): { subs: GSub[]; lossy: boolean } {
	const subs: GSub[] = [];
	let sub: GSub | null = null;
	let cur: Pt = [0, 0];
	let lossy = false;
	for (const raw of pts ?? []) {
		const pt: Record<string, unknown> = isObj(raw) ? raw : {};
		if (pt.close) {
			if (sub) sub.closed = true;
			sub = null;
			continue;
		}
		if (!sub || pt.moveTo) {
			cur = [n0(pt.x), n0(pt.y)];
			sub = { nodes: [node(cur[0], cur[1])], closed: false };
			subs.push(sub);
			continue;
		}
		if (addSegment(sub, cur, pt)) lossy = true;
	}
	subs.forEach(foldClosing);
	return { subs, lossy };
}

function segPoint(a: GNode, b: GNode): PathPoint {
	if (!a.hOut && !b.hIn) return { x: r2(b.x), y: r2(b.y) };
	const o = a.hOut ?? xy(a);
	const i = b.hIn ?? xy(b);
	return { x: r2(b.x), y: r2(b.y), curve: { type: "cubic", x1: r2(o[0]), y1: r2(o[1]), x2: r2(i[0]), y2: r2(i[1]) } };
}

/** Nodes as `points`: only a move, straight lines, cubic curves and close are written. A subpath of one
 *  node is dropped. */
export function subsToPoints(subs: readonly GSub[]): PathPoint[] {
	const out: PathPoint[] = [];
	for (const s of subs) {
		const n = s.nodes;
		const first = n[0];
		const last = n[n.length - 1];
		if (n.length < 2 || !first || !last) continue;
		out.push({ x: r2(first.x), y: r2(first.y), moveTo: true });
		for (let i = 1; i < n.length; i++) {
			const a = n[i - 1];
			const b = n[i];
			if (a && b) out.push(segPoint(a, b));
		}
		if (s.closed) {
			/* A straight closing segment is left to the close itself; a curved one is written out. */
			if (last.hOut || first.hIn) out.push(segPoint(last, first));
			out.push({ close: true });
		}
	}
	return out;
}

/** The element's `points` with the path space re-aimed at the element's size right now, so the editor's
 *  frame and the slide agree (a shape that was stretched since its points were written). */
export function scaledPoints(el: { w: number; h: number; pathW?: number; pathH?: number; points?: readonly PathPoint[] }): PathPoint[] {
	const [sx, sy] = custScale(el);
	return (el.points ?? []).map((pt): PathPoint => {
		if ("close" in pt) return { close: true };
		const q: { x: number; y: number; moveTo?: boolean; curve?: Extract<PathPoint, { x: number }>["curve"] } = { x: pt.x * sx, y: pt.y * sy };
		if (pt.moveTo) q.moveTo = true;
		const c = pt.curve;
		if (c?.type === "arc") q.curve = { type: "arc", wR: c.wR * sx, hR: c.hR * sy, stAng: c.stAng, swAng: c.swAng };
		else if (c?.type === "cubic") q.curve = { type: "cubic", x1: c.x1 * sx, y1: c.y1 * sy, x2: c.x2 * sx, y2: c.y2 * sy };
		else if (c?.type === "quadratic") q.curve = { type: "quadratic", x1: c.x1 * sx, y1: c.y1 * sy };
		return q;
	});
}
