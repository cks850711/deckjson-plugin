// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { HELP_LANGS, helpContent, splitTabs } from "../../src/editor/help/content";
import type { HelpFig } from "../../src/editor/help/types";
import { browserParser } from "./help-helpers";

browserParser();

/* K41: the help text exists once per language, and the two are the same manual: the same tabs in the
 * same order, the same pictures on the same tabs, the same boxes inside every picture. */

/** Which pictures belong on which tab (tab number from 0), from the reference implementation's manual. */
const FIGS_BY_TAB: Readonly<Record<number, readonly string[]>> = {
	0: ["ui-layout"],
	1: ["edit-select", "edit-snap"],
	2: ["edit-group", "edit-layers"],
	3: ["txt-inline", "txt-run", "txt-para"],
	4: ["tbl-handles", "tbl-merge"],
	5: ["tbl-range", "tbl-border", "tbl-run"],
	6: ["shp-adj", "shp-text"],
	7: ["shp-pen"],
	8: ["img-crop"],
	11: ["pg-section"],
	13: ["set-master", "set-stylemode"],
	14: ["ai-json"],
};
const TAB_COUNT = 17;
const CHINESE = /[㐀-鿿]/;
type Lang = (typeof HELP_LANGS)[number];

const tabs = (lang: Lang) => splitTabs(document, helpContent(lang).html);
const figIds = (lang: Lang) => tabs(lang).map((t) => t.figs);

describe("K41 help text: one manual per language", () => {
	it("K41 both languages are offered", () => {
		expect([...HELP_LANGS].sort()).toEqual(["en", "zh"]);
	});

	it.each(HELP_LANGS)("K41 the %s manual has 17 tabs, each with a name", (lang) => {
		const t = tabs(lang);
		expect(t).toHaveLength(TAB_COUNT);
		expect(t.every((x) => x.name.trim().length > 0)).toBe(true);
		expect(new Set(t.map((x) => x.name)).size).toBe(TAB_COUNT);
	});

	it("K41 the two languages have the same number of tabs, and the tab names differ (not one text twice)", () => {
		const zh = tabs("zh");
		const en = tabs("en");
		expect(en).toHaveLength(zh.length);
		zh.forEach((t, i) => expect(en[i]?.name).not.toBe(t.name));
	});

	it.each(HELP_LANGS)("K41 the %s manual puts each picture on its own tab, in order", (lang) => {
		const got: Record<number, readonly string[]> = {};
		figIds(lang).forEach((f, i) => {
			if (f.length) got[i] = f;
		});
		expect(got).toEqual(FIGS_BY_TAB);
	});

	it("K41 picture placement is identical in the two languages", () => {
		expect(figIds("en")).toEqual(figIds("zh"));
	});

	it.each(HELP_LANGS)("K41 every picture a %s tab names exists, and no picture is left over", (lang) => {
		const used = figIds(lang).flat();
		const have = Object.keys(helpContent(lang).figs);
		expect(have.filter((k) => !used.includes(k))).toEqual([]);
		expect(used.filter((k) => !have.includes(k))).toEqual([]);
		for (const k of used) expect(helpContent(lang).figs[k]?.els.length, k).toBeGreaterThan(0);
	});

	it("K41 a picture has the same view size, element ids and types, and the same boxes for what carries no label", () => {
		const zh = helpContent("zh").figs;
		const en = helpContent("en").figs;
		expect(Object.keys(en)).toEqual(Object.keys(zh));
		/* The reference deck lays the two languages side by side on one sheet: the English pictures sit 620 px to the right and their
		   element ids carry an "en-" prefix. Compared from the picture's own corner, with the prefix taken off.
		   An element with a label (a text box, a button) is only compared by id and type: its label is a different length in the other language, so its width and place are not the same. */
		const skeleton = (f: HelpFig | undefined) => {
			const [vx = 0, vy = 0] = f?.view ?? [];
			type El = { id: string; type: string; x: number; y: number; w: number; h: number; paras?: { runs: { text: string }[] }[] };
			const labelled = (e: El) => e.type === "text" || !!e.paras?.some((p) => p.runs.some((r) => r.text));
			return (f?.els as El[]).map((e) => (labelled(e) ? { id: e.id.replace(/^en-/, ""), type: e.type } : { id: e.id.replace(/^en-/, ""), type: e.type, x: e.x - vx, y: e.y - vy, w: e.w, h: e.h }));
		};
		for (const k of Object.keys(zh)) {
			expect(en[k]?.view?.slice(2), k).toEqual(zh[k]?.view?.slice(2));
			expect(skeleton(en[k]), k).toEqual(skeleton(zh[k]));
			expect(en[k]?.cap, `${k} caption`).toBeTruthy();
			expect(zh[k]?.cap, `${k} caption`).toBeTruthy();
		}
	});

	it("K41 the English manual and pictures hold no Chinese; the Chinese tab names are Chinese", () => {
		expect(CHINESE.test(helpContent("en").html)).toBe(false);
		expect(CHINESE.test(JSON.stringify(helpContent("en").figs))).toBe(false);
		for (const t of tabs("zh")) expect(CHINESE.test(t.name) || /AI/.test(t.name), t.name).toBe(true);
	});

	it("K41 every tab has text, and a tab's text is in its own language", () => {
		for (const lang of HELP_LANGS) {
			for (const t of tabs(lang)) {
				expect((t.text || "").length, `${lang} ${t.name}`).toBeGreaterThan(40);
				if (lang === "zh") expect(CHINESE.test(t.text), t.name).toBe(true);
			}
		}
	});

	it("K41 the manual carries no script or event handler", () => {
		for (const lang of HELP_LANGS) {
			const html = helpContent(lang).html;
			expect(/<script|\son[a-z]+=|javascript:/i.test(html)).toBe(false);
		}
	});
});
