/* The frame of a custom geometry in the shape editor (K97), with no DOM: how much room there is around it to
 * drag into, how far the drawn curves reach, and the larger frame a shape gets when a point was dragged out
 * of the old one.
 *
 * ⚠ The position and size of an element are whole numbers (a deck rounds them when it is read), but the center
 * of a turned shape moves by a fraction when its frame grows. So the new frame is put on whole numbers first
 * and the fraction goes into the path coordinates: all points move by the same amount inside the frame and
 * stay where they are on the slide. */
import type { GNode, GSub, Pt } from "./geom-nodes";

export interface Range {
	x0: number;
	y0: number;
	x1: number;
	y1: number;
}
export interface FrameBox {
	x: number;
	y: number;
	w: number;
	h: number;
}
export interface Turn {
	rot?: number;
	flipH?: boolean;
	flipV?: boolean;
}

/** Path coordinates are saved with two decimals; less than half of that is no difference. */
const EPS = 0.005;
/** The least room on a side, in path units. */
const MIN_ROOM = 10;

/** The room on the left and right, and above and below, of a W x H frame: a quarter of it, but never next to
 *  nothing for a flat shape, and enough to reach the anchors that are outside already. */
export function roomAround(W: number, H: number, subs: readonly GSub[]): Pt {
	const least = Math.max(W, H, 8 * MIN_ROOM) / 8;
	let x = Math.max(W / 4, least);
	let y = Math.max(H / 4, least);
	for (const n of subs.flatMap((s) => s.nodes)) {
		x = Math.max(x, -n.x, n.x - W);
		y = Math.max(y, -n.y, n.y - H);
	}
	return [Math.ceil(x), Math.ceil(y)];
}

/** The values of t in (0, 1) where one coordinate of a cubic curve turns around. */
function turns(p0: number, p1: number, p2: number, p3: number): number[] {
	const a = p3 - p0 + 3 * (p1 - p2);
	const b = 2 * (p0 - 2 * p1 + p2);
	const c = p1 - p0;
	const out: number[] = [];
	if (Math.abs(a) < 1e-9) {
		if (Math.abs(b) > 1e-9) out.push(-c / b);
	} else {
		const q = b * b - 4 * a * c;
		if (q >= 0) out.push((-b + Math.sqrt(q)) / (2 * a), (-b - Math.sqrt(q)) / (2 * a));
	}
	return out.filter((t) => t > 0 && t < 1);
}

function reach(p0: number, p1: number, p2: number, p3: number): number[] {
	const at = (t: number): number => {
		const u = 1 - t;
		return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
	};
	return [p0, p3, ...turns(p0, p1, p2, p3).map(at)];
}

/** The box around everything the subpaths draw: the curves themselves, not their handles. Null when nothing
 *  is drawn (a subpath of one node is not). */
export function drawnRange(subs: readonly GSub[]): Range | null {
	const xs: number[] = [];
	const ys: number[] = [];
	for (const s of subs) {
		const n = s.nodes;
		if (n.length < 2) continue;
		n.forEach((a, i) => {
			const b = n[i + 1] ?? (s.closed ? n[0] : undefined);
			if (!b) return;
			const o = a.hOut ?? [a.x, a.y];
			const h = b.hIn ?? [b.x, b.y];
			xs.push(...reach(a.x, o[0], h[0], b.x));
			ys.push(...reach(a.y, o[1], h[1], b.y));
		});
	}
	if (!xs.length) return null;
	return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

/** All nodes scaled by (sx, sy), then moved by (dx, dy). */
export function mapSubs(subs: readonly GSub[], sx: number, sy: number, dx: number, dy: number): GSub[] {
	const p = (q: Pt | null): Pt | null => (q ? [q[0] * sx + dx, q[1] * sy + dy] : null);
	return subs.map((s) => ({ closed: s.closed, nodes: s.nodes.map((n): GNode => ({ x: n.x * sx + dx, y: n.y * sy + dy, hIn: p(n.hIn), hOut: p(n.hOut) })) }));
}

const holds = (r: Range, x0: number, y0: number, x1: number, y1: number): boolean => r.x0 >= x0 - EPS && r.y0 >= y0 - EPS && r.x1 <= x1 + EPS && r.y1 <= y1 + EPS;

function handleRange(subs: readonly GSub[], r: Range): Range {
	const hs = subs.flatMap((s) => (s.nodes.length < 2 ? [] : s.nodes.flatMap((n) => [n.hIn, n.hOut]))).filter((q): q is Pt => q !== null);
	return {
		x0: Math.min(r.x0, ...hs.map((q) => q[0])),
		y0: Math.min(r.y0, ...hs.map((q) => q[1])),
		x1: Math.max(r.x1, ...hs.map((q) => q[0])),
		y1: Math.max(r.y1, ...hs.map((q) => q[1])),
	};
}

/** The span of one axis: the old frame and what is drawn, on whole numbers. A saved handle may lie at most one
 *  frame outside (normPoints), so a handle farther out than that makes the span longer. */
function span(size: number, d0: number, d1: number, h0: number, h1: number): [number, number] {
	let a = Math.floor(Math.min(0, d0) + EPS);
	let b = Math.ceil(Math.max(size, d1) - EPS);
	if (h1 > 2 * b - a) b = Math.ceil((h1 + a) / 2);
	if (h0 < 2 * a - b) a = Math.floor((h0 + b) / 2);
	return [a, b];
}

/** The frame that holds the old one and all that is drawn, and how far the path coordinates (`subs`, in the
 *  element's own pixels) move inside it. Null when the old frame holds everything. */
export function grownFrame(el: FrameBox & Turn, subs: readonly GSub[]): { box: FrameBox; move: Pt } | null {
	const r = drawnRange(subs);
	if (!r || holds(r, 0, 0, el.w, el.h)) return null;
	const hr = handleRange(subs, r);
	const [ax, bx] = span(el.w, r.x0, r.x1, hr.x0, hr.x1);
	const [ay, by] = span(el.h, r.y0, r.y1, hr.y0, hr.y1);
	const a = ((el.rot ?? 0) * Math.PI) / 180;
	const cos = Math.cos(a);
	const sin = Math.sin(a);
	const fx = el.flipH ? -1 : 1;
	const fy = el.flipV ? -1 : 1;
	/* The center of the new frame seen from the old center, first in the shape's own axes, then on the slide. */
	const ox = fx * ((ax + bx - el.w) / 2);
	const oy = fy * ((ay + by - el.h) / 2);
	const cx = el.x + el.w / 2 + ox * cos - oy * sin;
	const cy = el.y + el.h / 2 + ox * sin + oy * cos;
	for (let pad = 0; ; pad++) {
		const w = bx - ax + 2 * pad;
		const h = by - ay + 2 * pad;
		/* Adding 0 turns a negative zero into zero. */
		const x = Math.round(cx - w / 2) + 0;
		const y = Math.round(cy - h / 2) + 0;
		const gx = el.x + el.w / 2 - (x + w / 2);
		const gy = el.y + el.h / 2 - (y + h / 2);
		const dx = (w - el.w) / 2 + fx * (gx * cos + gy * sin);
		const dy = (h - el.h) / 2 + fy * (gy * cos - gx * sin);
		/* Rounding shifts the frame by less than one pixel, so one or two steps are always enough. */
		if (pad >= 2 || (holds(r, -dx, -dy, w - dx, h - dy) && holds(hr, -w - dx, -h - dy, 2 * w - dx, 2 * h - dy))) return { box: { x, y, w, h }, move: [dx, dy] };
	}
}
