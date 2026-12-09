import { describe, expect, it } from "vitest";
import { BATCH_SCOPES, collectTargets, dataUrlBytes, fmtBytes, hasAlpha, isSmaller, presetDisabled, RECODE_PRESETS, recodedType, recodeSize, recodeTarget, savedPercent, setAlt } from "../../src/core/model/recode";
import type { Deck, ImageElement, Page } from "../../src/core/model/types";

const img = (over: Partial<ImageElement> = {}): ImageElement => ({ id: "i", type: "image", x: 0, y: 0, w: 360, h: 240, rot: 0, dataUrl: "data:image/png;base64,AAAA", natW: 1200, natH: 800, ...over });

describe("K35 the three sizes", () => {
	it("K35 web, standard and print are 1.5, 2 and 3 times the shown size", () => {
		expect(RECODE_PRESETS.map((p) => [p.key, p.mul, p.ppi])).toEqual([["web", 1.5, 144], ["std", 2, 192], ["print", 3, 288]]);
	});

	it("K35 the target is the frame times the multiple, rounded", () => {
		expect(recodeTarget(img(), 1.5)).toEqual([540, 360]);
		expect(recodeTarget(img(), 2)).toEqual([720, 480]);
		expect(recodeTarget(img({ w: 333, h: 111 }), 1.5)).toEqual([500, 167]);
	});

	it("K35 a cropped picture is sized by its crop window, not by the whole picture", () => {
		const c = img({ w: 300, h: 280, crop: { l: 0.25, t: 0.1, r: 0.25, b: 0.2 } });
		expect(recodeTarget(c, 1)).toEqual([600, 400]);
	});

	it("K35 a size is off when the original is not larger in both directions, or has no known size", () => {
		expect(presetDisabled(1200, 800, 540, 360)).toBe(false);
		expect(presetDisabled(400, 200, 400, 200)).toBe(true);
		expect(presetDisabled(400, 200, 300, 200)).toBe(true);
		expect(presetDisabled(400, 200, 800, 100)).toBe(true);
		expect(presetDisabled(undefined, 200, 10, 10)).toBe(true);
		expect(presetDisabled(400, undefined, 10, 10)).toBe(true);
		expect(presetDisabled(0, 0, 10, 10)).toBe(true);
	});
});

describe("K35 how far a picture is scaled down", () => {
	it("K35 the larger need of the two axes decides, and never above the original", () => {
		expect(recodeSize(1200, 800, 540, 360)).toEqual({ w: 540, h: 360 });
		expect(recodeSize(1000, 625, 500, 100)).toEqual({ w: 500, h: 313 });
		expect(recodeSize(1000, 625, 100, 500)).toEqual({ w: 800, h: 500 });
		expect(recodeSize(400, 200, 400, 200)).toBeNull();
		expect(recodeSize(400, 200, 800, 100)).toBeNull();
	});

	it("K35 a result is at least one pixel each way", () => {
		expect(recodeSize(1000, 1, 10, 0.2)).toEqual({ w: 200, h: 1 });
	});
});

describe("K35 which format a recoded picture gets", () => {
	it("K35 a picture with transparent pixels stays PNG and any other becomes JPEG", () => {
		expect(recodedType(true)).toBe("image/png");
		expect(recodedType(false)).toBe("image/jpeg");
	});

	it("K35 a pixel that is not nearly opaque counts as transparency", () => {
		expect(hasAlpha(new Uint8ClampedArray([1, 2, 3, 255, 4, 5, 6, 250]))).toBe(false);
		expect(hasAlpha(new Uint8ClampedArray([1, 2, 3, 255, 4, 5, 6, 249]))).toBe(true);
		expect(hasAlpha(new Uint8ClampedArray([]))).toBe(false);
	});

	it("K35 a result that is not smaller than the original is dropped", () => {
		expect(isSmaller(99, 100)).toBe(true);
		expect(isSmaller(100, 100)).toBe(false);
		expect(isSmaller(101, 100)).toBe(false);
	});
});

describe("K35 sizes shown to a person", () => {
	it("K35 bytes of a data URL are counted from its base64 part", () => {
		expect(dataUrlBytes("data:image/png;base64,AAAA")).toBe(3);
		expect(dataUrlBytes("data:image/png;base64," + "A".repeat(400))).toBe(300);
		expect(dataUrlBytes("")).toBe(0);
	});

	it("K35 B, KB and MB with the same rounding as the reference", () => {
		expect(fmtBytes(500)).toBe("500 B");
		expect(fmtBytes(1024)).toBe("1 KB");
		expect(fmtBytes(72704)).toBe("71 KB");
		expect(fmtBytes(1048576)).toBe("1.0 MB");
		expect(fmtBytes(1258291)).toBe("1.2 MB");
	});

	it("K35 the saving is a rounded percentage of the old total", () => {
		expect(savedPercent(1000, 250)).toBe(75);
		expect(savedPercent(1000, 996)).toBe(0);
	});
});

describe("K35 alt text", () => {
	it("K35 the text is trimmed and an empty one removes the key", () => {
		const e: { alt?: string } = {};
		setAlt(e, "  a lake  ");
		expect(e.alt).toBe("a lake");
		setAlt(e, "   ");
		expect("alt" in e).toBe(false);
	});
});

const pg = (d: Deck, i: number): Page => d.pages[i] as Page;
const deck = (): Deck => {
	const mk = (id: string, url: string, w = 360, h = 240): ImageElement => img({ id, dataUrl: url, w, h });
	return {
		format: "deckjson", version: 1, title: "", fontMode: "inherit", profileName: "", stage: { w: 1280, h: 720 }, zones: [], fonts: { ea: "", latin: "", tableLatin: "" }, lang: "zh-TW",
		master: { on: true, flatten: false, elements: [mk("m1", "data:image/png;base64,MMMM", 240, 150)] },
		pages: [
			{ id: "p1", bg: "FFFFFF", bgImage: "data:image/jpeg;base64,BBBB", notes: "", transition: null, elements: [mk("a1", "data:image/jpeg;base64,AAA1"), mk("a2", "data:image/png;base64,AAA2"), { id: "t", type: "text", x: 0, y: 0, w: 5, h: 5, paras: [] } as never] },
			{ id: "p2", bg: "FFFFFF", notes: "", transition: null, elements: [mk("b1", "data:image/png;base64,BBB1")] },
			{ id: "p3", bg: "FFFFFF", bgImage: "data:image/jpeg;base64,CCCC", notes: "", transition: null, elements: [] },
		],
	} as unknown as Deck;
};

describe("K35 what a batch compresses", () => {
	it("K35 the four scopes in the order of the panel", () => {
		expect(BATCH_SCOPES).toEqual(["page", "deck", "pagebg", "deckbg"]);
	});

	it("K35 this page's pictures are its picture elements and not its background", () => {
		const d = deck();
		expect(collectTargets(d, pg(d, 0), "page").map((t) => t.get())).toEqual(["data:image/jpeg;base64,AAA1", "data:image/png;base64,AAA2"]);
		expect(collectTargets(d, pg(d, 2), "page")).toEqual([]);
	});

	it("K35 the whole deck's pictures are every page's elements and the master's, never a background", () => {
		const d = deck();
		expect(collectTargets(d, pg(d, 0), "deck").map((t) => t.get())).toEqual(["data:image/jpeg;base64,AAA1", "data:image/png;base64,AAA2", "data:image/png;base64,BBB1", "data:image/png;base64,MMMM"]);
	});

	it("K35 the master's pictures count whether or not the master is on, as in the reference", () => {
		const d = deck();
		(d.master as { on: boolean }).on = false;
		expect(collectTargets(d, pg(d, 0), "deck")).toHaveLength(4);
	});

	it("K35 background scopes: this page's, and every page's that has one", () => {
		const d = deck();
		expect(collectTargets(d, pg(d, 0), "pagebg").map((t) => t.get())).toEqual(["data:image/jpeg;base64,BBBB"]);
		expect(collectTargets(d, pg(d, 1), "pagebg")).toEqual([]);
		expect(collectTargets(d, pg(d, 1), "deckbg").map((t) => t.get())).toEqual(["data:image/jpeg;base64,BBBB", "data:image/jpeg;base64,CCCC"]);
	});

	it("K35 a picture's target follows its own frame, a background's the whole slide", () => {
		const d = deck();
		const [first] = collectTargets(d, pg(d, 0), "page");
		expect(first?.target(1.5)).toEqual([540, 360]);
		const [bg] = collectTargets(d, pg(d, 0), "pagebg");
		expect(bg?.target(1.5)).toEqual([1920, 1080]);
		expect(bg?.target(2)).toEqual([2560, 1440]);
	});

	it("K35 writing back a picture sets its data and its new size; a background only its data", () => {
		const d = deck();
		const [first] = collectTargets(d, pg(d, 0), "page");
		first?.set("data:image/jpeg;base64,NEW", 540, 360);
		const el = d.pages[0]?.elements[0] as ImageElement;
		expect([el.dataUrl, el.natW, el.natH]).toEqual(["data:image/jpeg;base64,NEW", 540, 360]);
		const [bg] = collectTargets(d, pg(d, 0), "pagebg");
		bg?.set("data:image/jpeg;base64,NEWBG", 1, 1);
		expect(d.pages[0]?.bgImage).toBe("data:image/jpeg;base64,NEWBG");
	});

	it("K35 an image without data is not a target", () => {
		const d = deck();
		(d.pages[1]?.elements[0] as ImageElement).dataUrl = "";
		expect(collectTargets(d, pg(d, 1), "page")).toEqual([]);
	});
});
