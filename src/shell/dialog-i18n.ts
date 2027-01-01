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
	/** The working copy is there, without the content of a video. */
	videoNotKept(why: string): string;
	/** The deck names videos whose content is nowhere. */
	videosMissing(count: number, names?: readonly string[]): string;
	/** They are beside the working copy and cannot be read now. `saved`: the deck was saved without them. */
	videosUnread(names: readonly string[], saved: boolean): string;
	/** The deck was saved without them, and no copy is there that has a later save put them in. `apart`: there is one the
	 *  next start asks about. */
	videosUnkept(names: readonly string[], apart: boolean): string;
	/** The deck file has them, damaged. */
	videosDamaged(names: readonly string[]): string;
	/** The reason given to copyFailed() by a second tab of one deck, which leaves the copy to the first. */
	copyInOtherTab: string;
	copyUnreadable(name: string): string;
	/** A window was closed over unsaved edits and the working copy holds them all. */
	closedKept(name: string): string;
	/** The same while another tab has the deck: it offers the copy only once that one is closed too. */
	closedKeptTwin(name: string): string;
	/** The last write of the copy failed and an earlier one is all there is. `why` may be "". */
	closedOlder(name: string, why: string): string;
	/** No copy holds anything of the edits. `why` may be "". */
	closedLost(name: string, why: string): string;
	/** The deck was not written because it would not open: it unpacks to more than `limit` ("256 MiB"). */
	deckTooLarge(name: string, limit: string): string;
	/** Paragraphs shown when the copy found at open cannot be read and was moved to `at`. */
	copyKeptBody(name: string, at: string): string[];
	/** The same when it could not be moved: it is still at `at`, and the tab makes no copy meanwhile. */
	copyStuckBody(name: string, at: string): string[];
	/** Paragraphs of the question asked when a deck is opened and an unsaved copy of it is found. `when` is a local date and time. */
	restoreBody(name: string, when: string, stale: boolean): string[];
	restoreYes: string;
	restoreNo: string;
	/** Paragraphs of the question asked when the file is not the one the edits were made on. */
	overwriteBody(name: string): string[];
	overwriteYes: string;
	/** Paragraphs of the question asked when the file changed outside while the tab holds unsaved edits. */
	externalBody(name: string): string[];
	externalKeep: string;
	externalLoad: string;
	/** Paragraphs of the question asked when a tab with unsaved edits is closed (or shows another file). */
	leaveBody(name: string): string[];
	leaveSave: string;
	leaveDiscard: string;
	/** Paragraphs of the start-up question about a working copy whose file is gone (`when`: a local date and time). */
	leftoverMissingBody(path: string, when: string): string[];
	/** The same for a copy without unsaved changes, kept because videos could not be read when the deck was saved (V01). */
	leftoverVideosBody(path: string, when: string): string[];
	/** The same for a copy whose deck has not been opened for a long time. */
	leftoverStaleBody(path: string, when: string): string[];
	/** The file is gone and the kept deck is too large to be made into a file that opens. */
	leftoverTooBigBody(path: string, when: string): string[];
	leftoverRecover: string;
	leftoverOpen: string;
	leftoverDiscard: string;
	leftoverLater: string;
	/** A deck was made again from its working copy, at `path`. */
	leftoverRecovered(path: string): string;
	leftoverUnreadable(path: string, at?: string): string;
	/** While a deck was renamed, a damaged copy kept under `path` (its old name or its new one) was moved to `at`. */
	copyKeptOnRename(path: string, at: string): string;
	/** Name of the command and the header button that export the deck as a PowerPoint file (F07). */
	exportCommand: string;
	/** Name of the command that starts the slide show (P01). */
	presentCommand: string;
	/** Name of the command and the folder menu item that make a new deck (F10). */
	newDeckCommand: string;
	newDeckFailed(why: string): string;
	/** The deck was made at `path` but its tab could not be opened. */
	newDeckNotOpened(path: string, why: string): string;
	/** Another plugin had the `.deck` files (tabs and embeds); this plugin took them over (T06). */
	takenOver: string;
	/** The file was written to `path`; when something could not be written as it is, a second line says how many places. */
	exported(path: string, degraded: DegradedCounts, links?: number): string;
	exportFailed(name: string, why: string): string;
	/** The button was pressed while an export was still running. */
	exportBusy: string;
	/** The tab shows no deck (it could not be read). */
	nothingToExport: string;
}

/** How many places of an export were not written as they are in the deck (F07). */
export interface DegradedCounts {
	charts: number;
	equations: number;
	videos: number;
	unknown: number;
}

/** The second line of the "exported" notice: each kind with its count, in the order of DegradedCounts; "" when there is none. */
function degradedLine(parts: string[], head: string, glue: string): string {
	return parts.length ? `\n${head}${parts.join(glue)}` : "";
}

/** The first five names, each cut to a length a notice has room for. */
function listed(names: readonly string[], before: string, glue: string): string {
	const shown = Array.from(names).slice(0, 5).map((name) => (name.length > 60 ? `${name.slice(0, 57)}…` : name));
	return shown.length > 0 ? `${before}${shown.join(glue)}${names.length > shown.length ? "…" : ""}` : "";
}

/** The kinds in an `accept` list, written for a sentence. */
function kinds(accept: string, glue: string): string {
	return accept.split(",").map((k) => k.trim()).filter((k) => k !== "").join(glue);
}

/* A path without a folder reads like a bare file name, which does not say where to look. */
const topLevel = (path: string, note: string): string => (path.includes("/") ? "" : note);

const EN: DialogStrings = {
	title: "DeckJSON",
	ok: "OK",
	cancel: "Cancel",
	notAccepted: (name, accept) => `“${name}” is not a kind of file that can be chosen here. Accepted: ${kinds(accept, ", ")}.`,
	saved: (path) => `Saved to ${path}${topLevel(path, " (top level of the vault)")}`,
	saveFailed: (name, why) => `Could not save “${name}”: ${why}`,
	noDeck: "This tab has no open file, so there is no folder to save beside or to take the attachment location from.",
	saveCommand: "Save deck",
	deckSaveFailed: (name, why, unsafe) => `Could not save “${name}”: ${why}\nYour changes are still in the tab; nothing was lost. Try saving again.${unsafe ? "\nThe file may be damaged: the old content could not be put back either. Copy what you need from this tab before closing it." : ""}`,
	copyFailed: (why) => `Could not write the working copy: ${why}\nUntil you save, closing the tab or a crash loses your unsaved changes.`,
	videoNotKept: (why) => `The working copy has your text and pictures, but not the content of a video: ${why}\nSave soon, so that the video is in the deck file.`,
	videosMissing: (count, names = []) => `The content of ${String(count)} video(s) in this deck was not found${listed(names, ": ", ", ")}. The cover and the file name are still there, and you can edit and save the deck as usual, but the file will not have the video itself.`,
	videosUnread: (names, saved) => `${saved ? "The deck was saved, but without the content of these videos, which cannot be read right now" : "The content of these videos cannot be read right now"}${listed(names, ": ", ", ")}.\nNothing was deleted: it is still in the plugin's recovery folder. ${saved ? "Save again later" : "Save the deck when they can be read again"}, and the videos are put into the file.`,
	videosUnkept: (names, apart) => `The deck was saved, but without the content of these videos, which cannot be read right now${listed(names, ": ", ", ")}.\n${apart ? "Nothing was deleted: a copy with them was kept apart. The next time Obsidian starts you are asked about it, and “Save as a new file” gets them back." : "Keeping a copy for them failed too. Leave this deck open and save again later; once it is closed, the videos may be lost."}`,
	videosDamaged: (names) => `These videos are damaged in the deck file and cannot be read${listed(names, ": ", ", ")}.\nYou can edit the deck as usual, but saving removes their content from the file. To keep the damaged file, make a copy of it first.`,
	copyInOtherTab: "this deck is also open in another tab, and the working copy belongs to that tab",
	copyUnreadable:(name) => `The unsaved copy left for “${name}” cannot be read and was skipped.`,
	closedKept: (name) => `“${name}” was closed before saving. A copy of the changes was kept: open the deck again to restore them.`,
	closedKeptTwin: (name) => `“${name}” was closed before saving. A copy of the changes was kept. The deck is still open in another tab: close that one too, then open it again to restore them.`,
	closedOlder: (name, why) => `“${name}” was closed before saving, and the latest changes could not be kept${why ? ` (${why})` : ""}. Opening it again can only restore an earlier copy.`,
	closedLost: (name, why) => `“${name}” was closed before saving, and no copy could be kept${why ? ` (${why})` : ""}. The unsaved changes are lost.`,
	deckTooLarge: (name, limit) => `Could not save “${name}”: it unpacks to more than ${limit} and could not be opened again, so the file was not written.\nYour changes are still in the tab. Use smaller pictures or remove some, then save again.`,
	copyKeptBody: (name, at) => [
		`The unsaved changes kept for “${name}” cannot be read (damaged, too large, or not enough memory), so they were not restored.`,
		`That copy is kept at “${at}”. Later changes do not overwrite it; they get a copy of their own.`,
		"To get its content back, find it with your computer's file manager (the settings folder is hidden) and copy it into the vault to open it. If it does not open, it is a zip file: unpack it for the pictures and the text in deck.json. Delete it when you no longer need it.",
	],
	copyStuckBody: (name, at) => [
		`The unsaved changes kept for “${name}” cannot be read, and they could not be moved elsewhere.`,
		`So that they are not overwritten (“${at}”), this tab makes no working copy for now: save with Cmd/Ctrl+S as soon as you have changed something.`,
		"Copy that file somewhere safe; it is a zip file with the pictures and deck.json inside.",
	],
	restoreBody: (name, when, stale) => [
		`“${name}” has changes that were not saved (kept ${when}).`,
		"Restore them? They come back marked as unsaved; they go into the file only when you save (Cmd/Ctrl+S). “Don't restore” deletes that copy, and the changes cannot be got back.",
		...(stale ? ["Note: the file has been changed since then. The restored edits were made on the older content, and saving will ask before it replaces the newer content."] : []),
	],
	restoreYes: "Restore",
	restoreNo: "Don't restore",
	overwriteBody: (name) => [`“${name}” was changed by something else after it was last read or saved here.`, "Saving now replaces what the file holds with what is in this tab. Replace it?"],
	overwriteYes: "Replace and save",
	externalBody: (name) => [
		`“${name}” was changed outside this tab, and the tab has changes that are not saved.`,
		"Keep your version (the file on disk is replaced only when you save), or load the disk version and lose the unsaved changes?",
	],
	externalKeep: "Keep my version",
	externalLoad: "Load the disk version",
	leaveBody: (name) => [`“${name}” has changes that are not saved.`, "Save them before closing?"],
	leaveSave: "Save",
	leaveDiscard: "Don't save",
	leftoverMissingBody: (path, when) => [
		`“${path}” no longer exists, but unsaved changes to it were kept (${when}).`,
		"Save them as a new file, or delete the copy?",
		"“Delete the copy” deletes that copy, and the changes cannot be got back.",
	],
	leftoverVideosBody: (path, when) => [
		`A copy was kept for “${path}” (${when}), and there is no deck file there now.`,
		"It has no unsaved changes. It was kept because some videos could not be read when the deck was saved, so the file did not get them.",
		"Save the whole deck with its videos as a new file, or delete the copy?",
		"“Delete the copy” deletes that copy, and these videos may not be got back.",
	],
	leftoverStaleBody: (path, when) => [
		`“${path}” has unsaved changes that were kept ${when} and the deck has not been opened since.`,
		"Open it? You are then asked whether to restore the changes.",
		"“Delete the copy” deletes that copy, and the changes cannot be got back. The deck file itself is not touched.",
	],
	leftoverTooBigBody: (path, when) => [
		`“${path}” no longer exists, but unsaved changes to it were kept (${when}).`,
		"They are too large to be saved as a new file that would open.",
		`To get them back, put a deck at “${path}” again (rename it back, or copy any deck there), open it, choose Restore, then make the pictures smaller and save.`,
		"“Delete the copy” deletes that copy, and the changes cannot be got back.",
	],
	leftoverRecover: "Save as a new file",
	leftoverOpen: "Open",
	leftoverDiscard: "Delete the copy",
	leftoverLater: "Later",
	leftoverRecovered: (path) => `Saved the kept changes as “${path}”${topLevel(path, " (top level of the vault)")}.`,
	leftoverUnreadable: (path, at) => `The unsaved copy kept for “${path}” cannot be read and was skipped.${at ? ` It was not deleted: “${at}”.` : ""}`,
	copyKeptOnRename: (path, at) => `An unsaved copy kept under the name “${path}” is damaged and was set aside while renaming. It was not deleted: “${at}”.`,
	exportCommand: "Export to PowerPoint",
	presentCommand: "Start slide show",
	newDeckCommand: "New deck",
	newDeckFailed: (why) => `Could not make a new deck: ${why}`,
	newDeckNotOpened: (path, why) => `Made “${path}”, but could not open it: ${why}`,
	takenOver: "DeckJSON now opens and embeds .deck files, which another plugin handled before. They go back to that plugin if this one is disabled.",
	exported: (path, d, links = 0) => {
		const parts = [
			d.charts ? (d.charts === 1 ? "1 chart became a picture" : `${d.charts} charts became pictures`) : "",
			d.equations ? (d.equations === 1 ? "1 equation became text" : `${d.equations} equations became text`) : "",
			d.videos ? (d.videos === 1 ? "1 local video was exported as its cover" : `${d.videos} local videos were exported as their covers`) : "",
			d.unknown ? (d.unknown === 1 ? "1 unknown element was left out" : `${d.unknown} unknown elements were left out`) : "",
		].filter((p) => p !== "");
		return `Exported to ${path}${topLevel(path, " (top level of the vault)")}${degradedLine(parts, "Note: ", "; ")}${links ? `\nLinks to a file on another computer or with an unusual protocol: ${String(links)} (exported as they are)` : ""}`;
	},
	exportFailed: (name, why) => `Could not export “${name}”: ${why}`,
	exportBusy: "An export is already running; please wait",
	nothingToExport: "This tab shows no deck to export",
};

const ZH: DialogStrings = {
	title: "DeckJSON",
	ok: "確定",
	cancel: "取消",
	notAccepted: (name, accept) => `「${name}」不是可選的檔案類型，只收：${kinds(accept, "、")}。`,
	saved: (path) => `已存到「${path}」${topLevel(path, "（庫的最上層）")}`,
	saveFailed: (name, why) => `無法存檔「${name}」：${why}`,
	noDeck: "這個分頁沒有開啟的檔案，不知道存到哪裡。",
	saveCommand: "儲存簡報",
	deckSaveFailed: (name, why, unsafe) => `無法儲存「${name}」：${why}\n改動還留在分頁裡，沒有丟失，請再存一次。${unsafe ? "\n檔案可能已損壞：原本的內容也沒能寫回去。關掉這個分頁之前，請先把需要的內容複製出來。" : ""}`,
	copyFailed: (why) => `無法寫入工作副本：${why}\n存檔之前，關掉分頁或當機會丟掉未存的改動。`,
	videoNotKept: (why) => `工作副本留了文字與圖片，但影片內容沒有備份到：${why}\n請早點存檔，讓影片留在簡報檔裡。`,
	videosMissing: (count, names = []) => `這份簡報有 ${String(count)} 支影片找不到內容${listed(names, "：", "、")}。封面與檔名還在，簡報可以照常編輯和存檔，但檔案裡不會有影片本身。`,
	videosUnread: (names, saved) => `${saved ? "簡報已存檔，但這幾支影片現在讀不出來，沒有存進檔案" : "這幾支影片現在讀不出來"}${listed(names, "：", "、")}。\n影片沒有刪除，還留在外掛的 recovery 資料夾。${saved ? "晚點再存一次檔" : "等讀得出來時存檔"}，影片就會補進檔案。`,
	videosUnkept: (names, apart) => `簡報已存檔，但這幾支影片現在讀不出來，沒有存進檔案${listed(names, "：", "、")}。\n${apart ? "影片沒有刪除，另外留了一份。下次啟動 Obsidian 時會問你怎麼處理，選「另存成新檔」就能取回。" : "替它們留的副本也沒寫成。先不要關掉這份簡報，晚點再存一次檔；關掉之後，影片可能找不回來。"}`,
	videosDamaged: (names) => `簡報檔裡的這幾支影片壞了，讀不出來${listed(names, "：", "、")}。\n簡報可以照常編輯，但存檔後，這幾支影片會從檔案裡移除。想保留壞掉的檔案，請先複製一份。`,
	copyInOtherTab: "這份簡報也開在另一個分頁，工作副本歸那個分頁",
	copyUnreadable:(name) => `「${name}」上次留下的未存副本讀不出來，已略過。`,
	closedKept: (name) => `「${name}」還沒存檔就關掉了，改動已留一份。重新打開這份簡報就能還原。`,
	closedKeptTwin: (name) => `「${name}」還沒存檔就關掉了，改動已留一份。這份簡報還開在別的分頁，把那個分頁也關掉再重新打開，就能還原。`,
	closedOlder: (name, why) => `「${name}」還沒存檔就關掉了，最後的改動沒能留下${why ? `（${why}）` : ""}。重新打開只能還原到較早留下的內容。`,
	closedLost: (name, why) => `「${name}」還沒存檔就關掉了，而且沒能留下副本${why ? `（${why}）` : ""}，沒存檔的改動沒有保住。`,
	deckTooLarge: (name, limit) => `無法儲存「${name}」：簡報解開後超過 ${limit}，存下去會打不開，所以沒有寫入檔案。\n改動還在分頁裡。把圖片換小一點或刪掉一些，再存一次。`,
	copyKeptBody: (name, at) => [
		`「${name}」上次留下的未存改動讀不回來（副本損壞、太大，或記憶體不足），所以沒有還原。`,
		`那份副本保留在「${at}」，之後的改動不會蓋掉它，會另外備份。`,
		"要取回內容：用電腦的檔案管理員找到它（設定資料夾是隱藏的），複製一份到 vault 裡打開；打不開時它是 zip 檔，解壓縮可取出圖片和 deck.json 裡的文字。不需要了再自行刪除。",
	],
	copyStuckBody: (name, at) => [
		`「${name}」上次留下的未存改動讀不回來，也沒辦法移到別處保留。`,
		`為了不蓋掉它（「${at}」），這個分頁暫時不做工作副本：有改動請馬上按 Cmd/Ctrl+S 存檔。`,
		"請把那個檔案複製到安全的地方；它是 zip 檔，裡面有圖片和 deck.json。",
	],
	restoreBody: (name, when, stale) => [
		`「${name}」有沒存檔的改動（留在 ${when}）。`,
		"要還原嗎？還原後內容會標成未存檔，按 Cmd/Ctrl+S 才會寫進檔案。選「不還原」會刪掉這份副本，這些改動就找不回來了。",
		...(stale ? ["注意：檔案在那之後被改過。還原的是在舊內容上做的改動，存檔時會先問你，才會蓋掉較新的內容。"] : []),
	],
	restoreYes: "還原",
	restoreNo: "不還原",
	overwriteBody: (name) => [`「${name}」在這裡上次讀取或存檔之後，被別的程式改過。`, "現在存檔，會用這個分頁的內容取代檔案目前的內容。要取代嗎？"],
	overwriteYes: "取代並存檔",
	externalBody: (name) => [
		`「${name}」在這個分頁以外被改過，而分頁裡有還沒存檔的改動。`,
		"要保留你的版本（存檔時才會取代磁碟上的檔案），還是載入磁碟版本、放棄未存的改動？",
	],
	externalKeep: "保留我的版本",
	externalLoad: "載入磁碟版本",
	leaveBody: (name) => [`「${name}」有還沒存檔的改動。`, "關閉之前要先存檔嗎？"],
	leaveSave: "存檔",
	leaveDiscard: "不存",
	leftoverMissingBody: (path, when) => [
		`「${path}」已經不存在，但留著它沒存檔的改動（留在 ${when}）。`,
		"要把改動另存成新檔，還是刪掉這份副本？",
		"選「刪掉副本」會刪掉這份副本，這些改動就找不回來了。",
	],
	leftoverVideosBody: (path, when) => [
		`外掛替「${path}」留了一份副本（留在 ${when}），但那裡現在沒有簡報檔。`,
		"副本裡沒有未存的改動。留著它，是因為存檔時有影片讀不出來，沒有存進檔案。",
		"要把整份簡報連同影片另存成新檔，還是刪掉這份副本？",
		"選「刪掉副本」會刪掉這份副本，這些影片可能就找不回來了。",
	],
	leftoverStaleBody: (path, when) => [
		`「${path}」有沒存檔的改動（留在 ${when}），之後這份簡報一直沒再打開過。`,
		"要現在打開嗎？打開後會再問你要不要還原改動。",
		"選「刪掉副本」會刪掉這份副本，這些改動就找不回來了。簡報檔本身不受影響。",
	],
	leftoverTooBigBody: (path, when) => [
		`「${path}」已經不存在，但留著它沒存檔的改動（留在 ${when}）。`,
		"改動太大，直接另存成新檔會打不開。",
		`要取回：在原本的位置「${path}」放回一份簡報（改過名就改回來，刪掉了就複製任一份簡報過去），打開後選「還原」，把圖片換小再存檔。`,
		"選「刪掉副本」會刪掉這份副本，這些改動就找不回來了。",
	],
	leftoverRecover: "另存成新檔",
	leftoverOpen: "開啟",
	leftoverDiscard: "刪掉副本",
	leftoverLater: "稍後",
	leftoverRecovered: (path) => `已把留著的改動另存成「${path}」${topLevel(path, "（庫的最上層）")}。`,
	leftoverUnreadable: (path, at) => `「${path}」留下的未存副本讀不出來，已略過。${at ? `副本沒有刪除：「${at}」。` : ""}`,
	copyKeptOnRename: (path, at) => `以「${path}」這個名稱留下的一份未存副本已損壞，改名時移到別處保留。副本沒有刪除：「${at}」。`,
	exportCommand: "匯出為 PowerPoint",
	presentCommand: "放映",
	newDeckCommand: "新增簡報",
	newDeckFailed: (why) => `無法新增簡報：${why}`,
	newDeckNotOpened: (path, why) => `已新增「${path}」，但打不開：${why}`,
	takenOver: "DeckJSON 現在負責開啟與嵌入 .deck 檔，原本是另一個外掛在處理。停用本外掛時會還給對方。",
	exported: (path, d, links = 0) => {
		const parts = [
			d.charts ? `圖表退成圖片 ${d.charts} 處` : "",
			d.equations ? `方程式變成文字 ${d.equations} 處` : "",
			d.videos ? `本機影片只匯出封面 ${d.videos} 處` : "",
			d.unknown ? `未知元素沒有匯出 ${d.unknown} 處` : "",
		].filter((p) => p !== "");
		return `已匯出到「${path}」${topLevel(path, "（庫的最上層）")}${degradedLine(parts, "注意：", "；")}${links ? `\n指向別台電腦的檔案或使用特殊協定的連結：${String(links)} 個（照原樣匯出）` : ""}`;
	},
	exportFailed: (name, why) => `無法匯出「${name}」：${why}`,
	exportBusy: "正在匯出，請稍候",
	nothingToExport: "這個分頁沒有可以匯出的簡報",
};

export function dialogStringsFor(lang: string): DialogStrings {
	return lang.toLowerCase().startsWith("zh") ? ZH : EN;
}
