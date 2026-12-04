import { describe, expect, it } from "vitest";
import { SNAP_SCALES, snapEntryName, snapExt, snapFileName, snapFormat, snapPixels, snapScale, snapZipName } from "../../src/core/model/snapshot";

describe("K40 the names of the pictures", () => {
	it("K40 a page's picture is named after the deck title and the page number, not padded", () => {
		expect(snapFileName("快照素材", 0, "png")).toBe("快照素材-1.png");
		expect(snapFileName("快照素材", 9, "png")).toBe("快照素材-10.png");
	});

	it("K40 a JPEG picture ends in .jpg, not .jpeg", () => {
		expect(snapExt("jpeg")).toBe("jpg");
		expect(snapExt("png")).toBe("png");
		expect(snapFileName("a", 1, "jpeg")).toBe("a-2.jpg");
	});

	it("K40 a deck without a title is called slide, for a page as well as for the entries of the zip", () => {
		expect(snapFileName("", 0, "png")).toBe("slide-1.png");
		expect(snapFileName(undefined, 2, "png")).toBe("slide-3.png");
		expect(snapFileName(42, 2, "png")).toBe("slide-3.png");
		expect(snapEntryName("", 0, "png")).toBe("slide-01.png");
	});

	it("K40 the entries of the zip number the pages with two digits, and a third digit is not cut", () => {
		expect(snapEntryName("many", 0, "png")).toBe("many-01.png");
		expect(snapEntryName("many", 10, "jpeg")).toBe("many-11.jpg");
		expect(snapEntryName("many", 99, "png")).toBe("many-100.png");
	});

	it("K40 the zip is named after the title, or slides when there is none", () => {
		expect(snapZipName("快照素材")).toBe("快照素材-snapshots.zip");
		expect(snapZipName("")).toBe("slides-snapshots.zip");
		expect(snapZipName(null)).toBe("slides-snapshots.zip");
	});

	it("K40 characters a file name cannot hold are replaced, so a title with a slash does not make a folder", () => {
		expect(snapFileName("a/b\\c:d*e?f\"g<h>i|j", 0, "png")).toBe("a_b_c_d_e_f_g_h_i_j-1.png");
		expect(snapZipName("x/y")).toBe("x_y-snapshots.zip");
		expect(snapFileName("   ", 0, "png")).toBe("slide-1.png");
		expect(snapFileName("  題目  ", 0, "png")).toBe("題目-1.png");
	});
});

describe("K40 the resolution and the format", () => {
	it("K40 the resolutions are 1, 2 and 3, and anything else is the default 2", () => {
		expect(SNAP_SCALES).toEqual([1, 2, 3]);
		expect(snapScale("1")).toBe(1);
		expect(snapScale(3)).toBe(3);
		expect(snapScale("7")).toBe(2);
		expect(snapScale("abc")).toBe(2);
		expect(snapScale(undefined)).toBe(2);
	});

	it("K40 the format is png or jpeg, and anything else is png", () => {
		expect(snapFormat("jpeg")).toBe("jpeg");
		expect(snapFormat("png")).toBe("png");
		expect(snapFormat("jpg")).toBe("png");
		expect(snapFormat(null)).toBe("png");
	});

	it("K40 the picture is as big as the stage times the resolution, in whole pixels", () => {
		expect(snapPixels({ w: 1280, h: 720 }, 2)).toEqual({ w: 2560, h: 1440 });
		expect(snapPixels({ w: 960, h: 540 }, 3)).toEqual({ w: 2880, h: 1620 });
		expect(snapPixels({ w: 640.4, h: 360.6 }, 1)).toEqual({ w: 640, h: 361 });
	});
});
