import { describe, expect, it } from "vitest";
import { GRAD_MAX } from "../../src/core/model/constants";
import { LINE_KINDS, lineArrows } from "../../src/core/model/shapes";
import { ARROW_CHOICES, SHAPE_FIELDS, addStop, adjSliders, arrowChoice, gradAngle, moveStop, newGradient, removeStop, setArrowChoice, stopPos } from "../../src/core/model/shape-props";
import type { Gradient } from "../../src/core/model/types";

// K18: what the shape panel does to the deck, as plain functions (gradient, yellow-dot sliders, line
// arrows). The controls that call them are tested in tests/editor/editor-shape-*.test.ts.

const grad = (...pos: number[]): Gradient => ({ type: "linear", angle: 90, stops: pos.map((p, i) => ({ pos: p, color: `0${String(i)}0000` })) });
const positions = (g: Gradient): number[] => g.stops.map((s) => s.pos);

describe("K18 a new gradient", () => {
	it("K18 starts from the fill and goes to white, linear at 90 degrees", () => {
		expect(newGradient("1F3A5F")).toEqual({ type: "linear", angle: 90, stops: [{ pos: 0, color: "1F3A5F" }, { pos: 100, color: "FFFFFF" }] });
	});

	it("K18 a shape without a fill starts from the default blue", () => {
		expect(newGradient(null).stops[0]?.color).toBe("4D9DE0");
		expect(newGradient(undefined).stops[0]?.color).toBe("4D9DE0");
	});
});

describe("K18 the angle and the position of a stop", () => {
	it("K18 the angle is a whole number from 0 to 359", () => {
		expect([gradAngle(45), gradAngle(45.6), gradAngle(0), gradAngle(359), gradAngle(360), gradAngle(-90)]).toEqual([45, 46, 0, 359, 0, 270]);
	});

	it("K18 the angle field holds what is typed to 0..359 before it is made whole", () => {
		expect(SHAPE_FIELDS.gradAngle).toMatchObject({ min: 0, max: 359 });
	});

	it("K18 the position is a whole number from 0 to 100 and not a number counts as 0", () => {
		expect([stopPos(70), stopPos(70.4), stopPos(150), stopPos(-5), stopPos(Number.NaN)]).toEqual([70, 70, 100, 0, 0]);
	});
});

describe("K18 moving a stop", () => {
	it("K18 sorts the stops by position and keeps their colours with them", () => {
		const g = grad(0, 20, 40, 60, 80, 100);
		moveStop(g, 0, 50);
		expect(positions(g)).toEqual([20, 40, 50, 60, 80, 100]);
		expect(g.stops[2]?.color).toBe("000000");
	});

	it("K18 holds the position at 0 and 100, the second move counts stops in the new order, equal positions keep their order", () => {
		const g = grad(0, 20, 40, 60, 80, 100);
		moveStop(g, 2, 150);
		moveStop(g, 4, -5);
		expect(positions(g)).toEqual([0, 0, 20, 60, 80, 100]);
		expect(g.stops.map((s) => s.color)).toEqual(["000000", "020000", "010000", "030000", "040000", "050000"]);
	});

	it("K18 a stop that does not exist changes nothing", () => {
		const g = grad(0, 100);
		moveStop(g, 5, 50);
		expect(positions(g)).toEqual([0, 100]);
	});
});

describe("K18 adding and deleting stops", () => {
	it("K18 a new stop goes in the middle of the widest gap, with the colour of the stop after it", () => {
		const g = grad(0, 100);
		expect(addStop(g)).toBe(true);
		expect(positions(g)).toEqual([0, 50, 100]);
		expect(g.stops[1]?.color).toBe("010000");
	});

	it("K18 the first of the widest gaps wins and the middle is made whole", () => {
		const g = grad(0, 50, 100);
		addStop(g);
		expect(positions(g)).toEqual([0, 25, 50, 100]);
		const odd = grad(0, 33);
		addStop(odd);
		expect(positions(odd)).toEqual([0, 17, 33]);
	});

	it("K18 stops can be added up to six and no further", () => {
		const g = grad(0, 100);
		for (let i = 0; i < 4; i++) expect(addStop(g)).toBe(true);
		expect(g.stops).toHaveLength(GRAD_MAX);
		expect(addStop(g)).toBe(false);
		expect(g.stops).toHaveLength(GRAD_MAX);
	});

	it("K18 a stop can be deleted down to two and no further", () => {
		const g = grad(0, 50, 100);
		expect(removeStop(g, 1)).toBe(true);
		expect(positions(g)).toEqual([0, 100]);
		expect(removeStop(g, 0)).toBe(false);
		expect(g.stops).toHaveLength(2);
	});
});

describe("K18 the sliders of the yellow dots", () => {
	it("K18 a rounded rectangle has one, from 0 to 50000, in steps of 125", () => {
		expect(adjSliders({ shape: "roundRect", w: 200, h: 120 })).toEqual([{ index: 0, mi: 0, lo: 0, hi: 50000, step: 125 }]);
	});

	it("K18 a right arrow has two with their own ranges", () => {
		const s = adjSliders({ shape: "rightArrow", w: 220, h: 110 });
		expect(s.map((x) => [x.lo, x.hi, x.step])).toEqual([[0, 100000, 250], [0, 200000, 500]]);
	});

	it("K18 a value no dot refers to gets no slider, and the numbering counts only the sliders", () => {
		const star = adjSliders({ shape: "star5", w: 200, h: 200 });
		expect(star).toHaveLength(1);
		expect(star[0]).toMatchObject({ index: 0, mi: 0, lo: 0, hi: 50000 });
	});

	it("K18 a callout reaches into the negative", () => {
		const s = adjSliders({ shape: "wedgeRectCallout", w: 200, h: 120 });
		expect(s.map((x) => [x.lo, x.hi, x.step])).toEqual([[-500000, 500000, 2500], [-500000, 500000, 2500]]);
	});

	it("K18 a rectangle and a straight line have none, an elbow line has its bend", () => {
		expect(adjSliders({ shape: "rect", w: 100, h: 100 })).toEqual([]);
		expect(adjSliders({ shape: "line", w: 100, h: 0 })).toEqual([]);
		expect(adjSliders({ shape: "elbow", w: 200, h: 100 })).toHaveLength(1);
	});
});

describe("K18 the arrow of a line", () => {
	const line = (shape: string, extra: Record<string, unknown> = {}): { shape: string; arrowBegin?: true } => ({ shape, ...extra });

	it("K18 there are four choices: none, start, end, both", () => {
		expect(ARROW_CHOICES).toEqual(["none", "begin", "end", "both"]);
	});

	it("K18 the choice is read from the kind of line and the start flag", () => {
		expect(arrowChoice(line("line"))).toBe("none");
		expect(arrowChoice(line("arrow"))).toBe("end");
		expect(arrowChoice(line("doubleArrow"))).toBe("both");
		expect(arrowChoice(line("elbow"))).toBe("none");
		expect(arrowChoice(line("elbowArrow"))).toBe("end");
		expect(arrowChoice(line("elbowDoubleArrow"))).toBe("both");
		expect(arrowChoice(line("line", { arrowBegin: true }))).toBe("begin");
		expect(arrowChoice(line("arrow", { arrowBegin: true }))).toBe("both");
	});

	it("K18 end and both are the kinds a reference deck knows, so such a line opens there too", () => {
		const a = line("line");
		setArrowChoice(a, "end");
		expect(a).toEqual({ shape: "arrow" });
		setArrowChoice(a, "both");
		expect(a).toEqual({ shape: "doubleArrow" });
		setArrowChoice(a, "none");
		expect(a).toEqual({ shape: "line" });
	});

	it("K18 an elbow stays an elbow whatever the choice", () => {
		const a = line("elbow");
		for (const c of ARROW_CHOICES) {
			setArrowChoice(a, c);
			expect(LINE_KINDS[a.shape]?.pptx, c).toBe("bentConnector3");
			expect(arrowChoice(a), c).toBe(c);
		}
	});

	it("K18 the start is a flag on a line without an end arrow, and every other choice takes it away", () => {
		const a = line("doubleArrow");
		setArrowChoice(a, "begin");
		expect(a).toEqual({ shape: "line", arrowBegin: true });
		setArrowChoice(a, "end");
		expect(a).toEqual({ shape: "arrow" });
		setArrowChoice(a, "begin");
		setArrowChoice(a, "both");
		expect(a).toEqual({ shape: "doubleArrow" });
	});

	it("K18 what is drawn and exported: the heads of the kind, plus the start head when flagged", () => {
		expect(lineArrows({ shape: "line" })).toEqual({ begin: false, end: false });
		expect(lineArrows({ shape: "arrow" })).toEqual({ begin: false, end: true });
		expect(lineArrows({ shape: "doubleArrow" })).toEqual({ begin: true, end: true });
		expect(lineArrows({ shape: "line", arrowBegin: true })).toEqual({ begin: true, end: false });
		expect(lineArrows({ shape: "arrow", arrowBegin: true })).toEqual({ begin: true, end: true });
		expect(lineArrows({ shape: "rect" })).toBeNull();
	});
});
