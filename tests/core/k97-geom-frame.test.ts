// @vitest-environment happy-dom
/* K97, the larger frame of a custom geometry: the numbers, a random run over turned, mirrored and flat shapes, and
 * the shape as it is written to pptx. */
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { exportPptx } from "../../src/core/export/pptx";
import { drawnRange, grownFrame, mapSubs, roomAround } from "../../src/core/model/geom-frame";
import { pointsToSubs, subsToPoints, type GNode, type GSub, type Pt } from "../../src/core/model/geom-nodes";
import { snapPoint } from "../../src/core/model/geom-ops";
import { normalizeDeck } from "../../src/core/model/normalize";
import { normPoints } from "../../src/core/model/normalize-media";
import { slidePoint, type Placed } from "./k97-place";

const nd = (x: number, y: number, hIn: Pt | null = null, hOut: Pt | null = null): GNode => ({ x, y, hIn, hOut });
const path = (closed: boolean, ...nodes: GNode[]): GSub[] => [{ closed, nodes }];

describe("K97 how far a path reaches", () => {
	it("K97 a curve counts as far as it is drawn, not as far as its handles", () => {
		expect(drawnRange(path(false, nd(0, 0, null, [0, -40]), nd(100, 0, [100, -40])))).toEqual({ x0: 0, y0: -30, x1: 100, y1: 0 });
		expect(drawnRange(path(false, nd(0, 0, null, [0, 40]), nd(100, 0)))?.y1).toBeCloseTo((4 / 9) * 40, 9);
	});
	it("K97 the way back to the start counts in a closed path only, and a lone node not at all", () => {
		const n = [nd(0, 0, [-40, 0]), nd(0, 100, null, [-40, 100])];
		expect(drawnRange(path(true, ...n))?.x0).toBeCloseTo(-30, 9);
		expect(drawnRange(path(false, ...n))?.x0).toBe(0);
		expect(drawnRange(path(false, nd(500, 500)))).toBeNull();
	});
});

describe("K97 the room to drag into", () => {
	it("K97 it is a quarter of the frame, more for a flat shape and for a point that is farther out", () => {
		expect(roomAround(180, 140, [])).toEqual([45, 35]);
		expect(roomAround(400, 1, [])).toEqual([100, 50]);
		expect(roomAround(1, 1, [])).toEqual([10, 10]);
		expect(roomAround(100, 100, path(false, nd(0, 0), nd(50, 190)))).toEqual([25, 90]);
	});
	it("K97 a point is held at the end of the room, and on the frame when it is just outside", () => {
		const at = (p: Pt, snap: boolean, step: number, edge = true) => snapPoint(p, snap, step, 180, 140, { x: 45, y: 35, edge });
		expect(at([-500, 500], false, 10)).toEqual([-45, 175]);
		expect(at([-4, 144], false, 10)).toEqual([0, 140]);
		expect(at([-6, 147], false, 10)).toEqual([-6, 147]);
		expect(at([-12, 151], true, 10)).toEqual([0, 140]);
		expect(at([-18, 158], true, 10)).toEqual([-20, 160]);
		expect(at([-8, 150], true, 5)).toEqual([-10, 150]);
		expect(at([-4, 144], false, 10, false)).toEqual([-4, 144]);
	});
});

describe("K97 the larger frame", () => {
	it("K97 nothing outside means no change", () => {
		expect(grownFrame({ x: 1, y: 2, w: 100, h: 50 }, path(true, nd(0, 0), nd(100, 0), nd(50, 50)))).toBeNull();
		expect(grownFrame({ x: 1, y: 2, w: 100, h: 50 }, [])).toBeNull();
	});
	it("K97 the frame grows on the side of the point only, and not on the other side of a mirrored shape", () => {
		const up = path(true, nd(0, 0), nd(50, -20), nd(100, 50));
		expect(grownFrame({ x: 10, y: 60, w: 100, h: 50 }, up)).toEqual({ box: { x: 10, y: 40, w: 100, h: 70 }, move: [0, 20] });
		expect(grownFrame({ x: 10, y: 60, w: 100, h: 50, flipV: true }, up)).toEqual({ box: { x: 10, y: 60, w: 100, h: 70 }, move: [0, 20] });
		expect(grownFrame({ x: 10, y: 60, w: 100, h: 50, rot: 180 }, up)?.box).toEqual({ x: 10, y: 60, w: 100, h: 70 });
	});
	it("K97 a handle too far out to be saved makes the frame longer instead of bending the curve", () => {
		const subs = path(false, nd(0, 0, null, [0, 100]), nd(100, 0));
		const g = grownFrame({ x: 0, y: 0, w: 100, h: 1 }, subs);
		expect(g && 100 + g.move[1]).toBeLessThanOrEqual(2 * (g?.box.h ?? 0));
	});

	it("K97 random shapes: every point stays on the slide, the frame holds the path, whole numbers, stable", () => {
		let seed = 97;
		const rnd = (): number => {
			seed = (seed * 1103515245 + 12345) % 2147483648;
			return seed / 2147483648;
		};
		const pick = <T>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)] as T;
		let grew = 0;
		let worst = 0;
		let compared = 0;
		for (let run = 0; run < 3000; run++) {
			const w = pick([1, 2, 17, 180, 333, 1280]);
			const h = pick([0, 1, 3, 140, 251, 720]);
			const el: Placed = { x: Math.round(rnd() * 900 - 100), y: Math.round(rnd() * 600 - 100), w, h, rot: pick([0, 0, 30, 45, 90, 180, 270, 359.5, rnd() * 360]), flipH: rnd() < 0.5, flipV: rnd() < 0.5 };
			const [rx, ry] = roomAround(w, Math.max(1, h), []);
			const p = (): Pt => [rnd() * (w + 2 * rx) - rx, rnd() * (h + 2 * ry) - ry];
			const subs = Array.from({ length: 1 + Math.floor(rnd() * 2) }, () => ({
				closed: rnd() < 0.6,
				nodes: Array.from({ length: 2 + Math.floor(rnd() * 5) }, () => nd(...p(), rnd() < 0.4 ? p() : null, rnd() < 0.4 ? p() : null)),
			}));
			const g = grownFrame(el, subs);
			if (!g) continue;
			grew++;
			const now: Placed = { ...el, ...g.box, pathW: Math.max(1, g.box.w), pathH: Math.max(1, g.box.h) };
			const written = normPoints(subsToPoints(mapSubs(subs, 1, 1, ...g.move)), now.pathW ?? 1, now.pathH ?? 1);
			const back = pointsToSubs(written).subs;
			const old = pointsToSubs(subsToPoints(subs)).subs;
			back.forEach((s, si) => s.nodes.forEach((n, ni) => {
				const o = subs[si]?.nodes[ni];
				if (!o || old[si]?.nodes.length !== s.nodes.length) return;
				for (const [a, b] of [[[n.x, n.y], [o.x, o.y]], [n.hIn, o.hIn], [n.hOut, o.hOut]] as [Pt | null, Pt | null][]) {
					if (!a || !b) continue;
					const P = slidePoint(now, ...a);
					const Q = slidePoint(el, ...b);
					compared++;
					worst = Math.max(worst, Math.hypot(P[0] - Q[0], P[1] - Q[1]));
				}
			}));
			for (const v of Object.values(g.box)) expect(Number.isInteger(v) && !Object.is(v, -0)).toBe(true);
			expect(g.box.w).toBeGreaterThanOrEqual(w);
			expect(g.box.h).toBeGreaterThanOrEqual(h);
			const r = drawnRange(back);
			expect(r && r.x0 >= -0.02 && r.y0 >= -0.02 && r.x1 <= g.box.w + 0.02 && r.y1 <= g.box.h + 0.02).toBe(true);
		}
		expect(grew).toBeGreaterThan(2000);
		expect(compared).toBeGreaterThan(10000);
		expect(worst).toBeLessThan(0.01);
	});
});

describe("K97 the exported shape", () => {
	it("K97 the pptx has the new frame and path, and the points lie where the canvas has them", async () => {
		const old: Placed = { x: 300, y: 200, w: 180, h: 140, rot: 30, flipH: true };
		const subs = path(true, nd(0, 140), nd(90, -35, [60, -35], [120, -35]), nd(180, 140));
		const g = grownFrame(old, subs);
		if (!g) throw new Error("no growth");
		const el = { ...old, ...g.box, pathW: g.box.w, pathH: g.box.h, id: "s", type: "shape", shape: "custGeom", fill: "4D9DE0", points: subsToPoints(mapSubs(subs, 1, 1, ...g.move)) };
		const deck = normalizeDeck({ format: "deckjson", version: 1, pages: [{ id: "p", elements: [el] }] }).deck;
		const zip = await JSZip.loadAsync((await exportPptx(deck, { doc: document })).bytes);
		const xml = (await zip.file("ppt/slides/slide1.xml")?.async("string")) ?? "";
		const PX = 9525;
		const nums = (re: RegExp): number[] => (re.exec(xml) ?? []).slice(1).map(Number);
		const [x = NaN, y = NaN] = nums(/<a:off x="(-?\d+)" y="(-?\d+)"\/><a:ext cx="\d+" cy="\d+"\/><\/a:xfrm><a:custGeom>/);
		const [w = NaN, h = NaN] = nums(/<a:ext cx="(\d+)" cy="(\d+)"\/><\/a:xfrm><a:custGeom>/);
		const [pw = NaN, ph = NaN] = nums(/<a:path w="(\d+)" h="(\d+)"/);
		const out: Placed = { x: x / PX, y: y / PX, w: w / PX, h: h / PX, pathW: pw, pathH: ph, rot: 30, flipH: true };
		expect([out.w, out.h]).toEqual([g.box.w, g.box.h]);
		const cust = /<a:custGeom>[\s\S]*<\/a:custGeom>/.exec(xml)?.[0] ?? "";
		const pts = Array.from(cust.matchAll(/<a:(moveTo|lnTo|cubicBezTo)>([\s\S]*?)<\/a:\1>/g)).map((m) => Array.from((m[2] ?? "").matchAll(/<a:pt x="(-?\d+)" y="(-?\d+)"/g)).at(-1));
		expect(pts).toHaveLength(3);
		[[0, 140], [90, -35], [180, 140]].forEach(([px = 0, py = 0], i) => {
			const a = slidePoint(out, Number(pts[i]?.[1]), Number(pts[i]?.[2]));
			const b = slidePoint(old, px, py);
			expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThan(0.02);
		});
	});
});
