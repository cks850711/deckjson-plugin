/* Preset geometry evaluation (ECMA-376 guide formulas) and conversion to SVG path data. */
import { D2R, OOX_DEG, type GeomArg, type GeomVars, type PathEntry, type ShapePath } from "./geom-types";
import { PRESET_GEOM } from "./preset-geom";
import { adjVals, geomKey } from "./shapes";
import { isObj, num, own } from "./util";

export const gv = (a: GeomArg | undefined, V: GeomVars): number =>
	typeof a === "number" ? a : a === undefined ? 0 : (V[a] ?? 0);

/** The 17 guide operators of ECMA-376. */
export function fmla(op: string, args: readonly GeomArg[], V: GeomVars): number {
	const x = gv(args[0], V);
	const y = gv(args[1], V);
	const z = gv(args[2], V);
	switch (op) {
		case "val": return x;
		case "*/": return z ? (x * y) / z : 0;
		case "+-": return x + y - z;
		case "+/": return z ? (x + y) / z : 0;
		case "?:": return x > 0 ? y : z;
		case "abs": return Math.abs(x);
		case "max": return Math.max(x, y);
		case "min": return Math.min(x, y);
		case "pin": return y < x ? x : y > z ? z : y;
		case "sqrt": return Math.sqrt(Math.max(0, x));
		case "mod": return Math.sqrt(x * x + y * y + z * z);
		case "at2": return Math.atan2(y, x) / D2R;
		case "cat2": return x * Math.cos(Math.atan2(z, y));
		case "sat2": return x * Math.sin(Math.atan2(z, y));
		case "cos": return x * Math.cos(y * D2R);
		case "sin": return x * Math.sin(y * D2R);
		case "tan": return x * Math.tan(y * D2R);
	}
	return 0;
}

/** Built-in guides: l/t/r/b, hc/vc, ss = min(w, h), wdN/hdN/ssdN (N-th parts), cdN angle constants. */
export function geomVars(w: number, h: number): GeomVars {
	const ss = Math.min(w, h);
	const V = Object.create(null) as GeomVars;
	const base: GeomVars = {
		w, h, l: 0, t: 0, r: w, b: h, hc: w / 2, vc: h / 2, ss,
		cd2: 10800000, cd4: 5400000, cd8: 2700000,
		"3cd4": 16200000, "3cd8": 8100000, "5cd8": 13500000, "7cd8": 18900000,
	};
	for (const k of Object.keys(base)) V[k] = base[k] ?? 0;
	for (const n of [2, 3, 4, 5, 6, 8, 10, 12, 16, 32]) {
		V[`wd${n}`] = w / n;
		V[`hd${n}`] = h / n;
		V[`ssd${n}`] = ss / n;
	}
	return V;
}

/** All guide values of a shape at w x h with the given adjust values (missing ones use defaults). */
export function geomEnv(key: unknown, w: number, h: number, adjs?: readonly (number | null | undefined)[]): GeomVars | null {
	const def = own(PRESET_GEOM, key) ?? own(PRESET_GEOM, geomKey(key));
	if (!def) return null;
	const V = geomVars(w, h);
	(def[0] ?? []).forEach(([n, d], i) => {
		const a = adjs ? adjs[i] : undefined;
		V[n] = a !== null && a !== undefined && isFinite(a) ? +a : d;
	});
	for (const g of def[1] ?? []) V[g[0]] = fmla(g[1], g.slice(2), V);
	return V;
}

/** Rounds to 3 decimals for path data, without "-0". */
export const N3 = (v: number): number => {
	const n = Math.round(v * 1000) / 1000;
	return Object.is(n, -0) ? 0 : n;
};

/* ⚠ OOXML arc angles are true geometric angles (of the ray from the centre), not the ellipse's
   parametric angle. The guide lists convert angles to points with cat2/sat2 for exactly this
   reason, and arcTo's stAng/swAng follow the same convention. Treating them as parametric puts the
   centre in the wrong place (measured: chord off by 19 px) and the arc's ends stop matching the
   x1/y1, x2/y2 the same guide list computes. Conversion: phi = atan2(wR sin a, hR cos a). */
export function ellPt(cx: number, cy: number, wR: number, hR: number, a: number): [number, number] {
	const p = Math.atan2(wR * Math.sin(a * D2R), hR * Math.cos(a * D2R));
	return [cx + wR * Math.cos(p), cy + hR * Math.sin(p)];
}

/* arcTo -> SVG "A". OOXML gives start and sweep angles, SVG wants the end point and flags. Each
   segment covers at most 90 degrees with large-arc 0, which avoids SVG's large-arc ambiguity and
   handles sweeps beyond 360 degrees. `cur` is updated in place. */
export function arcSeg(cur: [number, number], wR: number, hR: number, st: number, sw: number, out: string[]): void {
	const p0 = Math.atan2(wR * Math.sin(st * D2R), hR * Math.cos(st * D2R));
	const cx = cur[0] - wR * Math.cos(p0);
	const cy = cur[1] - hR * Math.sin(p0);
	let rest = sw;
	let a = st;
	let guard = 0;
	while (Math.abs(rest) > 1e-6 && guard++ < 32) {
		const step = (rest > 0 ? 1 : -1) * Math.min(Math.abs(rest), 90 * OOX_DEG);
		a += step;
		rest -= step;
		const [ex, ey] = ellPt(cx, cy, wR, hR, a);
		out.push(`A${N3(Math.abs(wR))},${N3(Math.abs(hR))} 0 0 ${step > 0 ? 1 : 0} ${N3(ex)},${N3(ey)}`);
		cur[0] = ex;
		cur[1] = ey;
	}
}

function subPath(p: PathEntry, w: number, h: number, V: GeomVars): string {
	const sx = p[1] ? w / p[1] : 1;
	const sy = p[2] ? h / p[2] : 1;
	const X = (v: GeomArg | undefined): number => gv(v, V) * sx;
	const Y = (v: GeomArg | undefined): number => gv(v, V) * sy;
	const d: string[] = [];
	const cur: [number, number] = [0, 0];
	for (const c of p[0]) {
		switch (c[0]) {
			case "m":
			case "l":
				cur[0] = X(c[1]);
				cur[1] = Y(c[2]);
				d.push(`${c[0] === "m" ? "M" : "L"}${N3(cur[0])},${N3(cur[1])}`);
				break;
			case "c":
				d.push(`C${[X(c[1]), Y(c[2]), X(c[3]), Y(c[4]), X(c[5]), Y(c[6])].map(N3).join(",")}`);
				cur[0] = X(c[5]);
				cur[1] = Y(c[6]);
				break;
			case "q":
				d.push(`Q${[X(c[1]), Y(c[2]), X(c[3]), Y(c[4])].map(N3).join(",")}`);
				cur[0] = X(c[3]);
				cur[1] = Y(c[4]);
				break;
			case "a":
				arcSeg(cur, gv(c[1], V) * sx, gv(c[2], V) * sy, gv(c[3], V), gv(c[4], V), d);
				break;
			case "z":
				d.push("Z");
				break;
		}
	}
	return d.join("");
}

/** Preset -> SVG sub-paths. Each pathLst entry may have its own coordinate space (w/h), scaled
 *  linearly to the element size. */
export function presetPaths(key: unknown, w: number, h: number, adjs?: readonly (number | null | undefined)[]): ShapePath[] {
	const def = own(PRESET_GEOM, key);
	const V = def ? geomEnv(key, w, h, adjs) : null;
	if (!def || !V) return [];
	const out: ShapePath[] = [];
	for (const p of def[3] ?? []) {
		const d = subPath(p, w, h, V);
		if (d) out.push({ d, fill: p[3] ? String(p[3]) : "", noStroke: !!p[4] });
	}
	return out;
}

const SHADE: Readonly<Record<string, (v: number) => number>> = {
	darken: (v) => v * 0.5,
	darkenLess: (v) => v * 0.8,
	lighten: (v) => v + (255 - v) * 0.5,
	lightenLess: (v) => v + (255 - v) * 0.2,
};

/* Sub-path fill modifiers used by 3D-looking presets (cube, can, bevel). ⚠ Only a preview
   approximation; export writes the native preset and PowerPoint computes the real shading. */
export function shadeFill(hex: string | null | undefined, mode: string): string {
	if (mode === "none") return "none";
	if (!mode || !hex) return hex ? `#${hex}` : "none";
	const n = parseInt(hex, 16);
	const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
	const f = own(SHADE, mode);
	if (!f) return `#${hex}`;
	return `#${c.map((v) => Math.round(Math.max(0, Math.min(255, f(v)))).toString(16).padStart(2, "0")).join("")}`;
}

/* Custom geometry: points -> SVG path. Same command set as preset pathLst (and the same arcSeg).
   ⚠ Coordinates live in the element's own path space (pathW x pathH) and are scaled to w x h when
   drawn, the same rule as a preset sub-path's w/h. Using them as pixels made shapes ignore resizing
   and let normalization clamp coordinates irreversibly when a shape was made smaller. */
export function custPath(points: readonly unknown[] | null | undefined, sx = 1, sy = 1): string {
	sx = sx || 1;
	sy = sy || 1;
	const d: string[] = [];
	const cur: [number, number] = [0, 0];
	(points ?? []).forEach((raw, i) => {
		const pt = isObj(raw) ? raw : {};
		if (pt.close) {
			d.push("Z");
			return;
		}
		const x = (num(pt.x) || 0) * sx;
		const y = (num(pt.y) || 0) * sy;
		const c = isObj(pt.curve) ? pt.curve : null;
		const n3 = (v: number): number => N3(+v || 0);
		if (c && c.type === "cubic") d.push(`C${[num(c.x1) * sx, num(c.y1) * sy, num(c.x2) * sx, num(c.y2) * sy, x, y].map(n3).join(",")}`);
		else if (c && c.type === "quadratic") d.push(`Q${[num(c.x1) * sx, num(c.y1) * sy, x, y].map(n3).join(",")}`);
		else if (c && c.type === "arc") {
			arcSeg(cur, (num(c.wR) || 0) * sx, (num(c.hR) || 0) * sy, num(c.stAng) || 0, num(c.swAng) || 0, d);
			return;
		} else if (i === 0 || pt.moveTo) d.push(`M${N3(x)},${N3(y)}`);
		else d.push(`L${N3(x)},${N3(y)}`);
		cur[0] = x;
		cur[1] = y;
	});
	return d.join("");
}

/** Path space -> element size scale. normalizeDeck() guarantees pathW/pathH on custom shapes. */
export function custScale(el: { w: number; h: number; pathW?: number; pathH?: number }): [number, number] {
	return [(el.pathW ?? 0) > 0 ? el.w / (el.pathW ?? 1) : 1, (el.pathH ?? 0) > 0 ? el.h / (el.pathH ?? 1) : 1];
}

export interface ShapeLike {
	shape?: unknown;
	w: number;
	h: number;
	adjs?: unknown;
	points?: readonly unknown[];
	pathW?: number;
	pathH?: number;
}

/** Element -> SVG sub-paths. Canvas, thumbnails and snapshots all draw from this, so they agree. */
export function shapePaths(el: ShapeLike): ShapePath[] {
	if (el.shape === "custGeom") {
		const s = custScale(el);
		const d = custPath(el.points, s[0], s[1]);
		return d ? [{ d, fill: "", noStroke: false, rule: "evenodd" }] : [];
	}
	const key = own(PRESET_GEOM, el.shape) ? el.shape : "rect";
	return presetPaths(key, el.w, el.h, adjVals(el));
}
