/* The English texts of the chart window's option JSON page (C01): the page, what is told when an option
 * is written and when a map is loaded. */
import type { LanguagePack } from "../i18n";

export const EN_CHART_JSON: LanguagePack = {
	"寫入並重繪，面板留著繼續改": "Write it and draw again; the window stays open",
	"匯入地圖 GeoJSON…": "Import map GeoJSON…",
	"貼上 ECharts option 的 JSON（不支援函式）。數字用「資料」分頁改、外觀用「視覺編輯」分頁改；那兩頁放不下的在這裡改。地圖：series 寫 {\"type\":\"map\",\"map\":\"名稱\"}，幾何資料用上面的鈕匯入，存在這份簡報的 maps 欄位。":
		"Paste the JSON of an ECharts option (functions are not supported). Change numbers on the Data tab and the look on the Visual edit tab; what does not fit there is changed here. Maps: write {\"type\":\"map\",\"map\":\"name\"} in a series and import the geometry with the button above; it is kept in the deck's maps field.",
	"已有地圖：{0}": "Maps in this deck: {0}",
	"（{0}KB）": " ({0} KB)",
	"尚無地圖資料": "No map data yet",
	"option JSON 解析失敗：{0}": "The option JSON could not be read: {0}",
	'option 要是物件，例如 {"series": [ … ]}': 'The option has to be an object, for example {"series": [ … ]}',
	"series 要是清單或物件，清單裡的每一項也要是物件": "series has to be a list or an object, and every item of a list has to be an object",
	"層次太深，沒有套用": "Nested too deeply; nothing was applied",
	'不是 GeoJSON：頂層要有 type:"FeatureCollection"（含 features 陣列）或 "GeometryCollection"': 'Not GeoJSON: the top level needs type:"FeatureCollection" (with a features list) or "GeometryCollection"',
	"GeoJSON 載入失敗：{0}": "Could not load the GeoJSON: {0}",
	"地圖名稱（series.map 要填的就是這個字串）：": "Map name (this is the string series.map has to use):",
	"已自動補上 # 的圖表顏色：{0} 處。\n（chart.option 是原生 ECharts 規格，顏色必須帶 #；deck 其餘欄位相反，一律裸碼。）": "Added the missing # to chart colors: {0}.\n(chart.option is the native ECharts format and its colors need the #; the rest of the deck is the other way round and writes bare hex.)",
	"以下圖表顏色無法辨識，已原樣保留——畫布上該處可能不顯示，或沿用前一個元素的顏色：\n{0}": "These chart colors are not recognized and were kept as they are; that spot may not show on the canvas, or may take the previous element's color:\n{0}",
	"以下地圖沒有幾何資料，圖表會是空白：{0}\n請在圖表的「option JSON」分頁按「匯入地圖 GeoJSON」補上，名稱要與 series.map 相同。": "These maps have no geometry, so the chart will be blank: {0}\nOn the chart's option JSON tab, press Import map GeoJSON and add it, with the same name as series.map.",
	"以下地圖區域名稱在 GeoJSON 內找不到，該區會維持底色：\n{0}\n（名稱要與 GeoJSON 的 properties.name 逐字相同。）": "These region names are not in the GeoJSON, so those regions keep the base color:\n{0}\n(The names have to match the GeoJSON properties.name letter for letter.)",
	'已載入地圖「{0}」（{1}KB）。\n在 option 內寫 series:[{"type":"map","map":"{0}", …}] 即可使用。\n地圖資料會存進這份簡報的 maps 欄位，換一台電腦開也在。': 'Loaded the map "{0}" ({1} KB).\nWrite series:[{"type":"map","map":"{0}", …}] in the option to use it.\nThe map data is saved in this deck\'s maps field, so it is there on another computer too.',
};
