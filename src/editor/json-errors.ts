/* What a refused JSON text says (K38). The core refuses with a code (PageJsonError, DeckError) and the
 * words are chosen here, in the interface language. The sentences that the reference app has are
 * worded as it words them; the rest are this editor's own. A reason that is the engine's own (a JSON
 * syntax error) is passed on as the engine wrote it. */
import { DeckError, type DeckErrorCode } from "../core/model/errors";
import { PageJsonError, type PageJsonErrorCode } from "../core/model/json-assets";
import type { EditorInstance } from "./instance";

const PAGE_JSON: Readonly<Record<PageJsonErrorCode, string>> = {
	notPage: "不是有效的頁面 JSON",
	noElements: "頁面 JSON 缺 elements",
	badElement: "第 {0} 個元素不是物件",
	tooLarge: "內容太大，沒有套用",
	tooDeep: "層次太深，沒有套用",
	tooMany: "元素太多，沒有套用",
	assetMissing: "{0}佔位 @asset:{1} 在目前簡報找不到來源位元組",
	assetAmbiguous: "圖片佔位 @asset:{0} 是舊式的元素 id 佔位，而這個 id 在不同頁對應到 {1} 張不同的圖，無法判斷是哪一張。請重新取一次 JSON（新的佔位按圖片內容標記）",
	mapMissing: "地圖佔位 @map:{0} 在目前簡報找不到幾何資料",
	pageGone: "這份文字讀自的那一頁已經不在了，請按「重新讀取」",
};

const DECK: Readonly<Partial<Record<DeckErrorCode, string>>> = {
	notDeck: "不是有效的 DeckJSON（缺 pages）",
	badPage: "第 {0} 頁不是物件",
	badElement: "{0} 裡有元素不是物件",
	badParagraph: "元素 {0} 有段落不是物件",
	badRun: "元素 {0} 有文字片段不是物件",
	pageAssetRef: "頁面 {0} 的 bgImage 是資產引用「{1}」，但這份 JSON 不在容器裡。",
	videoEmbed: "影片 {0} 的 embed 不是可解析的 YouTube 網址",
	videoAssetRef: "影片 {0} 的 cover 是資產引用「{1}」，但這份 JSON 不在容器裡——從 .deck 容器裡單獨挖出來的 deck.json 要連同 assets/ 一起開，不能只貼 JSON。",
	tableShape: "表格 {0} 缺 colW/rowH/cells",
	imageData: "圖片 {0} 缺 dataUrl",
	tooLarge: "這個檔案解開後超過 {0}，沒有開啟",
};

const KIND: Readonly<Record<string, string>> = { image: "圖片", cover: "影片封面", bg: "背景圖" };

/** The reason `err` gives, in the editor's language. */
export function jsonErrorText(ed: EditorInstance, err: unknown): string {
	if (err instanceof PageJsonError) {
		const params = err.code === "assetMissing" ? [ed.t(KIND[err.params[0] ?? ""] ?? "圖片"), err.params[1] ?? ""] : err.params;
		return ed.t(PAGE_JSON[err.code], ...params);
	}
	if (err instanceof DeckError) {
		const key = DECK[err.code];
		return key ? ed.t(key, ...err.params) : err.message;
	}
	return err instanceof Error ? err.message : String(err);
}
