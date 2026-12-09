/* Tests added after the stage 3b mutation run: the pictures and maps in the JSON panels' text (K38). */
import { describe, expect, it } from "vitest";
import { maskedJson, PageJsonError, resolveAssets } from "../../src/core/model/json-assets";

const B64 = (n: number): string => `data:image/png;base64,${"A".repeat(n)}`;
const IMG = B64(2048);
const BG = B64(4096);
const COVER = B64(3000);
const MASTER = B64(1500);

const keyOf = (url: string): string => {
	const t = JSON.parse(maskedJson({ elements: [{ id: "k", type: "image", dataUrl: url }] })) as { elements: { dataUrl: string }[] };
	return /^@asset:(\S+) /.exec(t.elements[0]?.dataUrl ?? "")?.[1] ?? "";
};
const ref = (url: string): string => `@asset:${keyOf(url)} (1KB)`;
const thrown = (fn: () => void): PageJsonError => {
	try {
		fn();
	} catch (e) {
		return e as PageJsonError;
	}
	throw new Error("not refused");
};
type El = Record<string, unknown>;
const img = (id: string, extra: El = {}): El => ({ id, type: "image", dataUrl: IMG, x: 0, y: 0, w: 10, h: 10, ...extra });

describe("the error that says why a text cannot be applied", () => {
	it("S3b-mut K38 the message names the code and the parameters, and the error has its own name", () => {
		const bare = new PageJsonError("notPage");
		expect(bare.message).toBe("notPage");
		expect(bare.params).toEqual([]);
		expect(bare.name).toBe("PageJsonError");
		const withParams = new PageJsonError("assetMissing", "image", "k1");
		expect(withParams.message).toBe("assetMissing: image, k1");
		expect(withParams.params).toEqual(["image", "k1"]);
		expect(withParams.code).toBe("assetMissing");
	});

	it("S3b-mut K38 an element id with two pictures is refused with the id and the count", () => {
		const deck = { pages: [{ id: "p", elements: [img("i1"), img("i1", { dataUrl: BG })] }] };
		const err = thrown(() => {
			resolveAssets({ elements: [{ type: "image", dataUrl: "@asset:i1 (1KB)" }] }, deck);
		});
		expect([err.code, ...err.params]).toEqual(["assetAmbiguous", "i1", "2"]);
	});
});

describe("what is hidden in the text", () => {
	it("S3b-mut K38 only a data: URL is hidden, a long string of any other kind stays", () => {
		const longText = `https://example.test/${"a".repeat(200)}`;
		const t = JSON.parse(maskedJson({ elements: [{ id: "a", type: "image", dataUrl: longText }], bgImage: longText, id: "p" })) as { elements: { dataUrl: string }[]; bgImage: string };
		expect(t.elements[0]?.dataUrl).toBe(longText);
		expect(t.bgImage).toBe(longText);
	});

	it("S3b-mut K38 the size of a map is shown in KB of its text", () => {
		const t = JSON.parse(maskedJson({ pages: [], maps: { big: { v: "a".repeat(3000) }, small: { v: 1 } } })) as { maps: Record<string, string> };
		expect(t.maps.big).toBe("@map:big (3KB)");
		expect(t.maps.small).toBe("@map:small (0KB)");
	});

	it("S3b-mut K38 a map entry that is not an object stays as it is", () => {
		const t = JSON.parse(maskedJson({ pages: [], maps: { a: "text", b: 5, c: null, d: { v: 1 } } })) as { maps: Record<string, unknown> };
		expect(t.maps.a).toBe("text");
		expect(t.maps.b).toBe(5);
		expect(t.maps.c).toBeNull();
		expect(t.maps.d).toMatch(/^@map:d /);
	});

	it("S3b-mut K38 only an image's picture and a video's cover are hidden, whatever else holds a data URL", () => {
		const t = JSON.parse(
			maskedJson({
				elements: [
					{ id: "s", type: "shape", dataUrl: IMG, cover: IMG },
					{ id: "i", type: "image", dataUrl: IMG, cover: IMG },
					{ id: "v", type: "video", dataUrl: IMG, cover: IMG },
				],
			}),
		) as { elements: { dataUrl: string; cover: string }[] };
		const [s, i, v] = t.elements;
		expect([s?.dataUrl, s?.cover]).toEqual([IMG, IMG]);
		expect(i?.dataUrl).toMatch(/^@asset:/);
		expect(i?.cover).toBe(IMG);
		expect(v?.dataUrl).toBe(IMG);
		expect(v?.cover).toMatch(/^@asset:/);
	});

	it("S3b-mut K38 things in a list that are not elements, and pages that are not pages, are passed over", () => {
		const t = JSON.parse(maskedJson({ pages: [null, 5, "x", { id: "p", elements: [null, "s", img("i")] }] })) as { pages: unknown[] };
		expect(t.pages.slice(0, 3)).toEqual([null, 5, "x"]);
		expect(JSON.stringify(t.pages[3])).toContain("@asset:");
		expect(JSON.parse(maskedJson([null, 3, img("i")]) ) as unknown[]).toHaveLength(3);
	});

	it("S3b-mut K38 text that is not an object at all is returned as written", () => {
		expect(maskedJson(null)).toBe("null");
		expect(maskedJson(7)).toBe("7");
		expect(maskedJson("plain")).toBe('"plain"');
	});

	it("S3b-mut K38 a page background is hidden whether the page has an id, elements or only the background", () => {
		const bgOnly = JSON.parse(maskedJson({ bgImage: BG })) as { bgImage: string };
		expect(bgOnly.bgImage).toBe(BG);
		const withId = JSON.parse(maskedJson({ id: "p", bgImage: BG })) as { bgImage: string };
		expect(withId.bgImage).toMatch(/^@asset:/);
		const withElements = JSON.parse(maskedJson({ elements: [], bgImage: BG })) as { bgImage: string };
		expect(withElements.bgImage).toMatch(/^@asset:/);
		const withNeither = JSON.parse(maskedJson({ name: "x", bgImage: BG })) as { bgImage: string };
		expect(withNeither.bgImage).toBe(BG);
	});
});

describe("turning a short string back", () => {
	it("S3b-mut K38 a key written with trailing white space still finds its picture", () => {
		const deck = { pages: [{ id: "p", elements: [img("i1")] }] };
		const o = { elements: [{ type: "image", dataUrl: `@asset:${keyOf(IMG)}\n` }] };
		resolveAssets(o, deck);
		expect(o.elements[0]?.dataUrl).toBe(IMG);
	});

	it("S3b-mut K38 a picture in the master and a page background can be found by their key", () => {
		const deck = { pages: [{ id: "p", bgImage: BG, elements: [] }], master: { elements: [img("m", { dataUrl: MASTER })] } };
		const o = { elements: [{ type: "image", dataUrl: ref(MASTER) }, { type: "image", dataUrl: ref(BG) }] };
		resolveAssets(o, deck);
		expect(o.elements.map((e) => e.dataUrl)).toEqual([MASTER, BG]);
	});

	it("S3b-mut K38 a deck with no master, null pages or null elements is still searched", () => {
		const deck = { pages: [null, "x", { id: "p", elements: [null, 4, img("i1")] }] };
		const o = { elements: [{ type: "image", dataUrl: ref(IMG) }] };
		resolveAssets(o, deck);
		expect(o.elements[0]?.dataUrl).toBe(IMG);
		const noPages = {};
		const err = thrown(() => {
			resolveAssets({ elements: [{ type: "image", dataUrl: "@asset:nope (1KB)" }] }, noPages);
		});
		expect(err.code).toBe("assetMissing");
	});

	it("S3b-mut K38 only an image's picture, a video's cover and a page background count as the deck's pictures", () => {
		const deck = { pages: [{ id: "p", elements: [{ id: "s", type: "shape", dataUrl: IMG, cover: BG }, { id: "i", type: "image", cover: COVER }, { id: "v", type: "video", dataUrl: COVER }] }] };
		for (const id of ["s", "i", "v"]) {
			const err = thrown(() => {
				resolveAssets({ elements: [{ type: "image", dataUrl: `@asset:${id} (1KB)` }] }, deck);
			});
			expect([err.code, ...err.params]).toEqual(["assetMissing", "image", id]);
		}
	});

	it("S3b-mut K38 a non-data address is not one of the deck's pictures and an element with no picture does no harm", () => {
		const deck = { pages: [{ id: "p", elements: [{ id: "web", type: "image", dataUrl: "https://example.test/a.png" }, { id: "none", type: "image" }, img("i1")] }] };
		const err = thrown(() => {
			resolveAssets({ elements: [{ type: "image", dataUrl: "@asset:web (1KB)" }] }, deck);
		});
		expect(err.code).toBe("assetMissing");
		const o = { elements: [{ type: "image", dataUrl: ref(IMG) }] };
		resolveAssets(o, deck);
		expect(o.elements[0]?.dataUrl).toBe(IMG);
	});

	it("S3b-mut K38 a bare list of elements is resolved, and entries that are not elements are skipped", () => {
		const deck = { pages: [{ id: "p", elements: [img("i1")] }] };
		const list: unknown[] = [null, 3, { type: "image", dataUrl: ref(IMG) }];
		resolveAssets(list, deck);
		expect((list[2] as El).dataUrl).toBe(IMG);
		const page = { pages: [null, { elements: [null, { type: "image", dataUrl: ref(IMG) }] }] };
		resolveAssets(page, deck);
		expect(((page.pages[1] as { elements: El[] }).elements[1] as El).dataUrl).toBe(IMG);
	});

	it("S3b-mut K38 only an image takes a picture back through dataUrl and only a video through cover", () => {
		const deck = { pages: [{ id: "p", elements: [img("i1")] }] };
		const text = ref(IMG);
		const o = { elements: [{ type: "shape", dataUrl: text, cover: text }, { type: "image", dataUrl: text, cover: text }, { type: "video", dataUrl: text, cover: text }, { type: "image" }, { type: "video", cover: 5 }, { type: "image", dataUrl: 5 }] };
		resolveAssets(o, deck);
		expect(o.elements[0]).toEqual({ type: "shape", dataUrl: text, cover: text });
		expect(o.elements[1]).toMatchObject({ dataUrl: IMG, cover: text });
		expect(o.elements[2]).toMatchObject({ dataUrl: text, cover: IMG });
	});

	it("S3b-mut K38 the size of the picture is copied only when the element has no usable size of its own", () => {
		const deck = { pages: [{ id: "p", elements: [img("i1", { natW: 50, natH: 80 })] }] };
		const text = ref(IMG);
		const els: El[] = [
			{ type: "image", dataUrl: text, natW: 70, natH: 90 },
			{ type: "image", dataUrl: text, natW: 70 },
			{ type: "image", dataUrl: text, natH: 90 },
			{ type: "image", dataUrl: text, natW: 0, natH: 90 },
			{ type: "image", dataUrl: text, natW: 70, natH: 0 },
			{ type: "image", dataUrl: text },
		];
		resolveAssets({ elements: els }, deck);
		expect(els.map((e) => [e.natW, e.natH])).toEqual([[70, 90], [50, 80], [50, 80], [50, 80], [50, 80], [50, 80]]);
	});

	it("S3b-mut K38 a picture the deck has no size for does not give the element one", () => {
		const deck = { pages: [{ id: "p", bgImage: IMG, elements: [] }] };
		const own: El = { type: "image", dataUrl: ref(IMG), natW: 70, natH: 90 };
		const bare: El = { type: "image", dataUrl: ref(IMG) };
		const partial: El = { type: "image", dataUrl: ref(IMG), natW: 70 };
		resolveAssets({ elements: [own, bare, partial] }, deck);
		expect([own.natW, own.natH]).toEqual([70, 90]);
		expect(bare).not.toHaveProperty("natW");
		expect(partial.natW).toBe(70);
		expect(partial).not.toHaveProperty("natH");
	});

	it("S3b-mut K38 a size that is not a positive number in the deck is not handed on", () => {
		const bad = (extra: El): El => ({ id: "x", type: "image", dataUrl: IMG, ...extra });
		for (const extra of [{ natW: -5, natH: 8 }, { natW: 50, natH: 0 }, { natW: 0, natH: 80 }, { natW: 50 }]) {
			const deck = { pages: [{ id: "p", elements: [bad(extra)] }] };
			const o: El = { type: "image", dataUrl: ref(IMG) };
			resolveAssets({ elements: [o] }, deck);
			expect(o).not.toHaveProperty("natW");
			expect(o).not.toHaveProperty("natH");
		}
	});

	it("S3b-mut K38 the first picture with a size gives it to the others that share its bytes", () => {
		const deck = { pages: [{ id: "p", elements: [img("a"), img("b", { natW: 50, natH: 80 }), img("c", { natW: 10, natH: 10 })] }] };
		const o: El = { type: "image", dataUrl: ref(IMG) };
		resolveAssets({ elements: [o] }, deck);
		expect([o.natW, o.natH]).toEqual([50, 80]);
	});
});

describe("turning a map back", () => {
	it("S3b-mut K38 a map placeholder with no maps in the deck is refused as a missing map", () => {
		for (const deck of [{ pages: [] }, null, { maps: 3 }]) {
			const err = thrown(() => {
				resolveAssets({ pages: [], maps: { world: "@map:world (1KB)" } }, deck);
			});
			expect([err.code, ...err.params]).toEqual(["mapMissing", "world"]);
		}
	});

	it("S3b-mut K38 a map value that is not a placeholder is left as it is", () => {
		const o = { pages: [], maps: { real: { type: "FeatureCollection" }, n: 5, plain: "text", other: "@other:x" } };
		const before = JSON.stringify(o);
		resolveAssets(o, { maps: {} });
		expect(JSON.stringify(o)).toBe(before);
	});

	it("S3b-mut K38 a text with no maps part is fine", () => {
		expect(() => {
			resolveAssets({ pages: [] }, { maps: { a: { v: 1 } } });
		}).not.toThrow();
	});
});
