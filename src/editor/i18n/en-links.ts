/* English text of the link reminders (S09): the bar under the canvas, the mark beside the link field and the notice of a paste. */
import type { LanguagePack } from "../i18n";

export const EN_LINKS: LanguagePack = {
	"⚠ 有連結要留意：{0}": "⚠ Links to check: {0}",
	"指向別台電腦的檔案 {0} 個": "{0} to a file on another computer",
	"使用特殊協定 {0} 個": "{0} with an unusual protocol",
	"打開時已移除（不安全）{0} 個": "{0} removed on opening as unsafe",
	"；": "; ",
	"⚠ 連結 {0}": "⚠ {0} links",
	"⚠ 連結 {0}\u0004one": "⚠ {0} link",
	"查看": "View",
	"移除這 {0} 個": "Remove these {0}",
	"移除這 {0} 個\u0004one": "Remove this one",
	"略過": "Dismiss",
	"移除": "Remove",
	"已移除": "Removed",
	"指向別台電腦的檔案：Windows 開啟時可能自動送出登入資訊。使用特殊協定：點下去會交給系統裡對應的程式。這些連結照原樣保留與匯出，可以在這裡查看或移除。已移除的是 javascript:、vbscript:、data: 開頭的位址。":
		"A link to a file on another computer: Windows may send sign-in details on its own when it is opened. An unusual protocol: the system hands the link to the program registered for it. These links are kept and exported as they are; view or remove them here. Removed ones began with javascript:, vbscript: or data:.",
	"指向別台電腦上的檔案：Windows 開啟時可能自動送出登入資訊，換一台電腦也多半打不開。連結照原樣保留與匯出。":
		"Points to a file on another computer: Windows may send sign-in details on its own when it is opened, and it will mostly not open on another machine. The link is kept and exported as it is.",
	"使用特殊協定：點下去會交給系統裡對應的程式處理，只在裝了該程式的電腦上有用。連結照原樣保留與匯出。":
		"Uses an unusual protocol: the system hands it to the program registered for it, so it only works where that program is installed. The link is kept and exported as it is.",
	"貼上的內容帶有指向別台電腦的檔案或使用特殊協定的連結：{0} 個，已照原樣保留。":
		"Pasted content carries links to a file on another computer or with an unusual protocol: {0}. They were kept as they are.",
};
