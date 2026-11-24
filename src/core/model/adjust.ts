/* Adjust handles (the yellow dots) and preset -> custom geometry conversion. Handles come from the
 * preset's avLst (how many values, defaults) and ahLst (where the dot sits, how far it moves), not
 * from per-shape code.
 *
 * ⚠ OOXML min/max bound the adjust value, while the dot's position is that value pushed through the
 * guide formulas, which have no analytic inverse. Dragging and slider ranges therefore solve
 * numerically (coarse scan plus bisection, see solveAdj). */
import { ADJ_LIMIT, ADJ_OPEN, D2R, normAng, type AhEntry, type GeomArg, type GeomVars, type PathCmd, type PathEntry } from "./geom-types";
import { ellPt, geomEnv, gv } from "./geom";
import { PRESET_GEOM } from "./preset-geom";
import { adjVals, geomDef, geomKey, setAdj } from "./shapes";
import { own } from "./util";

type Adjs = readonly (number | null | undefined)[];

export function ahPos(key: unknown, w: number, h: number, adjs: Adjs, ah: AhEntry): [number, number] {
	const V = geomEnv(key, w, h, adjs);
	return V ? [gv(ah[7], V), gv(ah[8], V)] : [0, 0];
}

/** What a handle measures on one axis: x or y for "xy" handles, angle or radius for polar ones. */
export function ahMetric(key: unknown, w: number, h: number, adjs: Adjs, ah: AhEntry, axis: number): number {
	const [x, y] = ahPos(key, w, h, adjs, ah);
	if (ah[0] === "xy") return axis ? y : x;
	const dx = x - w / 2;
	const dy = y - h / 2;
	return axis ? Math.sqrt(dx * dx + dy * dy) : normAng(Math.atan2(dy, dx) / D2R);
}

/* Finds the adjust value in [lo, hi] whose handle metric equals `target`: scan for a bracketing
   interval, then bisect. Where a pin() in the formulas makes the metric flat, falls back to the
   closest scanned value. */
export function solveAdj(key: unknown, w: number, h: number, adjs: number[], ah: AhEntry, axis: number, i: number, target: number, lo: number, hi: number): number {
	const f = (a: number): number => {
		const t = adjs.slice();
		t[i] = a;
		return ahMetric(key, w, h, t, ah, axis);
	};
	const N = 96;
	const step = (hi - lo) / N;
	let best = lo;
	let bestD = Infinity;
	let pa = lo;
	let pv = f(lo);
	for (let k = 1; k <= N; k++) {
		const a = lo + step * k;
		const v = f(a);
		if ((pv - target) * (v - target) <= 0 && pv !== v) {
			let a0 = pa;
			let a1 = a;
			let v0 = pv;
			for (let it = 0; it < 48; it++) {
				const am = (a0 + a1) / 2;
				const vm = f(am);
				if ((v0 - target) * (vm - target) <= 0) a1 = am;
				else {
					a0 = am;
					v0 = vm;
				}
			}
			return (a0 + a1) / 2;
		}
		const d = Math.abs(v - target);
		if (d < bestD) {
			bestD = d;
			best = a;
		}
		pa = a;
		pv = v;
	}
	return best;
}

export interface AdjBound {
	lo: number;
	hi: number;
	def: number;
	/** Not referenced by any handle: a fixed filler value of the preset (hexagon's vf, star5's hf/vf,
	 *  ...). It gets no slider but is still written to avLst on export. */
	fixed: boolean;
}

/* Memo of adjBounds() per shape and rounded size. Pure function of its key, so sharing it between
   instances is safe. */
const ADJ_BOUND_CACHE = new Map<string, AdjBound[]>();

/* ±2147483647 (2^31-1) means "unbounded"; used as a slider bound it leaves no resolution.
   ⚠ Only that exact value: the legitimate angle limit 21599999 is also large, and treating it as
   unbounded would cut a full turn down to 8 degrees. */
const cap = (v: number): number => (Math.abs(v) >= 2147483647 ? Math.sign(v) * ADJ_OPEN : Math.max(-ADJ_LIMIT, Math.min(ADJ_LIMIT, v)));

export function adjBounds(key: unknown, w: number, h: number): AdjBound[] {
	const ck = `${String(key)}|${Math.round(w)}|${Math.round(h)}`;
	const hit = ADJ_BOUND_CACHE.get(ck);
	if (hit) return hit;
	const def = geomDef(key);
	const av = def?.[0] ?? [];
	const V: GeomVars | null = geomEnv(geomKey(key), w, h, av.map((a) => a[1]));
	const out: AdjBound[] = av.map(([, d]) => ({ lo: cap(d), hi: cap(d), def: d, fixed: true }));
	for (const ah of def?.[2] ?? [])
		for (const axis of [0, 1]) {
			const gd = ah[axis ? 4 : 1];
			if (!gd) continue;
			const i = av.findIndex((a) => a[0] === gd);
			const entry = av[i];
			if (i < 0 || !entry) continue;
			const a = cap(V ? gv(ah[axis ? 5 : 2], V) : 0);
			const b = cap(V ? gv(ah[axis ? 6 : 3], V) : 0);
			out[i] = { lo: Math.min(a, b), hi: Math.max(a, b), def: entry[1], fixed: false };
		}
	ADJ_BOUND_CACHE.set(ck, out);
	return out;
}

/** Handles of a shape, one per ahLst entry. */
export function adjDots(el: { shape?: unknown } | null | undefined): AhEntry[] {
	const def = geomDef(el ? el.shape : undefined);
	return def?.[2] ?? [];
}

/* Polar handles use a different solver: the angle wraps at 0 / 21600000, and bisection breaks
   across that discontinuity (measured: the circularArrow family solved to 0). Instead, move the
   handle position toward the pointer: coarse scan for the nearest point, then refine, never
   touching angles. */
export function solveAdjNear(key: unknown, w: number, h: number, adjs: number[], ah: AhEntry, i: number, tx: number, ty: number, lo: number, hi: number): number {
	const d = (a: number): number => {
		const t = adjs.slice();
		t[i] = a;
		const p = ahPos(key, w, h, t, ah);
		return Math.hypot(p[0] - tx, p[1] - ty);
	};
	const N = 240;
	let best = lo;
	let bd2 = d(lo);
	for (let k = 1; k <= N; k++) {
		const a = lo + ((hi - lo) * k) / N;
		const v = d(a);
		if (v < bd2) {
			bd2 = v;
			best = a;
		}
	}
	let step = (hi - lo) / N;
	for (let it = 0; it < 40 && step > 1e-4; it++) {
		for (const a of [best - step, best - step / 2, best + step / 2, best + step]) {
			if (a < lo || a > hi) continue;
			const v = d(a);
			if (v < bd2) {
				bd2 = v;
				best = a;
			}
		}
		step /= 2;
	}
	return best;
}

/** Dragging a handle: solve the pointer position back to every adjust value it is bound to, then
 *  clamp into the preset's range. Mutates `el.adjs`. */
export function applyAdjDot(el: { shape?: unknown; adjs?: (number | null)[] }, ah: AhEntry, lx: number, ly: number, w: number, h: number): void {
	const key = geomKey(el.shape);
	const av = geomDef(el.shape)?.[0] ?? [];
	const bd = adjBounds(el.shape, w, h);
	for (const axis of [0, 1]) {
		const gd = ah[axis ? 4 : 1];
		if (!gd) continue;
		const i = av.findIndex((a) => a[0] === gd);
		const b = bd[i];
		if (i < 0 || !b) continue;
		setAdj(el, i, ah[0] === "xy" ? solveAdj(key, w, h, adjVals(el), ah, axis, i, axis ? ly : lx, b.lo, b.hi) : solveAdjNear(key, w, h, adjVals(el), ah, i, lx, ly, b.lo, b.hi));
	}
}

/* ---- preset -> custom geometry ("edit points" in PowerPoint) ----
   Deliberately not parsed back from presetPaths()'s SVG strings: preset commands map one-to-one to
   points, so they are copied directly and arcs stay arcs (no Bezier approximation). Coordinates
   are converted to element pixels, because points have one coordinate space while each preset
   sub-path has its own w/h. */
export function arcEndPt(cur: readonly [number, number], wR: number, hR: number, st: number, sw: number): [number, number] {
	const p0 = Math.atan2(wR * Math.sin(st * D2R), hR * Math.cos(st * D2R));
	return ellPt(cur[0] - wR * Math.cos(p0), cur[1] - hR * Math.sin(p0), wR, hR, st + sw);
}

export interface PresetPoints {
	points: Record<string, unknown>[];
	/** Sub-paths differ in fill or stroke; a custom shape has only one of each. */
	mixed: boolean;
	/** Some coordinate lies outside the element box. */
	outside: boolean;
}

interface PointCtx {
	w: number;
	h: number;
	V: GeomVars;
	pts: Record<string, unknown>[];
	outside: boolean;
}

const R2 = (v: number): number => Math.round(v * 100) / 100;

function pushCmd(c: PathCmd, p: PathEntry, cur: [number, number], ctx: PointCtx): [number, number] {
	const sx = p[1] ? ctx.w / p[1] : 1;
	const sy = p[2] ? ctx.h / p[2] : 1;
	const X = (v: GeomArg | undefined): number => gv(v, ctx.V) * sx;
	const Y = (v: GeomArg | undefined): number => gv(v, ctx.V) * sy;
	const chk = (x: number, y: number): void => {
		if (x < 0 || y < 0 || x > ctx.w || y > ctx.h) ctx.outside = true;
	};
	let next = cur;
	switch (c[0]) {
		case "m":
		case "l":
			next = [X(c[1]), Y(c[2])];
			chk(...next);
			ctx.pts.push(c[0] === "m" ? { x: R2(next[0]), y: R2(next[1]), moveTo: true } : { x: R2(next[0]), y: R2(next[1]) });
			break;
		case "c":
			next = [X(c[5]), Y(c[6])];
			chk(...next);
			chk(X(c[1]), Y(c[2]));
			chk(X(c[3]), Y(c[4]));
			ctx.pts.push({ x: R2(next[0]), y: R2(next[1]), curve: { type: "cubic", x1: R2(X(c[1])), y1: R2(Y(c[2])), x2: R2(X(c[3])), y2: R2(Y(c[4])) } });
			break;
		case "q":
			next = [X(c[3]), Y(c[4])];
			chk(...next);
			chk(X(c[1]), Y(c[2]));
			ctx.pts.push({ x: R2(next[0]), y: R2(next[1]), curve: { type: "quadratic", x1: R2(X(c[1])), y1: R2(Y(c[2])) } });
			break;
		case "a": {
			const wR = gv(c[1], ctx.V) * sx;
			const hR = gv(c[2], ctx.V) * sy;
			const st = gv(c[3], ctx.V);
			const sw = gv(c[4], ctx.V);
			next = arcEndPt(cur, wR, hR, st, sw);
			chk(...next);
			ctx.pts.push({ x: R2(next[0]), y: R2(next[1]), curve: { type: "arc", wR: R2(Math.abs(wR)), hR: R2(Math.abs(hR)), stAng: Math.round(st), swAng: Math.round(sw) } });
			break;
		}
		case "z":
			ctx.pts.push({ close: true });
			break;
	}
	return next;
}

export function presetPoints(key: unknown, w: number, h: number, adjs?: Adjs): PresetPoints | null {
	const def = own(PRESET_GEOM, key);
	const V = def ? geomEnv(key, w, h, adjs) : null;
	if (!def || !V) return null;
	const ctx: PointCtx = { w, h, V, pts: [], outside: false };
	let mixed = false;
	for (const p of def[3] ?? []) {
		if (p[3] === "none" || p[4]) mixed = true;
		let cur: [number, number] = [0, 0];
		for (const c of p[0]) cur = pushCmd(c, p, cur, ctx);
	}
	return { points: ctx.pts, mixed, outside: ctx.outside };
}
