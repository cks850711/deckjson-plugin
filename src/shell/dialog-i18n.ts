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
	/** Name of the command that saves the deck in the open tab. */
	saveCommand: string;
	/** The deck could not be written; the edits are still in the tab. */
	deckSaveFailed(name: string, why: string, fileUnsafe: boolean): string;
	/** The working copy could not be written. */
	copyFailed(why: string): string;
	copyUnreadable(name: string): string;
	/** Paragraphs of the question asked when a deck is opened and an unsaved copy of it is found. `when` is a local date and time. */
	restoreBody(name: string, when: string, stale: boolean): string[];
	restoreYes: string;
	restoreNo: string;
	/** Paragraphs of the question asked when the file is not the one the edits were made on. */
	overwriteBody(name: string): string[];
	overwriteYes: string;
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
	saveCommand: "Save deck",
	deckSaveFailed: (name, why, unsafe) => `Could not save “${name}”: ${why}\nYour changes are still in the tab; nothing was lost. Try saving again.${unsafe ? "\nThe file may be damaged: the old content could not be put back either. Copy what you need from this tab before closing it." : ""}`,
	copyFailed: (why) => `Could not write the working copy: ${why}\nUntil you save, closing the tab or a crash loses your unsaved changes.`,
	copyUnreadable: (name) => `The unsaved copy left for “${name}” cannot be read and was skipped.`,
	restoreBody: (name, when, stale) => [
		`“${name}” has changes that were not saved (kept ${when}).`,
		"Restore them? They come back marked as unsaved; they go into the file only when you save (Mod+S).",
		...(stale ? ["Note: the file has been changed since then. The restored edits were made on the older content, and saving will ask before it replaces the newer content."] : []),
	],
	restoreYes: "Restore",
	restoreNo: "Discard the copy",
	overwriteBody: (name) => [`“${name}” was changed by something else after it was last read or saved here.`, "Saving now replaces what the file holds with what is in this tab. Replace it?"],
	overwriteYes: "Replace and save",
};

const ZH: DialogStrings = {
	title: "DeckJSON",
	ok: "確定",
	cancel: "取消",
	notAccepted: (name, accept) => `「${name}」不是可選的檔案類型，只收：${kinds(accept, "、")}。`,
	saved: (path) => `已存到「${path}」`,
	saveFailed: (name, why) => `無法存檔「${name}」：${why}`,
	noDeck: "這個分頁沒有開啟的檔案，不知道存到哪裡。",
	saveCommand: "儲存簡報",
	deckSaveFailed: (name, why, unsafe) => `無法儲存「${name}」：${why}\n改動還留在分頁裡，沒有丟失，請再存一次。${unsafe ? "\n檔案可能已損壞：原本的內容也沒能寫回去。關掉這個分頁之前，請先把需要的內容複製出來。" : ""}`,
	copyFailed: (why) => `無法寫入工作副本：${why}\n存檔之前，關掉分頁或當機會丟掉未存的改動。`,
	copyUnreadable: (name) => `「${name}」上次留下的未存副本讀不出來，已略過。`,
	restoreBody: (name, when, stale) => [
		`「${name}」有沒存檔的改動（留在 ${when}）。`,
		"要還原嗎？還原後內容會標成未存檔，按 Mod+S 才會寫進檔案。",
		...(stale ? ["注意：檔案在那之後被改過。還原的是在舊內容上做的改動，存檔時會先問你，才會蓋掉較新的內容。"] : []),
	],
	restoreYes: "還原",
	restoreNo: "丟掉副本",
	overwriteBody: (name) => [`「${name}」在這裡上次讀取或存檔之後，被別的程式改過。`, "現在存檔，會用這個分頁的內容取代檔案目前的內容。要取代嗎？"],
	overwriteYes: "取代並存檔",
};

export function dialogStringsFor(lang: string): DialogStrings {
	return lang.toLowerCase().startsWith("zh") ? ZH : EN;
}
