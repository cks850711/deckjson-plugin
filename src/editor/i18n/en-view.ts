/* English text of the bar under the canvas: the Fit page button (K57) and the hint for text that does not
 * fit its box (K56); and of the slide sorter (K94). */
import type { LanguagePack } from "../i18n";

export const EN_VIEW: LanguagePack = {
	"光桌": "Slide sorter",
	"光桌：把全部頁面攤開來看，拖曳換順序，雙擊打開那一頁": "Slide sorter: see all slides at once, drag them into another order, double-click one to open it",
	"{0} 頁": "{0} slides",
	/* beside the pointer, behind the name of the section that is dragged (G02) */
	"・{0} 頁": " · {0} slides",
	"・{0} 頁\u0004one": " · {0} slide",
	"拖曳可搬動整章，點一下選取整章的頁": "Drag to move the whole section, click to select its slides",
	/* the menu of the right button there (G03) */
	"頁面的指令": "Commands for the slides",
	"章節的指令": "Commands for the section",
	"不放映\u0004menu": "Hide in slide show",
	"恢復放映": "Show in slide show",
	"不放映這 {0} 頁": "Hide these {0} slides in slide show",
	"恢復放映這 {0} 頁": "Show these {0} slides in slide show",
	"從這頁開始新章節": "Start a new section here",
	"從這頁開始新章節（一次只能選一頁）": "Start a new section here (select one slide only)",
	"取消這個章節": "Remove this section",
	"重新命名": "Rename",
	"不放映這一章": "Hide this section in slide show",
	"恢復放映這一章": "Show this section in slide show",
	"回到投影片": "Back to slide",
	"回到投影片，打開框起來的那一頁（Enter 或 Esc）": "Back to slide: opens the slide with the frame (Enter or Esc)",
	"圖形編輯器開著時不能用，請先按「確定」或「取消」": "Not while the shape editor is open: press OK or Cancel there first",
	"整頁": "Fit page",
	"整頁：整張投影片都看得到，最大 100%": "Fit page: the whole slide is in view, up to 100%",
	"適寬：投影片寬度填滿畫布，上下可能要捲動": "Fit width: the slide fills the canvas from side to side; you may have to scroll up and down",
	"適高：投影片高度填滿畫布，左右可能要捲動": "Fit height: the slide fills the canvas from top to bottom; you may have to scroll sideways",
	/* the notes of the bar (K67) */
	"提醒": "Notes",
	"收起提醒": "Close the notes",
	"展開看全部提醒，會蓋在畫布下緣，不會擠到畫布": "Show all notes in full, over the bottom of the canvas",
	"ℹ 文字超框 {0}": "ℹ {0} overflows",
	"ℹ 文字超框 {0}\u0004one": "ℹ {0} overflow",
	"ℹ 母版超框 {0}": "ℹ {0} master overflows",
	"ℹ 母版超框 {0}\u0004one": "ℹ {0} master overflow",
	"ℹ 本頁 {0} 處文字超出外框": "ℹ Overflowing text on this slide: {0}",
	"ℹ 母版 {0} 處文字超出外框": "ℹ Overflowing text on the master: {0}",
	"只算這一頁（編輯母版時只算母版）裡畫著紅色虛線框的文字框。按一下跳到下一個；放大外框、縮小字級或刪一些字就會消失。只是提醒，不改也能匯出。":
		"Counts the text boxes with a red dashed frame on this slide only (on the master while you edit it). Click to go to the next one; a bigger box, a smaller size or less text clears it. This is only a hint; you can export without changing anything.",
	/* the labels of the two rows of alignment buttons (K61) */
	"水平": "Horiz.",
	"垂直": "Vert.",
	/* the panel of a selection: opacities that differ, duplicate and delete (K99) */
	"不同": "Mixed",
	"複製一份": "Duplicate",
	"在旁邊放一份並選取（Cmd/Ctrl+D）": "Put a copy beside it and select the copy (Cmd/Ctrl+D)",
	"刪除選取的物件（Delete）": "Delete the selected objects (Delete)",
};
