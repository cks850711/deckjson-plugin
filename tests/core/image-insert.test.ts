import { describe, expect, it } from "vitest";
import { clipboardHasTable, dimFactor, imageBox, isInsertableImageType, newImage, pickInsertableImage } from "../../src/core/model/image";

const stage = { w: 1280, h: 720 };

describe("K12 picture size and place", () => {
	it("K12 a picture goes in at half its pixel size, in the middle of the slide", () => {
		expect(imageBox(400, 200, stage)).toEqual({ x: 540, y: 310, w: 200, h: 100 });
		expect(imageBox(120, 300, stage)).toEqual({ x: 610, y: 285, w: 60, h: 150 });
	});

	it("K12 a picture over 60% of the slide is scaled down with its ratio kept", () => {
		/* Half of 2400x1600 is 1200x800; the limit is 768x432, and the height is what reaches it first. */
		expect(imageBox(2400, 1600, stage)).toEqual({ x: 316, y: 144, w: 648, h: 432 });
		/* Wide: the width limit is the one that bites. */
		const wide = imageBox(4000, 400, stage);
		expect(wide?.w).toBe(768);
		expect(wide?.h).toBe(77);
	});

	it("K12 a small picture is never enlarged", () => {
		expect(imageBox(40, 20, stage)).toEqual({ x: 630, y: 355, w: 20, h: 10 });
	});

	it("K12 a picture exactly at the limit is left alone", () => {
		expect(imageBox(1536, 864, stage)).toEqual({ x: 256, y: 144, w: 768, h: 432 });
	});

	it("K12 the middle is worked out before rounding, as the reference does", () => {
		/* 3x3 is 1.5x1.5: x = (1280 - 1.5) / 2 = 639.25 -> 639, y = (720 - 1.5) / 2 = 359.25 -> 359; size 1.5 -> 2. */
		expect(imageBox(3, 3, stage)).toEqual({ x: 639, y: 359, w: 2, h: 2 });
	});

	it("K12 a dropped picture has its top-left corner at the drop point, rounded", () => {
		expect(imageBox(400, 200, stage, { x: 300.4, y: 199.6 })).toEqual({ x: 300, y: 200, w: 200, h: 100 });
		expect(imageBox(2400, 1600, stage, { x: 100, y: 60 })).toMatchObject({ x: 100, y: 60, w: 648, h: 432 });
	});

	it("K12 a drop outside the slide is kept where it was released", () => {
		expect(imageBox(400, 200, stage, { x: -30, y: 900 })).toMatchObject({ x: -30, y: 900 });
	});

	it("K12 a picture so thin it would round to nothing keeps one pixel", () => {
		const box = imageBox(1, 10000, stage);
		expect(box?.w).toBe(1);
		expect(box?.h).toBe(432);
	});

	it("K12 a picture without a size cannot be placed", () => {
		expect(imageBox(0, 200, stage)).toBeNull();
		expect(imageBox(200, 0, stage)).toBeNull();
		expect(imageBox(Number.NaN, 200, stage)).toBeNull();
		expect(imageBox(200, Number.POSITIVE_INFINITY, stage)).toBeNull();
		expect(imageBox(-5, 200, stage)).toBeNull();
	});

	it("K12 the box follows the slide size of the deck", () => {
		expect(imageBox(400, 200, { w: 960, h: 540 })).toEqual({ x: 380, y: 220, w: 200, h: 100 });
		/* A smaller slide has a smaller limit: 60% of 400x300 is 240x180. */
		expect(imageBox(1000, 1000, { w: 400, h: 300 })).toEqual({ x: 110, y: 60, w: 180, h: 180 });
	});
});

describe("K12 the picture element", () => {
	it("K12 newImage writes the fields the reference writes, and nothing else", () => {
		const el = newImage("e1", "data:image/png;base64,AAAA", 400, 200, stage);
		expect(el).toEqual({ id: "e1", type: "image", x: 540, y: 310, w: 200, h: 100, natW: 400, natH: 200, dataUrl: "data:image/png;base64,AAAA" });
	});

	it("K12 newImage at a point puts the corner there", () => {
		expect(newImage("e1", "data:image/png;base64,AAAA", 400, 200, stage, { x: 300, y: 200 })).toMatchObject({ x: 300, y: 200 });
	});

	it("K12 newImage is null for a picture without a size", () => {
		expect(newImage("e1", "data:image/png;base64,AAAA", 0, 0, stage)).toBeNull();
	});
});

describe("K12 which files are pictures", () => {
	it("K12 only PNG and JPEG are accepted", () => {
		expect(isInsertableImageType("image/png")).toBe(true);
		expect(isInsertableImageType("image/jpeg")).toBe(true);
		for (const t of ["image/gif", "image/webp", "image/svg+xml", "image/bmp", "", "text/plain", "application/png", "image/pngx", "xximage/png"]) {
			expect(isInsertableImageType(t), t).toBe(false);
		}
	});

	it("K12 the first PNG or JPEG of several files is the one used", () => {
		const gif = { type: "image/gif", name: "a.gif" };
		const png = { type: "image/png", name: "b.png" };
		const jpg = { type: "image/jpeg", name: "c.jpg" };
		expect(pickInsertableImage([gif, png, jpg])).toBe(png);
		expect(pickInsertableImage([jpg, png])).toBe(jpg);
		expect(pickInsertableImage([gif])).toBeNull();
		expect(pickInsertableImage([])).toBeNull();
	});
});

describe("K12 the clipboard and tables", () => {
	it("K12 html with a table is told apart from other html", () => {
		expect(clipboardHasTable("<meta><table><tr><td>1</td></tr></table>")).toBe(true);
		expect(clipboardHasTable("<TABLE border=1>")).toBe(true);
		expect(clipboardHasTable("<p>no table here, only the word table</p>")).toBe(false);
		expect(clipboardHasTable("<tablet>")).toBe(false);
		expect(clipboardHasTable("")).toBe(false);
		expect(clipboardHasTable(null)).toBe(false);
	});
});

describe("K12 the factor for a typed width or height", () => {
	it("K12 a typed size gives the factor against the size now", () => {
		expect(dimFactor(200, 300)).toBe(1.5);
		expect(dimFactor(100, 50)).toBe(0.5);
	});

	it("K12 a size that is not a positive number changes nothing", () => {
		expect(dimFactor(200, 0)).toBeNull();
		expect(dimFactor(200, -4)).toBeNull();
		expect(dimFactor(200, Number.NaN)).toBeNull();
		expect(dimFactor(0, 100)).toBeNull();
		expect(dimFactor(-1, 100)).toBeNull();
	});
});
