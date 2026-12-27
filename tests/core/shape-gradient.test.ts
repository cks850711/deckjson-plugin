// @vitest-environment happy-dom
// R05: a linear gradient on a shape runs at its angle on the slide, whatever the shape's proportions.
// The export writes <a:lin scaled="0">: the angle is not stretched with the frame, the colors change
// across lines perpendicular to it, and the first and last color sit at opposite corners. The tests
// read the gradient drawn on the canvas back as "how far along is this point" and compare that.
import { afterEach, describe, expect, it } from "vitest";
import { gradCss } from "../../src/core/render/shape";
import { byId, deckOf, draw, type Rec } from "./render-dom";

const stops = [{ pos: 0, color: "2E6DA4" }, { pos: 100, color: "F2C14E" }];

async function gradientOf(w: number, h: number, angle: number, extra: Rec = {}): Promise<Element> {
	const sh = { id: "s", type: "shape", shape: "rect", x: 0, y: 0, w, h, fill: "CCCCCC", grad: { type: "linear", angle, stops }, ...extra };
	const { host } = await draw(deckOf([sh]), { idPrefix: "t" });
	const g = byId(host, "s")?.querySelector("linearGradient, radialGradient");
	if (!g) throw new Error("no gradient drawn");
	return g;
}

const num = (g: Element, k: string): number => Number(g.getAttribute(k));

/** How far along the drawn gradient a point of the shape is: 0 at the first color, 1 at the last. */
function along(g: Element, w: number, h: number, x: number, y: number): number {
	const user = g.getAttribute("gradientUnits") === "userSpaceOnUse";
	const [px, py] = user ? [x, y] : [x / w, y / h];
	const [dx, dy] = [num(g, "x2") - num(g, "x1"), num(g, "y2") - num(g, "y1")];
	return ((px - num(g, "x1")) * dx + (py - num(g, "y1")) * dy) / (dx * dx + dy * dy);
}

afterEach(() => document.body.replaceChildren());

describe("R05 angle of a linear gradient on a shape", () => {
	const SIZES = [[400, 100], [80, 320], [200, 200]] as const;
	const ANGLES = [30, 45, 100, 135, 200, 225, 315, 359];

	it.each(SIZES)("R05 on a %i x %i shape the colors change across lines perpendicular to the angle", async (w, h) => {
		for (const angle of ANGLES) {
			const g = await gradientOf(w, h, angle);
			const a = (angle * Math.PI) / 180;
			const mid = along(g, w, h, w / 2, h / 2);
			expect(mid, `${angle}`).toBeCloseTo(0.5, 6);
			// Moving at a right angle to the gradient does not change the color, moving along it does
			expect(along(g, w, h, w / 2 - 30 * Math.sin(a), h / 2 + 30 * Math.cos(a)), `${angle}`).toBeCloseTo(0.5, 6);
			expect(along(g, w, h, w / 2 + 30 * Math.cos(a), h / 2 + 30 * Math.sin(a)), `${angle}`).toBeGreaterThan(0.5);
		}
	});

	it.each(SIZES)("R05 on a %i x %i shape the first and last colors are at opposite corners", async (w, h) => {
		for (const angle of ANGLES) {
			const g = await gradientOf(w, h, angle);
			const at = [[0, 0], [w, 0], [0, h], [w, h]].map(([x = 0, y = 0]) => along(g, w, h, x, y));
			expect(Math.min(...at), `${angle}`).toBeCloseTo(0, 6);
			expect(Math.max(...at), `${angle}`).toBeCloseTo(1, 6);
		}
	});

	it("R05 0, 90, 180 and 270 degrees are drawn as before", async () => {
		const ends: Record<number, number[]> = { 0: [0, 0.5, 1, 0.5], 90: [0.5, 0, 0.5, 1], 180: [1, 0.5, 0, 0.5], 270: [0.5, 1, 0.5, 0] };
		for (const [angle, want] of Object.entries(ends)) {
			const g = await gradientOf(400, 100, Number(angle));
			expect(g.getAttribute("gradientUnits"), angle).toBeNull();
			["x1", "y1", "x2", "y2"].forEach((k, i) => expect(num(g, k), `${angle} ${k}`).toBeCloseTo(want[i] ?? NaN, 9));
		}
	});

	it("R05 the faces of a cube stay apart: one slanted line, lighter and darker colors", async () => {
		const faces = async (angle: number): Promise<{ lines: string[]; colors: string[] }> => {
			const sh = { id: "s", type: "shape", shape: "cube", x: 0, y: 0, w: 300, h: 100, fill: "CCCCCC", grad: { type: "linear", angle, stops } };
			const { host } = await draw(deckOf([sh]), { idPrefix: "t" });
			const el = byId(host, "s");
			const refs = Array.from(el?.querySelectorAll("path") ?? []).map((p) => /^url\(#(.+)\)$/.exec(p.getAttribute("fill") ?? "")?.[1]);
			const grads = refs.filter((r) => r !== undefined).map((r) => Array.from(el?.querySelectorAll("linearGradient") ?? []).find((g) => g.id === r));
			return {
				lines: grads.map((g) => ["x1", "y1", "x2", "y2"].map((k) => g?.getAttribute(k)).join(" ")),
				colors: grads.map((g) => g?.querySelector("stop")?.getAttribute("stop-color") ?? ""),
			};
		};
		const slanted = await faces(45);
		expect(slanted.lines).toHaveLength(3);
		expect(new Set(slanted.lines).size).toBe(1);
		// Front as given, then the top face lighter and the side darker, as in a cube with a plain fill
		expect(slanted.colors[0]).toBe("#2E6DA4");
		expect(new Set(slanted.colors).size).toBe(3);
		// At a straight angle every face still runs through all the colors on its own, unshaded
		expect((await faces(0)).colors).toEqual(["#2E6DA4", "#2E6DA4", "#2E6DA4"]);
	});

	it("R05 a shape and a text box with the same gradient agree, and a radial gradient is unchanged", async () => {
		// CSS counts from the top and puts the end colors at the corners, which is the same line
		expect(gradCss({ type: "linear", angle: 45, stops })).toContain("linear-gradient(135deg,");
		const g = await gradientOf(400, 100, 0, { grad: { type: "radial", angle: 0, stops } });
		expect(["cx", "cy", "r"].map((k) => g.getAttribute(k))).toEqual(["50%", "50%", "70.7%"]);
		expect(g.getAttribute("gradientUnits")).toBeNull();
	});
});
