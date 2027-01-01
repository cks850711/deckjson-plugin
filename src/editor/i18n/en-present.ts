/* English text of the slide show (P01): its button, the page after the last slide, and why a link did not open
 * (P03). */
import type { LanguagePack } from "../i18n";

export const EN_PRESENT: LanguagePack = {
	"放映": "Slide show",
	"放映：從這一頁開始全螢幕放映。方向鍵、空白鍵或點一下換頁，Esc 離開": "Slide show: shows the slides full screen, starting with this one. Arrow keys, Space or a click change slides, Esc exits",
	"沒有開始放映：有一格輸入的內容不能用，請先改好": "The slide show did not start: a field holds something that cannot be used. Correct it first.",
	"沒有開始放映：圖表的 option JSON 還不能套用（{0}）。請先改好，或關掉「編輯圖表」視窗放棄修改": "The slide show did not start: the option JSON of the chart cannot be applied yet ({0}). Correct it first, or close the Edit chart window to discard it.",
	"放映結束，按任意鍵離開": "End of slide show. Press any key to exit.",
	"簡報裡沒有第 {0} 頁，這個連結打不開": "This link can't be opened: the deck has no slide {0}",
	"放映時不會打開電腦上的檔案或資料夾：{0}": "The slide show doesn't open files or folders on this computer: {0}",
	"放映時不會開啟其他程式：{0}": "The slide show doesn't open other programs: {0}",
	"網址開頭少了 https://，打不開：{0}": "This address can't be opened without https:// at the start: {0}",
	"打不開這個網址：{0}": "This address couldn't be opened: {0}",
};
