import { describe, expect, it } from "vitest";
import { normalizeDeck } from "../../src/core/model/normalize";
import { applyProfileToDeck, PROFILE_MAX_BYTES, profileFromDeck, readProfileText } from "../../src/core/model/profile-io";

const env = { eaFont: "Noto Sans CJK TC", lang: "zh-TW", untitledProfile: "未命名", zone: "預留區", defaultProfile: "預設" };
const mk = (extra: Record<string, unknown> = {}) => normalizeDeck({ format: "deckjson", version: 1, pages: [{ id: "a", elements: [] }], ...extra }).deck;
const read = (o: unknown) => {
	const text = JSON.stringify(o);
	return readProfileText(text, text.length, env);
};

describe("K37 profile files", () => {
	it("K37 the deck's settings are written out, file properties and footers only when present", () => {
		const unnamed = mk();
		unnamed.profileName = "";
		const bare = profileFromDeck(unnamed, env);
		expect(Object.keys(bare).sort()).toEqual(["fonts", "format", "lang", "name", "stage", "version", "zones"]);
		expect(bare.name).toBe("預設");
		const full = profileFromDeck(mk({ author: "A", pageNum: { pos: "bc", sizePt: 12, color: "112233" }, date: { pos: "bl", sizePt: 10, color: "888888", fmt: "auto" }, profileName: "Brand" }), env);
		expect(full).toMatchObject({ name: "Brand", docProps: { author: "A" }, pageNum: { pos: "bc" }, date: { fmt: "auto" } });
	});

	it("K37 a file that is not a profile is refused, whatever else it says", () => {
		expect(read({ stage: { w: 100, h: 100 } })).toEqual({ ok: false, why: "notProfile" });
		expect(read({ format: "deckjson", pages: [] })).toEqual({ ok: false, why: "notProfile" });
		expect(read([1, 2])).toEqual({ ok: false, why: "notProfile" });
		expect(readProfileText("{nope", 5, env)).toEqual({ ok: false, why: "notJson" });
	});

	it("K37 a file over the size limit is refused before it is read", () => {
		expect(readProfileText("{}", PROFILE_MAX_BYTES + 1, env)).toEqual({ ok: false, why: "tooLarge" });
	});

	it("K37 applying replaces size, zones, fonts and language, and leaves footers and properties alone when the file has none", () => {
		const d = mk({ author: "Keep", pageNum: { pos: "bc", sizePt: 12, color: "112233" }, zones: [{ name: "old", x: 1, y: 1, w: 1, h: 1 }] });
		const r = read({ format: "deckjson-profile", name: "P", stage: { w: 960, h: 720 }, fonts: { latin: "Georgia" } });
		if (!r.ok) throw new Error("refused");
		applyProfileToDeck(d, r.profile);
		expect(d.stage).toEqual({ w: 960, h: 720 });
		expect(d.zones).toEqual([]);
		expect(d.fonts.latin).toBe("Georgia");
		expect(d.profileName).toBe("P");
		expect(d.author).toBe("Keep");
		expect(d.pageNum?.pos).toBe("bc");
	});

	it("K37 applying cleans the footers and the properties of a foreign file and copies no unknown field", () => {
		const d = mk();
		const r = read({
			format: "deckjson-profile",
			pageNum: { pos: "nowhere", sizePt: 9999, color: "zzz", evil: "x", __proto__: { polluted: true } },
			date: { pos: "bl", fmt: "fixed", text: "y".repeat(500), extra: 1 },
			docProps: { author: "A".repeat(500), company: 5, subject: " S ", other: "x" },
		});
		if (!r.ok) throw new Error("refused");
		applyProfileToDeck(d, r.profile);
		expect(Object.keys(d.pageNum ?? {})).not.toContain("evil");
		expect(d.pageNum?.sizePt).toBeLessThanOrEqual(36);
		expect(["bl", "bc", "br"]).toContain(d.pageNum?.pos);
		expect(d.date?.text?.length ?? 0).toBeLessThanOrEqual(60);
		expect(Object.keys(d.date ?? {})).not.toContain("extra");
		expect(d.author?.length).toBe(200);
		expect(d.company).toBeUndefined();
		expect(d.subject).toBe("S");
		expect("other" in d).toBe(false);
		expect(({} as Record<string, unknown>).polluted).toBeUndefined();
	});
});
