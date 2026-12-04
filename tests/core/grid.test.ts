import { describe, expect, it } from "vitest";
import { clampInterval, gridPaths, gridStep, GRID_DEFAULTS, MM_PX, normGrid, sizeFromUnit, sizeInUnit, type GridSettings } from "../../src/core/model/grid";
import { moveSelection, snapEdgeX, snapEdgeY, snapMove, snapPick } from "../../src/core/model/snap";

const on = (extra: Partial<GridSettings> = {}): GridSettings => ({ ...GRID_DEFAULTS, on: true, ...extra });

describe("K30 the grid settings", () => {
	it("K30 start with the grid off, snapping on, 5 mm, every 5th and 10th line, light grey", () => {
		expect(GRID_DEFAULTS).toEqual({ on: false, snap: true, size: (5 * 96) / 25.4, sub: 5, major: 10, color: "ADB5BD" });
		expect(MM_PX).toBeCloseTo(3.7795, 4);
	});
	it("K30 anything that is not a settings object gives the defaults", () => {
		expect(normGrid(undefined)).toEqual(GRID_DEFAULTS);
		expect(normGrid(null)).toEqual(GRID_DEFAULTS);
		expect(normGrid("grid")).toEqual(GRID_DEFAULTS);
	});
	it("K30 good values are kept, the colour in capitals", () => {
		expect(normGrid({ on: true, snap: false, size: 30, sub: 3, major: 6, color: "e76f51" })).toEqual({ on: true, snap: false, size: 30, sub: 3, major: 6, color: "E76F51" });
	});
	it("K30 bad values fall back one by one", () => {
		const g = normGrid({ on: 1, size: 0.5, sub: "x", major: 999, color: "red" });
		expect(g).toEqual({ ...GRID_DEFAULTS, on: true, major: 200 });
		expect(normGrid({ size: 5000 }).size).toBe(GRID_DEFAULTS.size);
	});
	it("K30 snapping is on unless it is explicitly false", () => {
		expect(normGrid({}).snap).toBe(true);
		expect(normGrid({ snap: false }).snap).toBe(false);
	});
	it("K30 the snap step is the grid size only while the grid is shown and snapping is on", () => {
		expect(gridStep(on({ size: 20 }))).toBe(20);
		expect(gridStep(on({ size: 20, snap: false }))).toBe(0);
		expect(gridStep({ ...on({ size: 20 }), on: false })).toBe(0);
	});
});

describe("K30 the grid size and its units", () => {
	it("K30 millimetres, pixels, points and centimetres turn into pixels", () => {
		expect(sizeFromUnit(5, "mm")).toBeCloseTo(5 * MM_PX, 9);
		expect(sizeFromUnit(17, "px")).toBe(17);
		expect(sizeFromUnit(12, "pt")).toBeCloseTo(16, 9);
		expect(sizeFromUnit(1, "cm")).toBeCloseTo(96 / 2.54, 9);
	});
	it("K30 a size under 1 pixel becomes 1 and over 800 becomes 800", () => {
		expect(sizeFromUnit(0.5, "px")).toBe(1);
		expect(sizeFromUnit(5000, "px")).toBe(800);
	});
	it("K30 zero, negative or no number is refused", () => {
		expect(sizeFromUnit(0, "mm")).toBeNull();
		expect(sizeFromUnit(-3, "mm")).toBeNull();
		expect(sizeFromUnit(Number.NaN, "mm")).toBeNull();
	});
	it("K30 the size is shown in the unit with at most three decimals", () => {
		expect(sizeInUnit(5 * MM_PX, "mm")).toBe(5);
		expect(sizeInUnit(17, "px")).toBe(17);
		expect(sizeInUnit(17, "cm")).toBe(0.45);
	});
});

describe("K30 the line intervals", () => {
	it("K30 are whole numbers from 1 to 200", () => {
		expect(clampInterval(3, 5)).toBe(3);
		expect(clampInterval(2.6, 5)).toBe(3);
		expect(clampInterval(300, 5)).toBe(200);
		expect(clampInterval(-4, 5)).toBe(1);
	});
	it("K30 0 or no number keeps the previous value", () => {
		expect(clampInterval(0, 7)).toBe(7);
		expect(clampInterval(Number.NaN, 7)).toBe(7);
	});
});

describe("K30 drawing the grid", () => {
	it("K30 gives three paths: dashed lines, fine lines and thick lines", () => {
		const [dash, fine, thick] = gridPaths(100, 50, on({ size: 10, sub: 2, major: 5 }));
		expect(dash).toContain("M10 0V50");
		expect(dash).not.toContain("M20 0V50");
		expect(fine).toContain("M20 0V50");
		expect(fine).toContain("M0 20H100");
		expect(thick).toContain("M0 0V50");
		expect(thick).toContain("M50 0V50");
		expect(thick).toContain("M0 50H100");
		expect(fine).not.toContain("M50 0V50");
	});
	it("K30 a thick line wins over a fine line where both fall on the same line", () => {
		const [, fine, thick] = gridPaths(100, 100, on({ size: 10, sub: 5, major: 10 }));
		expect(thick).toContain("M100 0V100");
		expect(fine).toContain("M50 0V100");
		expect(fine).not.toContain("M100 0V100");
	});
	it("K30 stops at the slide's edges", () => {
		const [dash, fine, thick] = gridPaths(95, 95, on({ size: 10, sub: 5, major: 10 }));
		expect(`${dash}${fine}${thick}`).not.toContain("M100");
	});
});

describe("K30 snapping to the grid in the core", () => {
	const guides = { stage: { w: 1280, h: 720 }, zones: [] };
	it("K30 a grid step in the guides is used when the call gives none", () => {
		const g = { ...guides, gridStep: 17 };
		expect(snapEdgeX(100, g, 1)).toBe(102);
		expect(snapEdgeY(100, g, 1)).toBe(102);
		expect(snapMove({ x: 103, y: 83 }, { w: 300, h: 60 }, g, 1)).toEqual({ x: 102, y: 85 });
		expect(snapPick(100, [], 6, 17)).toBe(102);
	});
	it("K30 a step given to the call wins over the guides' step, and 0 turns the grid off", () => {
		const g = { ...guides, gridStep: 17 };
		expect(snapEdgeX(100, g, 1, 0)).toBe(100);
		expect(snapEdgeX(104, g, 1, 10)).toBe(100);
		expect(snapEdgeX(104, g, 1)).toBe(102);
	});
	it("K30 without a step nothing snaps to a grid", () => {
		expect(snapEdgeX(100, guides, 1)).toBe(100);
	});
	it("K30 a guide still wins over a grid line that is nearer", () => {
		const g = { ...guides, gridStep: 17 };
		/* 640 is the centre line; 646 would be the nearest 17 grid line (38 x 17) to 645 */
		expect(snapEdgeX(645, g, 1)).toBe(640);
	});
	it("K30 a moved selection snaps its left and top edges and keeps its shape", () => {
		const g = { ...guides, gridStep: 17 };
		const out = moveSelection([{ id: "a", x: 100, y: 80 }, { id: "b", x: 200, y: 90 }], { x: 100, y: 80, w: 300, h: 60 }, 3, 4, g, 1);
		expect(out).toEqual([{ id: "a", x: 102, y: 85 }, { id: "b", x: 202, y: 95 }]);
	});
});
