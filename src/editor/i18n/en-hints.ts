/* English text of the status bar notes (K31), kept apart so en.ts stays under the line limit. */
import type { LanguagePack } from "../i18n";

export const EN_HINTS: LanguagePack = {
	"ℹ {0} 處的數字和單位可能被拆成兩行": "ℹ Numbers and units that may split across two lines: {0}",
	"　▸ {0}／{1}：{2}　（{3}/{4}）": "  ▸ {0} / {1}: {2}  ({3}/{4})",
	"第 {0} 頁": "Slide {0}",
	"「{0}」": "“{0}” ",
	"…等 {0} 處": "… {0} in all",
	"、": ", ",
	"⚠ 本機未安裝 {0}：畫布以替代字體預覽（折行位置可能不同），匯出仍寫原字體名": "⚠ Not installed on this computer: {0}. The canvas previews with a substitute font (line breaks may differ); the export still uses the original font name",
	"安裝該字體、或在「全簡報設定 → 字體」改成本機已有的字體，預覽就會與輸出一致": "Install that font, or change it to one this computer has under “Deck settings → Fonts”, and the preview will match the output",
	"換行時，「2 GHz」「2–18」這類寫法可能被拆成兩行。按一下跳到下一處。要黏在一起：空白改按 Cmd/Ctrl+Shift+空白，連字號改按 Cmd/Ctrl+Shift+連字號，範圍寫成「2 至 18」。不改也能匯出。":
		"A line break can split writings such as “2 GHz” or “2–18”. Click for the next one. To hold them together, type Cmd/Ctrl+Shift+Space for a space and Cmd/Ctrl+Shift+Hyphen for a hyphen, and write a range as “2 to 18”. You can export without changing anything.",
};
