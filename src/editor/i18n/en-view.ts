/* English text of the bar under the canvas: the Fit page button (K57) and the hint for text that does not
 * fit its box (K56). */
import type { LanguagePack } from "../i18n";

export const EN_VIEW: LanguagePack = {
	"整頁": "Fit page",
	"縮放至看得到整張投影片": "Zoom to show the whole slide",
	"ℹ 本頁 {0} 處文字超出外框": "ℹ Overflowing text on this slide: {0}",
	"ℹ 母版 {0} 處文字超出外框": "ℹ Overflowing text on the master: {0}",
	"只算這一頁（編輯母版時只算母版）裡畫著紅色虛線框的文字框。按一下跳到下一個；放大外框、縮小字級或刪一些字就會消失。只是提醒，不改也能匯出。":
		"Counts the text boxes with a red dashed frame on this slide only (on the master while you edit it). Click to go to the next one; a bigger box, a smaller size or less text clears it. This is only a hint; you can export without changing anything.",
	/* the labels of the two rows of alignment buttons (K61) */
	"水平": "Horiz.",
	"垂直": "Vert.",
};
