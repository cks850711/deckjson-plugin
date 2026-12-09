import { describe, expect, it } from "vitest";
import type { GNode, GSub } from "../../src/core/model/geom-nodes";
import { pointsToSubs, scaledPoints, subsToPoints } from "../../src/core/model/geom-nodes";
import { flipSub, moveHandle, moveNode, penHandle, removeNode, snapPoint, splitSegment, subsData, toggleNode } from "../../src/core/model/geom-ops";
import type { PathPoint } from "../../src/core/model/types";

const nd = (x: number, y: number, hIn: [number, number] | null = null, hOut: [number, number] | null = null): GNode => ({ x, y, hIn, hOut });
const tri = (): GSub => ({ closed: true, nodes: [nd(0, 100), nd(90, 0), nd(180, 100)] });

describe("K32 snapping", () => {
	it("K32 a point lands on the nearest grid point and is held inside the box", () => {
		expect(snapPoint([23, 37], true, 10, 180, 140)).toEqual([20, 40]);
		expect(snapPoint([23, 37], false, 10, 180, 140)).toEqual([23, 37]);
		expect(snapPoint([-4, 144], false, 10, 180, 140)).toEqual([0, 140]);
		expect(snapPoint([97, 66], true, 25, 180, 140)).toEqual([100, 75]);
	});
});

describe("K32 handles", () => {
	it("K32 a pen drag makes two mirrored handles", () => {
		const n = nd(90, 30);
		penHandle(n, [130, 30]);
		expect(n.hOut).toEqual([130, 30]);
		expect(n.hIn).toEqual([50, 30]);
	});
	it("K32 dragging an anchor carries both handles", () => {
		const n = nd(90, 30, [50, 30], [130, 30]);
		moveNode(n, [110, 40]);
		expect([n.x, n.y, n.hIn, n.hOut]).toEqual([110, 40, [70, 40], [150, 40]]);
	});
	it("K32 a dragged handle mirrors the other at its old length, and Alt splits the pair", () => {
		const n = nd(90, 0, [45, 0], [135, 0]);
		moveHandle(n, "hOut", [90, 20], false);
		expect(n.hIn?.[0]).toBeCloseTo(90);
		expect(n.hIn?.[1]).toBeCloseTo(-45);
		const m = nd(90, 0, [45, 0], [135, 0]);
		moveHandle(m, "hOut", [90, 20], true);
		expect(m.hIn).toEqual([45, 0]);
	});
	it("K32 an anchor with one handle moves it alone", () => {
		const n = nd(90, 0, null, [135, 0]);
		moveHandle(n, "hOut", [100, 20], false);
		expect(n.hIn).toBeNull();
	});
});

describe("K32 structure edits", () => {
	it("K32 splitting a straight segment puts a corner node in its middle", () => {
		const s = tri();
		expect(splitSegment(s, 0)).toBe(1);
		expect(s.nodes[1]).toEqual(nd(45, 50));
	});
	it("K32 splitting the closing segment wraps around", () => {
		const s = tri();
		expect(splitSegment(s, 2)).toBe(3);
		expect(s.nodes[3]).toEqual(nd(90, 100));
	});
	it("K32 splitting a curve keeps its shape and leaves a straight side straight", () => {
		const s: GSub = { closed: false, nodes: [nd(0, 0, null, [0, 100]), nd(100, 0, [100, 100], null)] };
		splitSegment(s, 0);
		const m = s.nodes[1];
		expect(m?.x).toBeCloseTo(50);
		expect(m?.y).toBeCloseTo(75);
		const t: GSub = { closed: false, nodes: [nd(0, 0, null, [40, 0]), nd(100, 0)] };
		splitSegment(t, 0);
		expect(t.nodes[2]?.hIn).toBeNull();
		expect(t.nodes[1]?.hIn).not.toBeNull();
	});
	it("K32 toggling makes handles of a quarter of the neighbours' vector and back", () => {
		const s = tri();
		toggleNode(s, 1);
		expect(s.nodes[1]?.hIn).toEqual([45, 0]);
		expect(s.nodes[1]?.hOut).toEqual([135, 0]);
		toggleNode(s, 1);
		expect(s.nodes[1]?.hIn).toBeNull();
	});
	it("K32 the first node of a closed path looks around the ring; an open end uses itself", () => {
		const s = tri();
		toggleNode(s, 0);
		expect(s.nodes[0]?.hOut).toEqual([-22.5, 75]);
		const o: GSub = { closed: false, nodes: [nd(0, 0), nd(40, 40)] };
		toggleNode(o, 0);
		expect(o.nodes[0]?.hOut).toEqual([10, 10]);
		expect(o.nodes[0]?.hIn).toEqual([-10, -10]);
	});
	it("K32 flipping reverses the nodes, swaps handles and keeps a closed path's first node", () => {
		const s: GSub = { closed: true, nodes: [nd(0, 0, null, [5, 0]), nd(10, 0), nd(10, 10)] };
		flipSub(s);
		expect(s.nodes.map((n) => [n.x, n.y])).toEqual([[0, 0], [10, 10], [10, 0]]);
		expect(s.nodes[0]?.hIn).toEqual([5, 0]);
	});
	it("K32 removing a node keeps the others' handles and drops a subpath left with one", () => {
		const subs = [tri()];
		const keep = nd(0, 0, [1, 1], [2, 2]);
		subs[0]?.nodes.unshift(keep);
		removeNode(subs, 0, 2);
		expect(subs[0]?.nodes).toHaveLength(3);
		expect(subs[0]?.nodes[0]?.hIn).toEqual([1, 1]);
		removeNode(subs, 0, 0);
		removeNode(subs, 0, 0);
		expect(subs).toHaveLength(0);
	});
});

describe("K32 the path written for the shape", () => {
	it("K32 saved points have two decimals, a straight closing segment is left to the close", () => {
		const s: GSub = { closed: true, nodes: [nd(33.456, 21.789), nd(150.123, 30.5), nd(90.999, 110.004)] };
		const pts = subsToPoints([s]);
		expect(pts[0]).toEqual({ x: 33.46, y: 21.79, moveTo: true });
		expect(pts.at(-1)).toEqual({ close: true });
		expect(pts).toHaveLength(4);
	});
	it("K32 a curved closing segment is written out and smooth anchors become cubic curves", () => {
		const s: GSub = { closed: true, nodes: [nd(0, 0, [-5, 0], [5, 0]), nd(10, 0), nd(10, 10)] };
		const pts = subsToPoints([s]);
		expect(pts[1]).toMatchObject({ curve: { type: "cubic", x1: 5, y1: 0, x2: 10, y2: 0 } });
		expect(pts.at(-2)).toMatchObject({ x: 0, y: 0, curve: { type: "cubic", x1: 10, y1: 10, x2: -5, y2: 0 } });
	});
	it("K32 a subpath of one node is dropped", () => {
		expect(subsToPoints([{ closed: false, nodes: [nd(1, 1)] }])).toEqual([]);
	});
	it("K32 quadratic curves open as the equal cubic and arcs are reported as lossy", () => {
		const q: PathPoint[] = [{ x: 0, y: 0, moveTo: true }, { x: 100, y: 0, curve: { type: "quadratic", x1: 50, y1: 60 } }];
		const r = pointsToSubs(q);
		expect(r.lossy).toBe(false);
		expect(r.subs[0]?.nodes[0]?.hOut?.[1]).toBeCloseTo(40);
		const a: PathPoint[] = [{ x: 0, y: 0, moveTo: true }, { x: 0, y: 0, curve: { type: "arc", wR: 50, hR: 50, stAng: 10800000, swAng: 5400000 } }];
		expect(pointsToSubs(a).lossy).toBe(true);
	});
	it("K32 a closed path whose last node is its first folds into the first node's in-handle", () => {
		const pts: PathPoint[] = [
			{ x: 0, y: 0, moveTo: true }, { x: 10, y: 0 }, { x: 10, y: 10 },
			{ x: 0, y: 0, curve: { type: "cubic", x1: 5, y1: 10, x2: -3, y2: 4 } }, { close: true },
		];
		const s = pointsToSubs(pts).subs[0];
		expect(s?.closed).toBe(true);
		expect(s?.nodes).toHaveLength(3);
		expect(s?.nodes[0]?.hIn).toEqual([-3, 4]);
	});
	it("K32 the path space is re-aimed at the shape's size right now", () => {
		const pts = scaledPoints({ w: 280, h: 140, pathW: 140, pathH: 140, points: [{ x: 10, y: 10, moveTo: true }, { x: 20, y: 20, curve: { type: "quadratic", x1: 15, y1: 5 } }] });
		expect(pts[0]).toMatchObject({ x: 20, y: 10 });
		expect(pts[1]).toMatchObject({ x: 40, curve: { x1: 30, y1: 5 } });
	});
	it("K32 path data maps through the given scale", () => {
		const s: GSub = { closed: true, nodes: [nd(0, 0), nd(10, 0), nd(10, 10)] };
		expect(subsData([s], (v) => v + 16, (v) => v + 16)).toBe("M16,16L26,16L26,26L16,16Z");
	});
});
