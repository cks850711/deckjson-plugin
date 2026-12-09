/* English text of "convert to editable points" (K33). Where the reference has the string, it is the reference's. */
import type { LanguagePack } from "../i18n";

export const EN_CONVERT: LanguagePack = {
	"把「{0}」轉成自訂幾何後：": "After converting “{0}” to a custom geometry:",
	"• 黃色調整點會消失（自訂幾何在 PowerPoint 內沒有黃點）": "• The yellow adjust handles go away (a custom geometry has none in PowerPoint)",
	"• 換不回內建形狀（同 PowerPoint 的「編輯端點」，單向）": "• It cannot go back to a built-in shape (like PowerPoint's “Edit Points”, one-way)",
	"• 這個形狀的各部分原本填色／外框設定不同，轉換後會變成同一種填色（外觀會變）": "• The parts of this shape have different fill/outline settings; after converting they all share one fill (the look changes)",
	"• 這個形狀轉換後中間會多出鏤空（內建形狀與自訂幾何的填充規則不同，PowerPoint 上也會是鏤空的）": "• This shape will get hollow areas after converting (built-in shapes and custom geometries use different fill rules; PowerPoint will show the holes too)",
	"要繼續嗎？": "Continue?",
	"這個形狀沒有可轉換的幾何定義。": "This shape has no geometry definition to convert.",
};
