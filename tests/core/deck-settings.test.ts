import { describe, expect, it } from "vitest";
import {
	addZone, deleteZone, renameZone, setDateFmt, setDateText, setFont, setFontMode, setFooterColor, setFooterOn, setFooterSize, setFooterSkip, setInfo, setLang, setMasterFlatten, setMasterOn, setMdHighlight, setMdSyntax,
	setStageHeight, setStagePreset, setStageWidth, setZoneField, typedNumber,
} from "../../src/core/model/deck-settings";
import { normalizeDeck } from "../../src/core/model/normalize";
import type { Deck } from "../../src/core/model/types";

const mk = (extra: Record<string, unknown> = {}): Deck => normalizeDeck({ format: "deckjson", version: 1, pages: [{ id: "a", elements: [] }], ...extra }).deck;

describe("K37 stage size rules", () => {
	it("K37 presets, the limits and rounding", () => {
		const d = mk();
		setStagePreset(d, "4:3");
		expect(d.stage).toEqual({ w: 960, h: 720 });
		setStagePreset(d, "no such");
		expect(d.stage).toEqual({ w: 960, h: 720 });
		setStageWidth(d, 50);
		setStageHeight(d, 99999);
		expect(d.stage).toEqual({ w: 160, h: 4000 });
		setStageWidth(d, 1000.4);
		setStageHeight(d, 5);
		expect(d.stage).toEqual({ w: 1000, h: 120 });
	});

	it("K37 text that is not a number counts as 0 and is lifted to the lower limit", () => {
		const d = mk();
		expect(typedNumber("abc")).toBe(0);
		expect(typedNumber("12px")).toBe(12);
		setStageWidth(d, typedNumber(""));
		expect(d.stage.w).toBe(160);
	});
});

describe("K37 fonts, language, properties", () => {
	it("K37 a font is trimmed and an empty one is refused", () => {
		const d = mk();
		expect(setFont(d, "latin", "  Georgia ")).toBe(true);
		expect(d.fonts.latin).toBe("Georgia");
		expect(setFont(d, "ea", "   ")).toBe(false);
		expect(d.fonts.ea).not.toBe("");
	});

	it("K37 a language is a tag or it is refused", () => {
		const d = mk();
		expect(setLang(d, " en-US ")).toBe(true);
		expect(d.lang).toBe("en-US");
		for (const bad of ["", "e", "en_US", "english-us!", "zh-"]) expect(setLang(d, bad), bad).toBe(false);
		expect(d.lang).toBe("en-US");
	});

	it("K37 an empty file property removes only its own key; style mode is one of two", () => {
		const d = mk({ author: "A", company: "C" });
		setInfo(d, "author", "  ");
		expect(d.author).toBeUndefined();
		expect(d.company).toBe("C");
		setFontMode(d, "inherit");
		expect(d.fontMode).toBe("inherit");
		setFontMode(d, "whatever");
		expect(d.fontMode).toBe("locked");
	});
});

describe("K37 page number and date rules", () => {
	it("K37 on writes the defaults, size is a whole number from 6 to 36, off removes the key", () => {
		const d = mk();
		setFooterOn(d, "pageNum", true);
		setFooterOn(d, "date", true);
		expect(d.pageNum).toEqual({ pos: "br", sizePt: 10, color: "888888" });
		expect(d.date).toEqual({ pos: "bl", sizePt: 10, color: "888888", fmt: "auto" });
		setFooterSize(d, "pageNum", 99);
		expect(d.pageNum?.sizePt).toBe(36);
		setFooterSize(d, "pageNum", 6.4);
		expect(d.pageNum?.sizePt).toBe(6);
		setFooterColor(d, "pageNum", "not a colour");
		expect(d.pageNum?.color).toBe("888888");
		setFooterSkip(d, "pageNum", true);
		expect(d.pageNum?.skipFirst).toBe(true);
		setFooterSkip(d, "pageNum", false);
		expect("skipFirst" in (d.pageNum ?? {})).toBe(false);
		setFooterOn(d, "pageNum", false);
		expect(d.pageNum).toBeUndefined();
		setFooterSize(d, "pageNum", 20);
		expect(d.pageNum).toBeUndefined();
	});

	it("K37 a fixed date without text fills in today, with text keeps it, and the text is cut at 60 characters", () => {
		const d = mk();
		setFooterOn(d, "date", true);
		setDateFmt(d, "fixed", () => "2026/1/2");
		expect(d.date).toMatchObject({ fmt: "fixed", text: "2026/1/2" });
		setDateText(d, "  Report ");
		setDateFmt(d, "auto", () => "x");
		setDateFmt(d, "fixed", () => "x");
		expect(d.date?.text).toBe("Report");
		setDateText(d, "x".repeat(80));
		expect(d.date?.text).toHaveLength(60);
	});
});

describe("K37 markdown shorthand rules", () => {
	it("K37 only what differs from the default is stored and an empty setting is removed", () => {
		const d = mk();
		setMdSyntax(d, "html", false);
		setMdHighlight(d, "00ff00");
		expect(d.markdown).toEqual({ syntax: { html: false }, highlight: "00FF00" });
		setMdHighlight(d, "FFFF00");
		setMdSyntax(d, "html", true);
		expect(d.markdown).toBeUndefined();
	});
});

describe("K37 reserved zone rules", () => {
	it("K37 add sits at the top right of the stage and stops at 12", () => {
		const d = mk();
		expect(addZone(d, "A")).toBe(true);
		expect(d.zones[0]).toEqual({ name: "A", x: 960, y: 0, w: 307, h: 115 });
		for (let i = 0; i < 20; i++) addZone(d, "n");
		expect(d.zones).toHaveLength(12);
		expect(addZone(d, "n")).toBe(false);
	});

	it("K37 name, field limits and delete", () => {
		const d = mk();
		addZone(d, "A");
		addZone(d, "B");
		renameZone(d, 0, "  ", "Zone");
		expect(d.zones[0]?.name).toBe("Zone");
		renameZone(d, 1, "x".repeat(40), "Zone");
		expect(d.zones[1]?.name).toHaveLength(20);
		setZoneField(d, 0, "w", 0);
		setZoneField(d, 0, "h", 99999);
		setZoneField(d, 0, "x", -99999);
		setZoneField(d, 0, "y", 10.6);
		expect(d.zones[0]).toMatchObject({ w: 1, h: 4000, x: -4000, y: 11 });
		setZoneField(d, 9, "x", 1);
		deleteZone(d, 0);
		expect(d.zones.map((z) => z.name)).toHaveLength(1);
	});
});

describe("K37 master switch rules", () => {
	it("K37 switching on makes an empty master, off keeps the elements, flatten is its own flag", () => {
		const d = mk();
		setMasterOn(d, true);
		expect(d.master).toEqual({ on: true, flatten: false, elements: [] });
		d.master?.elements.push({ id: "m1", type: "shape", shape: "rect", x: 0, y: 0, w: 10, h: 10 });
		setMasterOn(d, false);
		expect(d.master?.on).toBe(false);
		expect(d.master?.elements).toHaveLength(1);
		setMasterFlatten(d, true);
		expect(d.master?.flatten).toBe(true);
	});
});
