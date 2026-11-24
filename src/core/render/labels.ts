/* The few words the renderer itself puts on a slide or into a tooltip, plus the defaults it hands
 * to normalizeDeck(). The editor's full language packs come later; these two tables cover what a
 * rendered slide can show. Chinese is the reference implementation's source language, English its
 * translation; both are copied from its language packs so that a slide looks the same in both. */
import type { NormalizeDefaults } from "../model/normalize";

export interface RenderLabels {
	/** `lang` attribute of the slide root: it picks the fallback font for glyphs a font lacks. */
	readonly htmlLang: string;
	readonly defaults: Omit<NormalizeDefaults, "eaFont" | "lang">;
	/** Placeholder of a video without a cover image. Markup, passed through the HTML sanitizer. */
	readonly noCoverHtml: string;
	readonly optionError: (message: string) => string;
	readonly hyperlink: (target: string) => string;
	readonly slideOfDeck: (n: number) => string;
	readonly tooltip: (text: string) => string;
}

const ZH: RenderLabels = {
	htmlLang: "zh-Hant",
	defaults: {
		untitled: "未命名簡報",
		video: "影片",
		sampleMonths: ["一月", "二月", "三月", "四月"],
		untitledProfile: "未命名設定",
		zone: "預留區",
		defaultProfile: "預設",
	},
	noCoverHtml: '<div style="font-size:20px">▶</div><div>未設封面圖</div>',
	optionError: (m) => `option 錯誤：${m}`,
	hyperlink: (t) => `超連結：${t}`,
	slideOfDeck: (n) => `本簡報第 ${n} 頁`,
	tooltip: (t) => `（提示：${t}）`,
};

const EN: RenderLabels = {
	htmlLang: "en",
	defaults: {
		untitled: "Untitled deck",
		video: "Video",
		sampleMonths: ["Jan", "Feb", "Mar", "Apr"],
		untitledProfile: "Untitled profile",
		zone: "Reserved zone",
		defaultProfile: "Default",
	},
	noCoverHtml: '<div style="font-size:20px">▶</div><div>No cover image</div>',
	optionError: (m) => `option error: ${m}`,
	hyperlink: (t) => `Hyperlink: ${t}`,
	slideOfDeck: (n) => `slide ${n} of this deck`,
	tooltip: (t) => ` (tooltip: ${t})`,
};

/** Labels for a BCP 47 language: Chinese for any "zh" tag, English otherwise. */
export function labelsFor(lang: string): RenderLabels {
	return /^zh\b/i.test(lang) ? ZH : EN;
}
