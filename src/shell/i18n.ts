/* The embed's own words, in the two interface languages. The language follows Obsidian's setting:
 * Chinese for any "zh" code, English for everything else. A full language pack replaces this when the
 * editor arrives; until then the reason a deck cannot be opened is the core's English message. */

export interface EmbedStrings {
	/** Shown in place of the slide when the deck cannot be read or drawn. */
	failed(reason: string): string;
	/** Shown under the slide when the link names a page the deck does not have. */
	pageMissing(asked: number, pageCount: number): string;
}

const EN: EmbedStrings = {
	failed: (reason) => `Cannot show this deck: ${reason}`,
	pageMissing: (asked, count) => `Page ${asked} does not exist (the deck has ${count}); showing page 1.`,
};

const ZH: EmbedStrings = {
	failed: (reason) => `無法顯示這份簡報：${reason}`,
	pageMissing: (asked, count) => `連結指定的第 ${asked} 頁不存在（共 ${count} 頁），改顯示第 1 頁。`,
};

export function stringsFor(lang: string): EmbedStrings {
	return lang.toLowerCase().startsWith("zh") ? ZH : EN;
}
