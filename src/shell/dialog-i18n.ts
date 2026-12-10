/* The words of the dialogs, notices and file messages the shell adds around the editor (W04), in the two
 * interface languages: Chinese for any "zh" code, English for everything else, as in i18n.ts. The
 * editor's own words come from its language pack and arrive as finished text. */

export interface DialogStrings {
	/** Title of every dialog the editor's questions open in. */
	title: string;
	ok: string;
	cancel: string;
	/** A file was chosen that `accept` does not allow. `accept` is the list as the editor wrote it. */
	notAccepted(name: string, accept: string): string;
	/** A file the editor made was written to `path`. */
	saved(path: string): string;
	saveFailed(name: string, why: string): string;
	/** The reason when the export location needs the deck's own folder and the tab has no file. */
	noDeck: string;
}

/** The kinds in an `accept` list, written for a sentence. */
function kinds(accept: string, glue: string): string {
	return accept.split(",").map((k) => k.trim()).filter((k) => k !== "").join(glue);
}

const EN: DialogStrings = {
	title: "DeckJSON",
	ok: "OK",
	cancel: "Cancel",
	notAccepted: (name, accept) => `“${name}” is not a kind of file that can be chosen here. Accepted: ${kinds(accept, ", ")}.`,
	saved: (path) => `Saved to ${path}`,
	saveFailed: (name, why) => `Could not save “${name}”: ${why}`,
	noDeck: "This tab has no open file, so there is no folder to save beside or to take the attachment location from.",
};

const ZH: DialogStrings = {
	title: "DeckJSON",
	ok: "確定",
	cancel: "取消",
	notAccepted: (name, accept) => `「${name}」不是可選的檔案類型，只收：${kinds(accept, "、")}。`,
	saved: (path) => `已存到「${path}」`,
	saveFailed: (name, why) => `無法存檔「${name}」：${why}`,
	noDeck: "這個分頁沒有開啟的檔案，不知道存到哪裡。",
};

export function dialogStringsFor(lang: string): DialogStrings {
	return lang.toLowerCase().startsWith("zh") ? ZH : EN;
}
