/* The rules of the shape editor's edits (K32), on the node model of geom-nodes.ts and with no DOM: snapping
 * a point to the grid, dragging an anchor or a handle (mirrored unless split), cutting a segment in half
 * without changing the curve, toggling an anchor between corner and smooth, reversing and removing. All
 * of them change the subpaths they are given in place; the editor takes its undo copy first. */
import { N3 } from "./geom";
import type { GNode, GSub, Pt } from "./geom-nodes";

const xy = (n: GNode): Pt => [n.x, n.y];
const mid = (u: Pt, v: Pt): Pt => [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2];

export function cloneSubs(subs: readonly GSub[]): GSub[] {
	return subs.map((s) => ({ closed: s.closed, nodes: s.nodes.map((n) => ({ x: n.x, y: n.y, hIn: n.hIn ? [...n.hIn] : null, hOut: n.hOut ? [...n.hOut] : null })) }));
}

/** The room around the path box a point may be dragged into (K97), on each side of the two axes. With `edge` a
 *  point just outside the box stays on its edge, so that a point meant for the edge does not make the shape
 *  larger by accident. */
export interface Room {
	x: number;
	y: number;
	edge: boolean;
}

/** How far outside the box a point still belongs to its edge, in path units: one step of a grid of 10. */
const EDGE = 10;

function within(v: number, max: number, room: number, near: number): number {
	const out = v < 0 ? -v : v - max;
	/* Adding 0 turns a negative zero into zero. */
	if (out <= 0) return v + 0;
	const d = out <= Math.min(near, room * 0.3) ? 0 : Math.min(out, room);
	return v < 0 ? 0 - d : max + d;
}

/** A point on the grid (when `snap`), held inside the path box [0, W] x [0, H], or inside the box and the
 *  `room` around it. */
export function snapPoint(p: Pt, snap: boolean, step: number, W: number, H: number, room: Room = { x: 0, y: 0, edge: false }): Pt {
	const g = Math.max(1, step || 10);
	const q: Pt = snap ? [Math.round(p[0] / g) * g, Math.round(p[1] / g) * g] : p;
	const near = !room.edge ? 0 : snap ? Math.min(g, EDGE) : EDGE / 2;
	return [within(q[0], W, room.x, near), within(q[1], H, room.y, near)];
}

/** Pen press-and-drag: the out-handle follows the pointer, the in-handle is its mirror. */
export function penHandle(n: GNode, p: Pt): void {
	n.hOut = [p[0], p[1]];
	n.hIn = [2 * n.x - p[0], 2 * n.y - p[1]];
}

/** Moves an anchor and carries its handles along. */
export function moveNode(n: GNode, p: Pt): void {
	const dx = p[0] - n.x;
	const dy = p[1] - n.y;
	n.x = p[0];
	n.y = p[1];
	if (n.hIn) n.hIn = [n.hIn[0] + dx, n.hIn[1] + dy];
	if (n.hOut) n.hOut = [n.hOut[0] + dx, n.hOut[1] + dy];
}

/** Moves one handle. The other side mirrors the direction at its own length unless `split` (Alt held):
 *  then the two sides part into a corner. */
export function moveHandle(n: GNode, side: "hIn" | "hOut", p: Pt, split: boolean): void {
	const other = side === "hIn" ? "hOut" : "hIn";
	n[side] = [p[0], p[1]];
	const o = n[other];
	if (split || !o) return;
	const len = Math.hypot(o[0] - n.x, o[1] - n.y);
	const vx = n.x - p[0];
	const vy = n.y - p[1];
	const m = Math.hypot(vx, vy) || 1;
	n[other] = [n.x + (vx / m) * len, n.y + (vy / m) * len];
}

/** A handle on top of its anchor is no handle (a straight side). */
const flat = (h: Pt, n: GNode): Pt | null => (Math.abs(h[0] - n.x) < 1e-9 && Math.abs(h[1] - n.y) < 1e-9 ? null : h);

/** Cuts segment `ni` (node ni to the next, wrapping on a closed path) in half with de Casteljau, so a
 *  curve keeps its shape, and puts a node in the middle. Returns the index of the new node. */
export function splitSegment(sub: GSub, ni: number): number {
	const n = sub.nodes;
	const a = n[ni];
	const b = n[(ni + 1) % n.length];
	if (!a || !b) return ni;
	if (!a.hOut && !b.hIn) {
		n.splice(ni + 1, 0, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, hIn: null, hOut: null });
		return ni + 1;
	}
	const p1 = a.hOut ?? xy(a);
	const p2 = b.hIn ?? xy(b);
	const q0 = mid(xy(a), p1);
	const q1 = mid(p1, p2);
	const q2 = mid(p2, xy(b));
	const r0 = mid(q0, q1);
	const r1 = mid(q1, q2);
	const m = mid(r0, r1);
	/* A side that had no handle gets one on top of its anchor from the cut; it is taken back, or the
	   straight side would count as curved (a smooth anchor on screen, an extra curve in the export). */
	const mn: GNode = { x: m[0], y: m[1], hIn: null, hOut: null };
	a.hOut = flat(q0, a);
	b.hIn = flat(q2, b);
	mn.hIn = flat(r0, mn);
	mn.hOut = flat(r1, mn);
	n.splice(ni + 1, 0, mn);
	return ni + 1;
}

/** Corner <-> smooth. A corner becomes smooth with handles a quarter of the vector between its
 *  neighbours; a closed path's first and last node look around the ring, an open path's ends use
 *  themselves for the missing neighbour. Smooth, or with one handle only, becomes a corner. */
export function toggleNode(sub: GSub, ni: number): void {
	const n = sub.nodes;
	const nd = n[ni];
	if (!nd) return;
	if (nd.hIn || nd.hOut) {
		nd.hIn = null;
		nd.hOut = null;
		return;
	}
	const prev = n[ni - 1] ?? (sub.closed ? n[n.length - 1] : undefined) ?? nd;
	const next = n[ni + 1] ?? (sub.closed ? n[0] : undefined) ?? nd;
	const dx = (next.x - prev.x) / 4;
	const dy = (next.y - prev.y) / 4;
	nd.hIn = [nd.x - dx, nd.y - dy];
	nd.hOut = [nd.x + dx, nd.y + dy];
}

/** Reverses the direction of a subpath and swaps the handles. A closed path keeps its first node, so
 *  the closing segment does not move. (The fill rule is even-odd, so the direction decides no hole;
 *  it matters for the preset shapes' own convention and for where a stroke starts.) */
export function flipSub(sub: GSub): void {
	sub.nodes.reverse();
	for (const n of sub.nodes) {
		const t = n.hIn;
		n.hIn = n.hOut;
		n.hOut = t;
	}
	const last = sub.nodes.pop();
	if (sub.closed && sub.nodes.length > 0 && last) sub.nodes.unshift(last);
	else if (last) sub.nodes.push(last);
}

/** Removes a node; a subpath left with fewer than two nodes goes too. The neighbours keep their handles. */
export function removeNode(subs: GSub[], si: number, ni: number): void {
	const s = subs[si];
	if (!s) return;
	s.nodes.splice(ni, 1);
	if (s.nodes.length < 2) subs.splice(si, 1);
}

/** SVG path data of one segment from a to b; `X` and `Y` map path coordinates to the screen. */
export function segData(a: GNode, b: GNode, X: (v: number) => number = (v) => v, Y: (v: number) => number = (v) => v): string {
	if (a.hOut || b.hIn) {
		const o = a.hOut ?? xy(a);
		const i = b.hIn ?? xy(b);
		return `C${[X(o[0]), Y(o[1]), X(i[0]), Y(i[1]), X(b.x), Y(b.y)].map(N3).join(",")}`;
	}
	return `L${String(N3(X(b.x)))},${String(N3(Y(b.y)))}`;
}

/** SVG path data of all subpaths. */
export function subsData(subs: readonly GSub[], X: (v: number) => number = (v) => v, Y: (v: number) => number = (v) => v): string {
	const d: string[] = [];
	for (const s of subs) {
		const n = s.nodes;
		const first = n[0];
		const last = n[n.length - 1];
		if (!first || !last) continue;
		d.push(`M${String(N3(X(first.x)))},${String(N3(Y(first.y)))}`);
		for (let i = 1; i < n.length; i++) {
			const a = n[i - 1];
			const b = n[i];
			if (a && b) d.push(segData(a, b, X, Y));
		}
		if (s.closed && n.length > 1) d.push(segData(last, first, X, Y), "Z");
	}
	return d.join("");
}
