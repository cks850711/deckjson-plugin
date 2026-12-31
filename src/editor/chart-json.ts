/* The option JSON page of the chart window (C01): the chart's option as text, "Apply" and "OK" to
 * write it, the list of maps the deck has, and importing a map file. The text is outside content
 * (core chart-text.ts): it is parsed, held to limits, and repaired the way opening a deck repairs it
 * before anything is written, so a refused text leaves the deck, the undo history and the page as they
 * were. A write is one undo step. The window is never closed by a failed write. */
import type { NormalizeReport } from "../core/model/chart";
import { nativeChartOk } from "../core/model/chart";
import { ChartTextError, parseMapText, parseOptionText, settleOption, type ChartTextCode } from "../core/model/chart-text";
import { setOwn, type Rec } from "../core/model/util";
import { h } from "./dom";
import type { EditorInstance } from "./instance";
import { chartTarget, chartUis, type ChartUi } from "./chart-state";

const MAP_NAME_MAX = 40;

const REASONS: Readonly<Record<ChartTextCode, string>> = {
	notObject: 'option 要是物件，例如 {"series": [ … ]}',
	badSeries: "series 要是清單或物件，清單裡的每一項也要是物件",
	tooLarge: "內容太大，沒有套用",
	tooDeep: "層次太深，沒有套用",
	notGeo: '不是 GeoJSON：頂層要有 type:"FeatureCollection"（含 features 陣列）或 "GeometryCollection"',
};

/** The reason a refused text gives, in the editor's language; a syntax error is the engine's own words. */
const reason = (ed: EditorInstance, err: unknown): string => (err instanceof ChartTextError ? ed.t(REASONS[err.code]) : err instanceof Error ? err.message : String(err));

/** What the page is made of: the page itself, its text box and the line that lists the maps. */
export function buildJsonPage(ed: EditorInstance): { page: HTMLElement; area: HTMLTextAreaElement; maps: HTMLElement } {
	const d = ed.doc;
	const area = h(d, "textarea", { cls: "dje-json-area dje-chart-area", role: "chart-area", attrs: { spellcheck: "false", "aria-label": "option JSON" } });
	const importBtn = h(d, "button", { cls: "dje-json-btn", role: "chart-map-import", text: ed.t("匯入地圖 GeoJSON…"), attrs: { type: "button" } });
	const maps = h(d, "div", { cls: "dje-json-note", role: "chart-map-list" });
	const note = h(d, "div", { cls: "dje-json-note", text: ed.t("貼上 ECharts option 的 JSON（不支援函式）。數字用「資料」分頁改、外觀用「視覺編輯」分頁改；那兩頁放不下的在這裡改。地圖：series 寫 {\"type\":\"map\",\"map\":\"名稱\"}，幾何資料用上面的鈕匯入，存在這份簡報的 maps 欄位。") });
	const page = h(d, "div", { cls: "dje-chart-json", attrs: { hidden: "" } }, [area, h(d, "div", { cls: "dje-chart-maprow" }, [importBtn]), maps, note]);
	return { page, area, maps };
}

/* KB of a map, kept per map object: a map is megabytes and the list is written again at every draw. */
const SIZES = new WeakMap<object, number>();
const kbOf = (g: unknown): number => {
	if (typeof g !== "object" || g === null) return 0;
	let n = SIZES.get(g);
	if (n === undefined) SIZES.set(g, (n = Math.round(JSON.stringify(g).length / 1024)));
	return n;
};

/** Writes the line that lists the maps of the deck, with their sizes. */
export function writeMapList(ed: EditorInstance, ui: ChartUi): void {
	const m = ed.deck.maps ?? {};
	const names = Object.keys(m);
	ui.maps.textContent = names.length ? ed.t("已有地圖：{0}", names.map((k) => k + ed.t("（{0}KB）", kbOf(m[k]))).join(ed.t("、"))) : ed.t("尚無地圖資料");
}

/** Reads the option of the chart the window is for into the text box, and the maps into the list. */
export function readJsonPage(ed: EditorInstance, ui: ChartUi): void {
	const el = chartTarget(ed, ui);
	/* The default value is what was read or applied last: another value was typed by the person. */
	if (el) ui.area.value = ui.area.defaultValue = JSON.stringify(el.option, null, 1);
	writeMapList(ed, ui);
}

/** What was found when an option was written, as the one message that tells it; null when there is nothing to tell. */
function issues(ed: EditorInstance, r: NormalizeReport): string | null {
	const msg: string[] = [];
	if (r.colorFixed) msg.push(ed.t("已自動補上 # 的圖表顏色：{0} 處。\n（chart.option 是原生 ECharts 規格，顏色必須帶 #；deck 其餘欄位相反，一律裸碼。）", r.colorFixed));
	if (r.colorBad.length) msg.push(ed.t("以下圖表顏色無法辨識，已原樣保留——畫布上該處可能不顯示，或沿用前一個元素的顏色：\n{0}", r.colorBad.join("\n")));
	if (r.mapMissing.length) msg.push(ed.t("以下地圖沒有幾何資料，圖表會是空白：{0}\n請在圖表的「option JSON」分頁按「匯入地圖 GeoJSON」補上，名稱要與 series.map 相同。", r.mapMissing.join(ed.t("、"))));
	if (r.mapNameBad.length) msg.push(ed.t("以下地圖區域名稱在 GeoJSON 內找不到，該區會維持底色：\n{0}\n（名稱要與 GeoJSON 的 properties.name 逐字相同。）", r.mapNameBad.join(ed.t("、"))));
	return msg.length ? msg.join("\n\n") : null;
}

function colorCheck(ed: EditorInstance): ((v: string) => boolean) | undefined {
	const css = (ed.win as { CSS?: { supports(property: string, value: string): boolean } }).CSS;
	return css && typeof css.supports === "function" ? (v) => css.supports("color", v) : undefined;
}

/** "Apply": writes the text into the chart's option and draws again; the window and the text stay as they are.
 *  False when the text is refused (the person is told why, in `refused`, and nothing is written) or the chart is gone. */
export function applyJson(ed: EditorInstance, ui: ChartUi, refused = "option JSON 解析失敗：{0}"): boolean {
	const el = chartTarget(ed, ui);
	if (!el || ui.tab !== "json") return false;
	let option: Rec;
	try {
		option = parseOptionText(ui.area.value);
	} catch (err) {
		ed.services.notify?.(ed.t(refused, reason(ed, err)));
		return false;
	}
	const report = settleOption(option, ed.deck.maps ?? null, colorCheck(ed));
	ed.commitUndo();
	el.option = option;
	if (el.native && !nativeChartOk(option)) delete el.native;
	ui.area.defaultValue = ui.area.value;
	void ed.render();
	const told = issues(ed, report);
	if (told) ed.services.notify?.(told);
	return true;
}

/** Applies what is typed on the page and not applied yet, before a slide show (P01) covers the window or changes the
 *  page, which closes it. Also when the slide sorter has the window out of sight. False when the text is refused. */
export function applyTyped(ed: EditorInstance): boolean {
	const ui = chartUis.get(ed);
	if (!ui || ui.tab !== "json" || !chartTarget(ed, ui) || ui.area.value === ui.area.defaultValue) return true;
	return applyJson(ed, ui, "沒有開始放映：圖表的 option JSON 還不能套用（{0}）。請先改好，或關掉「編輯圖表」視窗放棄修改");
}

/** "Import map": the person picks a GeoJSON file and names the map; it goes into the deck's maps as one undo step. */
export async function importMap(ed: EditorInstance, ui: ChartUi): Promise<void> {
	let file: File | null;
	try {
		file = (await ed.services.pickFile?.(".json,.geojson,application/json")) ?? null;
	} catch {
		return;
	}
	if (!file) return;
	let geo: Rec;
	try {
		geo = parseMapText(await file.text());
	} catch (err) {
		ed.services.notify?.(ed.t("GeoJSON 載入失敗：{0}", reason(ed, err)));
		return;
	}
	const def = file.name.replace(/\.(geo)?json$/i, "").slice(0, MAP_NAME_MAX);
	const answer = (await ed.services.prompt?.(ed.t("地圖名稱（series.map 要填的就是這個字串）："), def)) ?? "";
	const name = answer.trim().slice(0, MAP_NAME_MAX);
	if (!name || ui.modal.hidden) return;
	ed.commitUndo();
	const next: Rec = {};
	for (const [k, v] of Object.entries(ed.deck.maps ?? {})) setOwn(next, k, v);
	setOwn(next, name, geo);
	ed.deck.maps = next;
	void ed.render();
	writeMapList(ed, ui);
	ed.services.notify?.(ed.t('已載入地圖「{0}」（{1}KB）。\n在 option 內寫 series:[{"type":"map","map":"{0}", …}] 即可使用。\n地圖資料會存進這份簡報的 maps 欄位，換一台電腦開也在。', name, kbOf(geo)));
}
