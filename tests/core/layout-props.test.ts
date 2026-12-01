import { describe, expect, it } from "vitest";
import { SHADOW_DEF } from "../../src/core/model/constants";
import { DIM_UNITS, PX2CM, SCALE_STOPS, angleValue, dimPatch, dimPx, dimStep, dimText, layoutKind, linkText, newShadow, opacityOf, opacityValue, parseLink, quarterTurn, scaleText, shadowValue, snapScale } from "../../src/core/model/layout-props";
import { NUM_FIELDS, fieldValue } from "../../src/core/model/text-props";
import type { PageElement } from "../../src/core/model/types";

const shape = { id: "s", type: "shape", shape: "rect", x: 100, y: 50, w: 200, h: 100 };
const line = { id: "l", type: "shape", shape: "line", x: 0, y: 0, w: 240, h: 0 };

describe("K16 units of a length", () => {
	it("K16 a pixel is 1/96 inch, so a centimetre is 37.795 pixels", () => {
		expect(PX2CM).toBeCloseTo(2.54 / 96, 12);
		expect(1 / PX2CM).toBeCloseTo(37.7953, 4);
	});

	it("K16 the same length shows as whole px, pt to 1 decimal and cm to 2 decimals", () => {
		expect(DIM_UNITS).toEqual(["px", "pt", "cm"]);
		expect(dimText(321.6, "px")).toBe("322");
		expect(dimText(96, "pt")).toBe("72.0");
		expect(dimText(100, "pt")).toBe("75.0");
		expect(dimText(188.97, "cm")).toBe("5.00");
		expect(dimText(300, "cm")).toBe("7.94");
		expect(dimText(0, "px")).toBe("0");
	});

	it("K16 what is typed goes back to pixels, and text that is not a number counts as 0", () => {
		expect(dimPx("72", "pt")).toBe(96);
		expect(dimPx("5", "cm")).toBeCloseTo(188.976, 3);
		expect(dimPx("321.6", "px")).toBe(321.6);
		expect(dimPx("", "px")).toBe(0);
		expect(dimPx("abc", "cm")).toBe(0);
	});

	it("K16 the arrow keys step 1 px, 0.5 pt or 0.05 cm", () => {
		expect([dimStep("px"), dimStep("pt"), dimStep("cm")]).toEqual([1, 0.5, 0.05]);
	});
});

describe("K16 the scale slider", () => {
	it("K16 it stops at 0.5, 0.8, 1.0, 1.2 and 1.5 and pulls a value within 0.03 onto the stop", () => {
		expect(SCALE_STOPS).toEqual([0.5, 0.8, 1, 1.2, 1.5]);
		expect(snapScale(0.52)).toBe(0.5);
		expect(snapScale(0.48)).toBe(0.5);
		expect(snapScale(0.82)).toBe(0.8);
		expect(snapScale(0.99)).toBe(1);
		expect(snapScale(1.03 - 1e-9)).toBe(1);
		expect(snapScale(1.19)).toBe(1.2);
		expect(snapScale(1.48)).toBe(1.5);
	});

	it("K16 a value 0.03 or more from every stop is left alone", () => {
		expect(snapScale(0.53)).toBe(0.53);
		expect(snapScale(0.65)).toBe(0.65);
		expect(snapScale(1.1)).toBe(1.1);
		expect(snapScale(1.8)).toBe(1.8);
		expect(snapScale(0.1)).toBe(0.1);
	});

	it("K16 the value is shown with 2 decimals and a times sign", () => {
		expect(scaleText(1)).toBe("1.00×");
		expect(scaleText(0.5)).toBe("0.50×");
		expect(scaleText(1.234)).toBe("1.23×");
	});
});

describe("K16 angle, opacity, link and shadow values", () => {
	it("K16 an angle is turned into 0 up to 360, and not a number is 0", () => {
		expect(angleValue("45")).toBe(45);
		expect(angleValue("-30")).toBe(330);
		expect(angleValue("400")).toBe(40);
		expect(angleValue("360")).toBe(0);
		expect(angleValue("")).toBe(0);
		expect(angleValue("x")).toBe(0);
	});

	it("K16 the 90 degree button adds a quarter turn and wraps at 360", () => {
		expect(quarterTurn(undefined)).toBe(90);
		expect(quarterTurn(90)).toBe(180);
		expect(quarterTurn(30)).toBe(120);
		expect(quarterTurn(270)).toBe(0);
	});

	it("K16 100 percent opacity is no setting; anything lower is kept", () => {
		expect(opacityValue(100)).toBeUndefined();
		expect(opacityValue(120)).toBeUndefined();
		expect(opacityValue(40)).toBe(40);
		expect(opacityValue(0)).toBe(0);
		expect(opacityOf({})).toBe(100);
		expect(opacityOf({ opacity: 0 })).toBe(0);
		expect(opacityOf({ opacity: 40 })).toBe(40);
	});

	it("K16 a link text is an address, or # and a page number, or nothing", () => {
		expect(parseLink("https://example.com/a")).toEqual({ url: "https://example.com/a" });
		expect(parseLink("  https://example.com ")).toEqual({ url: "https://example.com" });
		expect(parseLink("#3")).toEqual({ slide: 3 });
		expect(parseLink("#0")).toEqual({ slide: 1 });
		expect(parseLink("#abc")).toEqual({ slide: 1 });
		expect(parseLink("#2.6")).toEqual({ slide: 3 });
		expect(parseLink("")).toBeUndefined();
		expect(parseLink("   ")).toBeUndefined();
	});

	it("K16 a tooltip is kept when the link changes", () => {
		expect(parseLink("#2", "Tip")).toEqual({ slide: 2, tooltip: "Tip" });
		expect(parseLink("https://example.com", "Tip")).toEqual({ url: "https://example.com", tooltip: "Tip" });
		expect(parseLink("", "Tip")).toBeUndefined();
	});

	it("K16 the link field shows the address or # and the page", () => {
		expect(linkText(undefined)).toBe("");
		expect(linkText({ url: "https://example.com" })).toBe("https://example.com");
		expect(linkText({ slide: 4 })).toBe("#4");
		expect(linkText({ slide: 4, tooltip: "t" })).toBe("#4");
	});

	it("K16 the shadow switch writes the native default as a copy", () => {
		expect(newShadow()).toEqual(SHADOW_DEF);
		expect(newShadow()).not.toBe(SHADOW_DEF);
	});

	it("K16 shadow values are held to their ranges: blur and offset 0 to 100, direction 0 to 359, opacity 0 to 100 percent", () => {
		expect(shadowValue("blur", "500")).toBe(100);
		expect(shadowValue("blur", "-3")).toBe(0);
		expect(shadowValue("blur", "20")).toBe(20);
		expect(shadowValue("offset", "250")).toBe(100);
		expect(shadowValue("angle", "400")).toBe(359);
		expect(shadowValue("angle", "-5")).toBe(0);
		expect(shadowValue("angle", "45.4")).toBe(45);
		expect(shadowValue("opacity", "250")).toBe(1);
		expect(shadowValue("opacity", "30")).toBeCloseTo(0.3, 10);
		expect(shadowValue("opacity", "-1")).toBe(0);
		expect(shadowValue("blur", "")).toBe(0);
	});

	it("K16 the number fields of the shadow carry the same limits as the reference", () => {
		expect(NUM_FIELDS.shadowBlur).toEqual({ min: 0, max: 100, step: 1 });
		expect(NUM_FIELDS.shadowOffset).toEqual({ min: 0, max: 100, step: 1 });
		expect(NUM_FIELDS.shadowAngle).toEqual({ min: 0, max: 359, step: 15 });
		expect(NUM_FIELDS.shadowOpacity).toEqual({ min: 0, max: 100, step: 5 });
		expect(fieldValue("500", NUM_FIELDS.shadowBlur)).toBe(100);
	});
});

describe("K16 what each kind of element shows", () => {
	const kind = (el: unknown) => layoutKind(el as PageElement);

	it("K16 a text box has lock and shadow but no angle and no object link", () => {
		expect(kind({ id: "t", type: "text" })).toEqual({ rotate: false, lock: true, link: false, shadow: true });
	});

	it("K16 a shape has all of them, a line has only a link", () => {
		expect(kind(shape)).toEqual({ rotate: true, lock: true, link: true, shadow: true });
		expect(kind(line)).toEqual({ rotate: false, lock: false, link: true, shadow: false });
	});

	it("K16 a picture has angle, link and shadow but no lock; a table has lock only", () => {
		expect(kind({ id: "i", type: "image" })).toEqual({ rotate: true, lock: false, link: true, shadow: true });
		expect(kind({ id: "b", type: "table" })).toEqual({ rotate: false, lock: true, link: false, shadow: false });
	});
});

describe("K16 typing a width or height", () => {
	const off = { ratioLock: false, fontSync: false };
	const size = { w: 200, h: 100 };
	const el = (o: object) => ({ ...shape, ...o }) as never;

	it("K16 without the lock only that side changes, at least 8 wide and 4 high", () => {
		expect(dimPatch(el({}), true, 333, size, off)).toEqual({ w: 333 });
		expect(dimPatch(el({}), false, 77.4, size, off)).toEqual({ h: 77 });
		expect(dimPatch(el({}), true, 2, size, off)).toEqual({ w: 8 });
		expect(dimPatch(el({}), false, 1, size, off)).toEqual({ h: 4 });
	});

	it("K16 with the lock both sides follow by the same factor about the top-left corner", () => {
		expect(dimPatch(el({}), true, 400, size, { ratioLock: true, fontSync: false })).toMatchObject({ x: 100, y: 50, w: 400, h: 200 });
		expect(dimPatch(el({}), false, 50, size, { ratioLock: true, fontSync: false })).toMatchObject({ w: 100, h: 50 });
	});

	it("K16 the font size follows only with font sync, by the square root of the area ratio, which is the factor here", () => {
		const paras = [{ runs: [{ text: "a", sizePt: 20 }] }];
		const withText = el({ paras });
		expect((dimPatch(withText, true, 400, size, { ratioLock: true, fontSync: true }) as { paras: typeof paras }).paras[0]?.runs[0]?.sizePt).toBe(40);
		expect(dimPatch(withText, true, 400, size, { ratioLock: true, fontSync: false })).not.toHaveProperty("paras");
	});

	it("K16 a picture always keeps its ratio, lock or not", () => {
		const img = { id: "i", type: "image", x: 10, y: 20, w: 160, h: 80 } as never;
		expect(dimPatch(img, false, 120, { w: 160, h: 80 }, off)).toMatchObject({ w: 240, h: 120, x: 10, y: 20 });
	});

	it("K16 a table's width scales its columns and its height its rows, never below 16 and 12", () => {
		const tb = { id: "b", type: "table", x: 0, y: 0, colW: [100, 100, 20], rowH: [40, 40, 20] } as never;
		expect(dimPatch(tb, true, 110, { w: 220, h: 100 }, off)).toEqual({ colW: [50, 50, 16] });
		expect(dimPatch(tb, false, 50, { w: 220, h: 100 }, off)).toEqual({ rowH: [20, 20, 12] });
	});

	it("K16 a size that is not above 0, or a current size of 0 (a flat line's height), changes nothing", () => {
		expect(dimPatch(el({}), true, 0, size, off)).toBeNull();
		expect(dimPatch(el({}), true, -4, size, off)).toBeNull();
		expect(dimPatch(el({}), true, Number.NaN, size, off)).toBeNull();
		expect(dimPatch(line as never, false, 30, { w: 240, h: 0 }, off)).toBeNull();
		expect(dimPatch(line as never, true, 300, { w: 240, h: 0 }, off)).toEqual({ w: 300 });
	});

	it("K16 a chart's drawing layer follows a one-axis change of the box", () => {
		const chart = { id: "c", type: "chart", x: 0, y: 0, w: 200, h: 100, option: { graphic: [{ x: 10, y: 10 }] } } as never;
		const patch = dimPatch(chart, true, 400, size, off) as { w: number; option: { graphic: { x: number; y: number }[] } };
		expect(patch.w).toBe(400);
		expect(patch.option.graphic[0]).toEqual({ x: 20, y: 10 });
	});
});
