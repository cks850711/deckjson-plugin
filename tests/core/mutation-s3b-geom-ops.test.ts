/* Tests added after the stage 3b mutation run: the rules of the shape editor's edits (K32). */
import { describe, expect, it } from "vitest";
import type { GNode, GSub, Pt } from "../../src/core/model/geom-nodes";
import { flipSub, moveHandle, moveNode, removeNode, segData, splitSegment, subsData, toggleNode } from "../../src/core/model/geom-ops";

const nd = (x: number, y: number, hIn: Pt | null = null, hOut: Pt | null = null): GNode => ({ x, y, hIn, hOut });
const sub = (closed: boolean, ...nodes: GNode[]): GSub => ({ closed, nodes });
const xys = (s: GSub): number[][] => s.nodes.map((n) => [n.x, n.y]);

describe("moving an anchor and its handles", () => {
	it("S3b-mut K32 an anchor with only one handle moves it and does not invent the other", () => {
		const a = nd(10, 10, null, [20, 10]);
		moveNode(a, [15, 12]);
		expect([a.x, a.y, a.hIn, a.hOut]).toEqual([15, 12, null, [25, 12]]);
		const b = nd(10, 10, [0, 10], null);
		moveNode(b, [5, 5]);
		expect([b.x, b.y, b.hIn, b.hOut]).toEqual([5, 5, [-5, 5], null]);
	});

	it("S3b-mut K32 dragging one handle turns the other to the opposite direction at its own length, whichever side it is", () => {
		const out = nd(10, 20, [4, 14], [16, 28]); /* hOut is 6 right and 8 down: length 10 */
		moveHandle(out, "hIn", [6, 23], false); /* hIn dragged to 4 left, 3 down */
		expect(out.hIn).toEqual([6, 23]);
		expect(out.hOut).toEqual([18, 14]);
		const inn = nd(10, 20, [4, 14], [16, 28]); /* hIn is 6 left and 6 up: length ~8.49 */
		moveHandle(inn, "hOut", [13, 24], false); /* 3 right, 4 down: unit direction (-0.6, -0.8) for the mirror */
		expect(inn.hOut).toEqual([13, 24]);
		const len = Math.hypot(6, 6);
		expect(inn.hIn?.[0]).toBeCloseTo(10 - 0.6 * len, 9);
		expect(inn.hIn?.[1]).toBeCloseTo(20 - 0.8 * len, 9);
	});

	it("S3b-mut K32 the handle that is dragged is a copy of the point and with Alt the other one stays", () => {
		const p: Pt = [30, 40];
		const n = nd(10, 20, [4, 14], [16, 28]);
		moveHandle(n, "hOut", p, true);
		expect(n.hOut).toEqual([30, 40]);
		expect(n.hOut).not.toBe(p);
		expect(n.hIn).toEqual([4, 14]);
	});

	it("S3b-mut K32 a node with a single handle drags it without making the other", () => {
		const n = nd(10, 20, null, [16, 28]);
		moveHandle(n, "hOut", [12, 21], false);
		expect(n.hIn).toBeNull();
		const m = nd(10, 20, [4, 14], null);
		moveHandle(m, "hIn", [1, 1], false);
		expect(m.hOut).toBeNull();
	});

	it("S3b-mut K32 a handle dragged onto its anchor puts the other one on the anchor, not off the page", () => {
		const n = nd(10, 20, [4, 14], [16, 28]);
		moveHandle(n, "hIn", [10, 20], false);
		expect(n.hOut).toEqual([10, 20]);
	});
});

describe("cutting a segment", () => {
	it("S3b-mut K32 a straight segment gets a node in the middle, at the index after the cut one", () => {
		const s = sub(false, nd(0, 0), nd(10, 4), nd(20, 8));
		expect(splitSegment(s, 1)).toBe(2);
		expect(xys(s)).toEqual([[0, 0], [10, 4], [15, 6], [20, 8]]);
		const first = sub(false, nd(0, 0), nd(10, 4), nd(20, 8));
		expect(splitSegment(first, 0)).toBe(1);
		expect(xys(first)).toEqual([[0, 0], [5, 2], [10, 4], [20, 8]]);
	});

	it("S3b-mut K32 a curved segment keeps its shape and the new node goes in the right place", () => {
		const s = sub(false, nd(0, 0), nd(40, 0, [30, 20], [50, 0]), nd(80, 0));
		expect(splitSegment(s, 0)).toBe(1);
		/* The segment 0 -> (40,0) has only the far handle (30,20): its cut is worked by hand. */
		const mn = s.nodes[1];
		expect(s.nodes).toHaveLength(4);
		expect(mn?.x).toBeCloseTo(0.125 * 0 + 0.375 * 0 + 0.375 * 30 + 0.125 * 40, 9);
		expect(mn?.y).toBeCloseTo(0.375 * 20, 9);
		expect(s.nodes[2]).toMatchObject({ x: 40, y: 0, hOut: [50, 0] });
		expect(s.nodes[0]?.hOut).toBeNull();
	});

	it("S3b-mut K32 a cut at the last segment of a closed path wraps to the first node", () => {
		const s = sub(true, nd(0, 0), nd(10, 0), nd(10, 10));
		expect(splitSegment(s, 2)).toBe(3);
		expect(xys(s)).toEqual([[0, 0], [10, 0], [10, 10], [5, 5]]);
	});

	it("S3b-mut K32 a side that had no handle is not left with one on top of its anchor", () => {
		const s = sub(false, nd(5, 3), nd(15, 3, [12, 5], null));
		splitSegment(s, 0);
		expect(s.nodes[0]?.hOut).toBeNull();
		expect(s.nodes[2]?.hIn).not.toBeNull();
		const t = sub(false, nd(5, 3, null, [8, 6]), nd(15, 3));
		splitSegment(t, 0);
		expect(t.nodes[2]?.hIn).toBeNull();
	});

	it("S3b-mut K32 a handle exactly 1e-9 away from its anchor is still a handle", () => {
		const kept = sub(false, nd(0, 0, null, [2e-9, 0]), nd(10, 0));
		splitSegment(kept, 0);
		expect(kept.nodes[0]?.hOut).toEqual([1e-9, 0]);
		const keptY = sub(false, nd(0, 0, null, [0, 2e-9]), nd(10, 0));
		splitSegment(keptY, 0);
		expect(keptY.nodes[0]?.hOut).toEqual([0, 1e-9]);
	});

	it("S3b-mut K32 a cut at a node that does not exist changes nothing", () => {
		const s = sub(false, nd(0, 0), nd(10, 0));
		expect(splitSegment(s, 7)).toBe(7);
		expect(s.nodes).toHaveLength(2);
		const empty = sub(false);
		expect(splitSegment(empty, 0)).toBe(0);
	});
});

describe("smooth and corner, flip, remove", () => {
	it("S3b-mut K32 a node with one handle only becomes a corner, a node with none becomes smooth", () => {
		const one = nd(5, 5, null, [8, 8]);
		toggleNode(sub(false, nd(0, 0), one, nd(10, 0)), 1);
		expect([one.hIn, one.hOut]).toEqual([null, null]);
		const other = nd(5, 5, [2, 2], null);
		toggleNode(sub(false, nd(0, 0), other, nd(10, 0)), 1);
		expect([other.hIn, other.hOut]).toEqual([null, null]);
	});

	it("S3b-mut K32 toggling a node that does not exist does nothing", () => {
		const s = sub(false, nd(0, 0), nd(10, 0));
		expect(() => {
			toggleNode(s, 5);
		}).not.toThrow();
		expect(s.nodes.map((n) => [n.hIn, n.hOut])).toEqual([[null, null], [null, null]]);
	});

	it("S3b-mut K32 a closed path keeps its first node when flipped, an open path is simply reversed, handles swap", () => {
		const closed = sub(true, nd(0, 0, null, [1, 1]), nd(10, 0, [9, 0], [11, 0]), nd(10, 10));
		flipSub(closed);
		expect(xys(closed)).toEqual([[0, 0], [10, 10], [10, 0]]);
		expect(closed.nodes[0]).toMatchObject({ hIn: [1, 1], hOut: null });
		expect(closed.nodes[2]).toMatchObject({ hIn: [11, 0], hOut: [9, 0] });
		const open = sub(false, nd(0, 0), nd(10, 0), nd(10, 10));
		flipSub(open);
		expect(xys(open)).toEqual([[10, 10], [10, 0], [0, 0]]);
	});

	it("S3b-mut K32 flipping a subpath with no nodes leaves it empty", () => {
		const s = sub(false);
		flipSub(s);
		expect(s.nodes).toEqual([]);
		const c = sub(true);
		flipSub(c);
		expect(c.nodes).toEqual([]);
	});

	it("S3b-mut K32 removing a node of a subpath that does not exist does nothing, and a short subpath goes", () => {
		const subs = [sub(false, nd(0, 0), nd(1, 1), nd(2, 2))];
		removeNode(subs, 4, 0);
		expect(subs).toHaveLength(1);
		expect(subs[0]?.nodes).toHaveLength(3);
		removeNode(subs, 0, 1);
		expect(subs[0]?.nodes).toHaveLength(2);
		removeNode(subs, 0, 0);
		expect(subs).toHaveLength(0);
	});
});

describe("path data", () => {
	it("S3b-mut K32 a segment is L when straight and C with both control points when it has a handle on either side", () => {
		expect(segData(nd(0, 0), nd(10, 20))).toBe("L10,20");
		expect(segData(nd(0, 0, null, [3, 4]), nd(10, 20))).toBe("C3,4,10,20,10,20");
		expect(segData(nd(0, 0), nd(10, 20, [7, 8], null))).toBe("C0,0,7,8,10,20");
		expect(segData(nd(0, 0, null, [3, 4]), nd(10, 20, [7, 8], null))).toBe("C3,4,7,8,10,20");
	});

	it("S3b-mut K32 the mapping functions are applied to every coordinate", () => {
		const X = (v: number): number => v * 2;
		const Y = (v: number): number => v + 1;
		expect(segData(nd(0, 0, null, [3, 4]), nd(10, 20, [7, 8], null), X, Y)).toBe("C6,5,14,9,20,21");
		expect(segData(nd(0, 0), nd(10, 20), X, Y)).toBe("L20,21");
	});

	it("S3b-mut K32 an open path is M and segments, a closed one ends with the closing segment and Z", () => {
		const open = sub(false, nd(0, 0), nd(10, 0), nd(10, 10));
		expect(subsData([open])).toBe("M0,0L10,0L10,10");
		const closed = sub(true, nd(0, 0), nd(10, 0), nd(10, 10));
		expect(subsData([closed])).toBe("M0,0L10,0L10,10L0,0Z");
		expect(subsData([sub(true, nd(0, 0), nd(10, 0, null, [12, 2]))])).toBe("M0,0L10,0C12,2,0,0,0,0Z");
		expect(subsData([open, closed])).toBe("M0,0L10,0L10,10M0,0L10,0L10,10L0,0Z");
	});

	it("S3b-mut K32 a closed subpath of one node is only its start, and one with no nodes is skipped", () => {
		expect(subsData([sub(true, nd(5, 5))])).toBe("M5,5");
		expect(subsData([sub(true), sub(false, nd(1, 1), nd(2, 2))])).toBe("M1,1L2,2");
		expect(subsData([])).toBe("");
	});

	it("S3b-mut K32 the mapping functions apply to the start and the closing segment too", () => {
		const X = (v: number): number => v + 100;
		const Y = (v: number): number => v * 3;
		expect(subsData([sub(true, nd(1, 1), nd(2, 2), nd(3, 1))], X, Y)).toBe("M101,3L102,6L103,3L101,3Z");
	});
});
