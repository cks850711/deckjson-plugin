/* The words the export itself writes into the file: the master layout name, video placeholders and
 * their notes, the name of the leading section, and default chart series names. Copied from the
 * reference implementation's language packs (Chinese is its source language, English its
 * translation) so that a file exported here matches one exported there. */

export interface ExportLabels {
	readonly untitled: string;
	/** Name of the slide layout that carries the master elements. */
	readonly master: string;
	readonly youtube: string;
	readonly video: string;
	/** Section for the pages before the first named section, when the deck has no title. */
	readonly opening: string;
	readonly videoToInsert: (name: string) => string;
	/** Appends `s` in parentheses, with the spacing of the language. */
	readonly paren: (s: string) => string;
	/** Heading of the to-do block added to the notes of a page with a local video. */
	readonly todoHeading: string;
	/** Alt text of the placeholder that stands in for a chart that could not be drawn. */
	readonly chartFailed: string;
	readonly item: (n: number) => string;
	readonly series: (n: number) => string;
}

const ZH: ExportLabels = {
	untitled: "未命名簡報",
	master: "DeckJSON 母版",
	youtube: "YouTube 影片",
	video: "影片",
	opening: "開頭",
	videoToInsert: (n) => `待插入影片：${n}`,
	paren: (s) => `（${s}）`,
	todoHeading: "—— DeckJSON 待辦 ——",
	chartFailed: "圖表無法繪製，已換成占位圖",
	item: (n) => `項目 ${n}`,
	series: (n) => `數列 ${n}`,
};

const EN: ExportLabels = {
	untitled: "Untitled deck",
	master: "DeckJSON master",
	youtube: "YouTube video",
	video: "Video",
	opening: "Opening",
	videoToInsert: (n) => `Video to insert: ${n}`,
	paren: (s) => ` (${s})`,
	todoHeading: "—— DeckJSON to-do ——",
	chartFailed: "Chart could not be drawn; replaced by a placeholder",
	item: (n) => `Item ${n}`,
	series: (n) => `Series ${n}`,
};

/** Labels for a BCP 47 language: Chinese for any "zh" tag, English otherwise. */
export function exportLabelsFor(lang: string): ExportLabels {
	return /^zh\b/i.test(lang) ? ZH : EN;
}
