import { describe, expect, it } from "vitest";
import { PASTE_MAX_CHARS, PASTE_MAX_DEPTH, PASTE_MAX_ELEMENTS } from "../../src/core/model/clipboard";
import { maskedJson, PageJsonError, resolveAssets } from "../../src/core/model/json-assets";
import { deckWithPageJson, pagePayload, parseJson, uniquePageIds } from "../../src/core/model/page-json";
import type { Deck } from "../../src/core/model/types";

// K38: what the JSON panels read out of the deck and write back into it, without an editor.

const B64 = (n: number): string => `data:image/png;base64,${"A".repeat(n)}`;
const BIG = B64(2048);
const SAME_BYTES = B64(2048);
const OTHER = B64(4096);

const deck = (): Deck =>
	({
		format: "deckjson",
		pages: [
			{ id: "p1", name: "one", bg: "FFFFFF", bgImage: OTHER, notes: "n1", section: "S", transition: null, elements: [{ id: "i1", type: "image", dataUrl: BIG, natW: 50, natH: 80, x: 0, y: 0, w: 10, h: 10 }, { id: "i2", type: "image", dataUrl: SAME_BYTES, x: 0, y: 0, w: 10, h: 10 }, { id: "v1", type: "video", cover: OTHER, x: 0, y: 0, w: 10, h: 10 }] },
			{ id: "p2", name: "two", bg: "EEEEEE", elements: [{ id: "i1", type: "image", dataUrl: B64(8), x: 0, y: 0, w: 10, h: 10 }] },
		],
		master: { on: true, elements: [{ id: "mi", type: "image", dataUrl: BIG, x: 0, y: 0, w: 5, h: 5 }] },
		maps: { world: { type: "FeatureCollection", features: [] } },
	}) as unknown as Deck;

const parsed = (text: string): { pages: { bgImage: string; elements: { dataUrl?: string; cover?: string }[] }[]; master: { elements: { dataUrl: string }[] }; maps: Record<string, unknown> } => JSON.parse(text) as never;
const key = (s: string): string => /^@asset:(\S+) /.exec(s)?.[1] ?? "";

describe("K38 the text a panel shows hides the picture bytes", () => {
	it("K38 an image, a page background and a video cover become a short string with the size in KB", () => {
		const out = parsed(maskedJson(deck()));
		const p = out.pages[0];
		expect(p?.elements[0]?.dataUrl).toMatch(/^@asset:[0-9a-f]{16} \(2KB\)$/);
		expect(p?.bgImage).toMatch(/^@asset:[0-9a-f]{16} \(3KB\)$/);
		expect(p?.elements[2]?.cover).toBe(p?.bgImage);
		expect(out.master.elements[0]?.dataUrl).toBe(p?.elements[0]?.dataUrl);
	});

	it("K38 the same bytes give the same key, other bytes another key", () => {
		const p = parsed(maskedJson(deck())).pages[0];
		expect(key(p?.elements[0]?.dataUrl ?? "")).toBe(key(p?.elements[1]?.dataUrl ?? ""));
		expect(key(p?.bgImage ?? "")).not.toBe(key(p?.elements[0]?.dataUrl ?? ""));
	});

	it("K38 a data URL of 80 characters or fewer stays as it is", () => {
		const short = `data:image/png;base64,${"B".repeat(80 - "data:image/png;base64,".length)}`;
		const longer = `${short}B`;
		expect(short).toHaveLength(80);
		const out = JSON.parse(maskedJson({ elements: [{ id: "a", type: "image", dataUrl: short }, { id: "b", type: "image", dataUrl: longer }] })) as { elements: { dataUrl: string }[] };
		expect(out.elements[0]?.dataUrl).toBe(short);
		expect(out.elements[1]?.dataUrl).toMatch(/^@asset:/);
	});

	it("K38 the map data is hidden too, and the deck is not changed", () => {
		const d = deck();
		const out = parsed(maskedJson(d));
		expect(out.maps.world).toMatch(/^@map:world \(\d+KB\)$/);
		expect((d.pages[0]?.elements[0] as unknown as { dataUrl: string }).dataUrl).toBe(BIG);
	});

	it("K38 a page, a bare list of elements and a deck are all read the same way", () => {
		const d = deck();
		const page = JSON.parse(maskedJson(d.pages[0])) as { elements: { dataUrl: string }[] };
		expect(page.elements[0]?.dataUrl).toMatch(/^@asset:/);
		const list = JSON.parse(maskedJson(d.pages[0]?.elements)) as { dataUrl?: string }[];
		expect(list[0]?.dataUrl).toMatch(/^@asset:/);
	});

	it("K38 the text is laid out on several lines with one space of indent", () => {
		expect(maskedJson({ elements: [] })).toBe('{\n "elements": []\n}');
	});

	it("K38 the key cache the caller passes is filled and reused", () => {
		const keys = new Map<string, string>();
		maskedJson(deck(), keys);
		expect(keys.get(BIG)).toMatch(/^[0-9a-f]{16}$/);
		keys.set(BIG, "cafecafecafecafe");
		const p = parsed(maskedJson(deck(), keys)).pages[0];
		expect(p?.elements[0]?.dataUrl).toContain("@asset:cafecafecafecafe ");
	});
});

describe("K38 a short string is turned back into the picture", () => {
	const masked = (): { elements: { dataUrl: string; natW?: number }[]; bgImage?: string } => JSON.parse(maskedJson(deck().pages[0])) as never;

	it("K38 images, backgrounds and covers come back with the bytes they had", () => {
		const obj = masked() as unknown as { elements: { dataUrl?: string; cover?: string }[]; bgImage: string };
		resolveAssets(obj, deck());
		expect(obj.elements[0]?.dataUrl).toBe(BIG);
		expect(obj.bgImage).toBe(OTHER);
		expect(obj.elements[2]?.cover).toBe(OTHER);
	});

	it("K38 a picture written without its natural size gets it from the same picture in the deck", () => {
		const obj = { elements: [{ id: "n", type: "image", dataUrl: masked().elements[0]?.dataUrl, x: 0, y: 0, w: 1, h: 1 }] };
		resolveAssets(obj, deck());
		expect(obj.elements[0]).toMatchObject({ natW: 50, natH: 80 });
	});

	it("K38 a key the deck does not have is refused and says which kind of picture it was", () => {
		const bad = (o: unknown): PageJsonError => {
			try {
				resolveAssets(o, deck());
			} catch (e) {
				return e as PageJsonError;
			}
			throw new Error("not refused");
		};
		const img = bad({ elements: [{ type: "image", dataUrl: "@asset:zzzz (1KB)" }] });
		expect(img).toBeInstanceOf(PageJsonError);
		expect([img.code, ...img.params]).toEqual(["assetMissing", "image", "zzzz"]);
		expect(bad({ bgImage: "@asset:zzzz (1KB)", elements: [] }).params).toEqual(["bg", "zzzz"]);
		expect(bad({ elements: [{ type: "video", cover: "@asset:zzzz (1KB)" }] }).params).toEqual(["cover", "zzzz"]);
	});

	it("K38 an old placeholder named by an element id is accepted when the id has one picture, refused when it has two", () => {
		const d = deck();
		const one = { elements: [{ type: "image", dataUrl: "@asset:v1 (1KB)" }] };
		resolveAssets(one, d);
		expect(one.elements[0]?.dataUrl).toBe(OTHER);
		const two = { elements: [{ type: "image", dataUrl: "@asset:i1 (1KB)" }] };
		expect(() => resolveAssets(two, d)).toThrow(PageJsonError);
		try {
			resolveAssets(two, d);
		} catch (e) {
			expect((e as PageJsonError).code).toBe("assetAmbiguous");
		}
	});

	it("K38 a map placeholder comes back as the deck's map, and an unknown one is refused", () => {
		const d = deck();
		const ok = { pages: [], maps: { world: "@map:world (1KB)" } };
		resolveAssets(ok, d);
		expect(ok.maps.world).toEqual({ type: "FeatureCollection", features: [] });
		expect(() => resolveAssets({ pages: [], maps: { mars: "@map:mars (1KB)" } }, d)).toThrow(PageJsonError);
	});

	it("K38 a placeholder in the middle of a whole deck is resolved on every page and on the master", () => {
		const d = deck();
		const whole = JSON.parse(maskedJson(d)) as { pages: { elements: { dataUrl?: string }[] }[]; master: { elements: { dataUrl: string }[] } };
		resolveAssets(whole, d);
		expect(whole.pages[0]?.elements[0]?.dataUrl).toBe(BIG);
		expect(whole.master.elements[0]?.dataUrl).toBe(BIG);
	});
});

describe("K38 the text of an edit is limited before anything walks it (S04)", () => {
	it("K38 a text over the size limit is refused before it is parsed", () => {
		const e = (() => {
			try {
				parseJson(`[${" ".repeat(PASTE_MAX_CHARS)}]`);
			} catch (x) {
				return x as PageJsonError;
			}
			return null;
		})();
		expect(e).toBeInstanceOf(PageJsonError);
		expect(e?.code).toBe("tooLarge");
	});

	it("K38 nesting deeper than the limit is refused, the limit itself is allowed", () => {
		const nest = (n: number): string => `${"[".repeat(n)}${"]".repeat(n)}`;
		expect(() => parseJson(nest(PASTE_MAX_DEPTH))).not.toThrow();
		expect(() => parseJson(nest(PASTE_MAX_DEPTH + 1))).toThrow(PageJsonError);
		expect(() => parseJson(nest(100_000))).toThrow(PageJsonError);
	});

	it("K38 text that is not JSON gives the engine's own reason", () => {
		expect(() => parseJson('{"elements":')).toThrow(SyntaxError);
	});

	it("K38 a text is parsed, never run: a key named __proto__ stays plain data", () => {
		const v = parseJson('{"elements":[],"__proto__":{"polluted":true}}');
		expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
		expect(Object.keys(v as object)).toContain("__proto__");
	});
});

describe("K38 what a text must be to be a page", () => {
	const refused = (v: unknown): PageJsonError | null => {
		try {
			pagePayload(v);
		} catch (e) {
			return e as PageJsonError;
		}
		return null;
	};

	it("K38 a number, null or a string is not a page", () => {
		for (const v of [5, null, "just text", true]) expect(refused(v)?.code, String(v)).toBe("notPage");
	});

	it("K38 an object with no elements list, or one that is not a list, is refused", () => {
		expect(refused({})?.code).toBe("noElements");
		expect(refused({ elements: {} })?.code).toBe("noElements");
		expect(refused({ elements: "x" })?.code).toBe("noElements");
	});

	it("K38 a bare list is taken as the elements", () => {
		const p = pagePayload([{ id: "a" }]);
		expect(p.elements).toHaveLength(1);
		expect(p.obj.elements).toBe(p.elements);
	});

	it("K38 an element that is not an object is refused with its place in the list and no engine words", () => {
		for (const bad of [5, null, "x", [1], true]) {
			const e = refused({ elements: [{ id: "a" }, bad] });
			expect(e?.code, String(bad)).toBe("badElement");
			expect(e?.params).toEqual(["2"]);
			expect(e?.message).not.toMatch(/TypeError|Cannot read|undefined/);
		}
	});

	it("K38 more elements than a paste may bring are refused", () => {
		expect(refused({ elements: new Array(PASTE_MAX_ELEMENTS).fill({}) })).toBeNull();
		expect(refused({ elements: new Array(PASTE_MAX_ELEMENTS + 1).fill({}) })?.code).toBe("tooMany");
	});
});

describe("K38 how a page's JSON is written into the deck", () => {
	const write = (source: Parameters<typeof deckWithPageJson>[1], obj: Record<string, unknown>) => {
		const p = pagePayload({ elements: [], ...obj });
		return deckWithPageJson(deck(), source, p) as unknown as { pages: Record<string, unknown>[]; master: { on: boolean; elements: unknown[] } };
	};

	it("K38 keys the text does not have keep what the page has (name, colour, notes, background, section)", () => {
		const out = write({ kind: "page", id: "p1" }, {});
		expect(out.pages[0]).toMatchObject({ id: "p1", name: "one", bg: "FFFFFF", notes: "n1", bgImage: OTHER, section: "S" });
	});

	it("K38 keys the text has replace them, null clears the key's value", () => {
		const out = write({ kind: "page", id: "p1" }, { name: "renamed", bg: "abcdef", notes: "", bgImage: null, section: "", skip: true, noMaster: true, transition: { type: "fade" } });
		expect(out.pages[0]).toMatchObject({ name: "renamed", bg: "ABCDEF", notes: "", bgImage: null, section: "", skip: true, noMaster: true, transition: { type: "fade" } });
	});

	it("K38 a name that is not text and a colour that is not six hex digits are not taken", () => {
		const out = write({ kind: "page", id: "p1" }, { name: 5, bg: "red; background:url(x)" });
		expect(out.pages[0]).toMatchObject({ name: "one", bg: "FFFFFF" });
	});

	it("K38 an id that another page has is not taken: the page keeps its own, so no two pages share one", () => {
		const out = write({ kind: "page", id: "p1" }, { id: "p2" });
		expect(out.pages.map((p) => p.id)).toEqual(["p1", "p2"]);
	});

	it("K38 an id nobody has is taken", () => {
		expect(write({ kind: "page", id: "p1" }, { id: "fresh" }).pages[0]?.id).toBe("fresh");
	});

	it("K38 an id that is not a text, or is empty, is not taken", () => {
		expect(write({ kind: "page", id: "p1" }, { id: 7 }).pages[0]?.id).toBe("p1");
		expect(write({ kind: "page", id: "p1" }, { id: "" }).pages[0]?.id).toBe("p1");
	});

	it("K38 the page that is written is the one the text was read from, not the one that is open now", () => {
		const out = write({ kind: "page", id: "p2" }, { name: "second" });
		expect(out.pages[0]?.name).toBe("one");
		expect(out.pages[1]?.name).toBe("second");
	});

	it("K38 a page that no longer exists gives nothing to write", () => {
		expect(deckWithPageJson(deck(), { kind: "page", id: "gone" }, pagePayload({ elements: [] }))).toBeNull();
	});

	it("K38 keys of the page that the panel does not know are kept", () => {
		const d = deck();
		(d.pages[0] as unknown as Record<string, unknown>).custom = { a: 1 };
		const out = deckWithPageJson(d, { kind: "page", id: "p1" }, pagePayload({ elements: [] })) as unknown as { pages: Record<string, unknown>[] };
		expect(out.pages[0]?.custom).toEqual({ a: 1 });
	});

	it("K38 the master source changes only the master's elements and turns the master on", () => {
		const out = write({ kind: "master" }, { elements: [{ id: "mx", type: "shape", shape: "rect" }], name: "ignored" });
		expect(out.master.on).toBe(true);
		expect(out.master.elements).toHaveLength(1);
		expect(out.pages[0]?.name).toBe("one");
		expect((out.pages[0]?.elements as unknown[]).length).toBe(3);
	});

	it("K38 the deck that was passed in is not changed", () => {
		const d = deck();
		deckWithPageJson(d, { kind: "page", id: "p1" }, pagePayload({ elements: [], name: "x" }));
		expect(d.pages[0]?.name).toBe("one");
	});
});

describe("K38 a deck loaded from text never has two pages with one id", () => {
	it("K38 the second page of a repeated id gets a new one, the first keeps it", () => {
		const d = { pages: [{ id: "a" }, { id: "b" }, { id: "a" }, { id: "a" }] } as unknown as Deck;
		let n = 0;
		uniquePageIds(d, () => `new${String(++n)}`);
		expect(d.pages.map((p) => p.id)).toEqual(["a", "b", "new1", "new2"]);
	});

	it("K38 a deck that already has unique ids is left alone", () => {
		const d = { pages: [{ id: "a" }, { id: "b" }] } as unknown as Deck;
		uniquePageIds(d, () => "x");
		expect(d.pages.map((p) => p.id)).toEqual(["a", "b"]);
	});
});
