/* The sections of the whole-deck settings dialog (K37) that read the deck: style mode, page number
 * and date, file properties, markdown shorthand, stage size, fonts with language and reserved zones.
 * They are built again from the deck after every change, so a box always shows what the deck holds
 * (a value that was clamped or refused shows the value that was kept). The master and profile
 * sections are in deck-master.ts and deck-profile.ts. */
import { STAGE_PRESETS, stagePresetOf } from "../core/model/constants";
import { FOOTER_PT, STAGE_H, STAGE_W, ZONE_POS, footerOf, type FooterKey } from "../core/model/deck-settings";
import { mdOptsOf } from "../core/model/text";
import { DATE_DEF, PAGENUM_DEF } from "../core/model/constants";
import { MAX_ZONES } from "../core/model/profile";
import { str } from "../core/model/util";
import { button, check, note, numBox, row, sec, swatchBtn, textBox, type Ctx } from "./deck-widgets";
import { setSign } from "./dom";

/** The unit or small label written next to a box. */
const unit = (c: Ctx, text: string): HTMLElement => {
	const s = c.d.createElement("span");
	s.className = "dje-prop-unit";
	s.textContent = text;
	return s;
};

export function modeSection(c: Ctx): HTMLElement {
	const select = c.d.createElement("select");
	select.dataset.role = "deck-font-mode";
	select.className = "dje-prop-size dje-prop-wide";
	for (const [value, label] of [["locked", "鎖定樣式"], ["inherit", "母版繼承"]] as const) {
		const o = c.d.createElement("option");
		o.value = value;
		o.textContent = c.t(label);
		select.appendChild(o);
	}
	select.value = c.deck.fontMode;
	const inherit = c.deck.fontMode === "inherit";
	return sec(c, "mode", "樣式模式", [
		row(c, "匯出樣式", select),
		note(c, c.t(inherit ? "母版繼承：字體改成引用主題槽，頁碼與日期寫成不帶座標的空殼。貼到別的母版時，這些都由那個母版接手。匯出的檔案單獨打開時字體會和畫布不同，因為會改用 PowerPoint 的預設字體。" : "鎖定樣式：匯出時字體名與頁碼、日期的座標都寫死，貼到哪裡都長一樣。")),
	]);
}

const FOOT = {
	pageNum: { title: "頁碼", on: "顯示頁碼", tip: "匯出為 PPT 原生頁碼欄位（放映／列印會自動更新）", skip: "封面通常不放頁碼" },
	date: { title: "日期", on: "顯示日期", tip: "匯出為 PPT 原生日期佔位符（與頁碼同一排）", skip: "封面通常不放日期" },
} as const;

const POSITIONS = [["bl", "左下"], ["bc", "中下"], ["br", "右下"]] as const;

function dateRows(c: Ctx): HTMLElement[] {
	const d = c.deck.date;
	if (!d) return [];
	const fixed = d.fmt === "fixed";
	const fmt = (v: "auto" | "fixed", text: string, tip: string) => button(c, "deck-date-fmt", text, (v === "fixed") === fixed, { "data-fmt": v }, tip);
	const rows = [row(c, null, fmt("auto", c.t("自動更新"), "開檔／放映時由 PowerPoint 重算（字樣跟著開檔那台電腦的地區設定）"), fmt("fixed", c.t("固定文字"), "寫死一段文字，例如「2026 年度報告」"))];
	if (fixed) rows.push(row(c, "內容", textBox(c, "deck-date-text", d.text ?? "", { placeholder: c.t("固定顯示的文字") })));
	return rows;
}

/** Page number and date share one set of rows; only the date has automatic or fixed text. */
export function footerSection(c: Ctx, key: FooterKey): HTMLElement {
	const f = FOOT[key];
	const cfg = footerOf(c.deck, key);
	const kids: HTMLElement[] = [row(c, null, check(c, "deck-hf-on", f.on, !!cfg, { "data-hf": key }, f.tip))];
	if (cfg) {
		const def = key === "pageNum" ? PAGENUM_DEF : DATE_DEF;
		kids.push(row(c, null, ...POSITIONS.map(([pos, label]) => button(c, "deck-hf-pos", c.t(label), cfg.pos === pos, { "data-hf-pos": `${key}:${pos}` }))));
		if (key === "date") kids.push(...dateRows(c));
		kids.push(
			row(c, "字級", numBox(c, "deck-hf-size", cfg.sizePt || def.sizePt, FOOTER_PT.min, FOOTER_PT.max, { "data-hf": key }), unit(c, "pt")),
			row(c, "文字\u0004color", swatchBtn(c, "deck-hf-color", cfg.color || def.color, { "data-hf": key })),
			row(c, null, check(c, "deck-hf-skip", "首頁不顯示", cfg.skipFirst === true, { "data-hf": key }, f.skip)),
			note(c, c.t("畫布上的{0}只是預覽，點不到也選不起來，匯出時是 PowerPoint 原生的佔位符。", c.t(f.title)) + c.t("切到「母版繼承」之後，位置與字級會改由目的端母版的頁尾決定；畫布上顯示的，是這個檔自己打開時的位置與字級（字體會改用 PowerPoint 的預設字體）。")),
		);
	}
	return sec(c, key, f.title, kids);
}

export function infoSection(c: Ctx): HTMLElement {
	const box = (key: "author" | "company" | "subject", label: string, ph?: string) =>
		row(c, label, textBox(c, "deck-info", c.deck[key] ?? "", { "data-key": key, ...(ph ? { placeholder: c.t(ph) } : {}) }, "寫入 docProps（Finder／PowerPoint「資訊」看得到）"));
	const title = row(c, "標題", textBox(c, "deck-info", str(c.deck.title), { "data-key": "title" }, "寫入 docProps（Finder／PowerPoint「資訊」看得到），也是快照的檔名"));
	return sec(c, "info", "檔案資訊", [title, box("author", "作者", "填入 pptx 檔案屬性"), box("company", "公司"), box("subject", "主旨"), note(c, c.t("留空的欄位不會寫進檔案屬性。"))]);
}

export function markdownSection(c: Ctx): HTMLElement {
	const o = mdOptsOf(c.deck);
	const syn = (key: "strike" | "mark" | "math" | "html", label: string, tip?: string) => check(c, "deck-md-syntax", label, o.syntax[key], { "data-key": key }, tip);
	return sec(c, "markdown", "Markdown 簡寫", [
		row(c, "螢光色", swatchBtn(c, "deck-md-highlight", o.highlight)),
		row(c, null, syn("strike", "~~刪除線~~"), syn("mark", "==螢光==")),
		row(c, null, syn("math", "$$方程式$$", "整段是 $$…$$ 時變成方程式（LaTeX），匯出成 PowerPoint 可編輯的方程式")),
		row(c, null, syn("html", "HTML 標籤", "<sub> 下標、<sup> 上標、<u> 底線、<mark> 螢光")),
		note(c, c.t("JSON 段落與儲存格的 \"md\" 簡寫照這裡展開：**粗體**、*斜體*、連結固定認得，上面四項可以關掉。")),
	]);
}

export function sizeSection(c: Ctx): HTMLElement {
	const { w, h: ht } = c.deck.stage;
	const pre = stagePresetOf(w, ht);
	const presets = STAGE_PRESETS.map((p) => button(c, "deck-size-preset", p.key.replace("x", ":"), pre?.key === p.key, { "data-preset": p.key.replace("x", ":") }));
	const cm = c.t("{0} × {1} cm", (w / 96 * 2.54).toFixed(2), (ht / 96 * 2.54).toFixed(2));
	const kind = pre ? c.t("（標準 {0}）", pre.key.replace("x", ":")) : c.t("（自訂比例，匯出的 sldSz 不標準型別名）");
	return sec(c, "size", "投影片尺寸", [
		row(c, null, ...presets),
		row(c, "寬", numBox(c, "deck-stage-w", w, STAGE_W.min, STAGE_W.max, { step: "16" }), unit(c, "px")),
		row(c, "高", numBox(c, "deck-stage-h", ht, STAGE_H.min, STAGE_H.max, { step: "16" }), unit(c, "px")),
		note(c, cm + kind + c.t("。改尺寸不會自動搬動既有元素，需自行重排。")),
	]);
}

export function fontSection(c: Ctx): HTMLElement {
	const slot = (key: "ea" | "latin" | "tableLatin", label: string, tip: string) => row(c, label, textBox(c, "deck-font", c.deck.fonts[key], { "data-slot": key }, tip));
	return sec(c, "fonts", "字體", [
		slot("ea", "中文", "中日韓文字（匯出寫 <a:ea>）。填本機已安裝的字體名，預覽才會一致；未安裝仍可匯出。"),
		slot("latin", "英數", "拉丁字母與數字（匯出寫 <a:latin>／<a:cs>）。填本機已安裝的字體名，預覽才會一致；未安裝仍可匯出。"),
		slot("tableLatin", "表格英數", "表格內的英數字體，可與正文不同。填本機已安裝的字體名，預覽才會一致；未安裝仍可匯出。"),
		row(c, "語言", textBox(c, "deck-lang", c.deck.lang, { placeholder: "zh-TW" }, "寫入每個文字 run 的 lang 屬性，決定 PowerPoint 用哪國拼字檢查／斷字規則")),
	]);
}

function zoneRows(c: Ctx): HTMLElement[] {
	const rows: HTMLElement[] = [];
	c.deck.zones.forEach((z, i) => {
		const del = button(c, "deck-zone-delete", "✕", false, { "data-index": String(i) }, "刪除此預留區");
		setSign(c.d, del, "✕");
		rows.push(row(c, null, textBox(c, "deck-zone-name", z.name, { "data-index": String(i) }, "預留區名稱"), del));
		const field = (k: "x" | "y" | "w" | "h", label: string) => [unit(c, label), numBox(c, "deck-zone-field", z[k], k === "w" || k === "h" ? 1 : ZONE_POS.min, ZONE_POS.max, { "data-zone-field": `${String(i)}:${k}`, "aria-label": label })];
		rows.push(row(c, null, ...field("x", "X"), ...field("y", "Y")), row(c, null, ...field("w", c.t("寬")), ...field("h", c.t("高"))));
	});
	return rows;
}

export function zoneSection(c: Ctx): HTMLElement {
	const add = button(c, "deck-zone-add", c.t("＋ 預留區"), false, c.deck.zones.length >= MAX_ZONES ? { disabled: "" } : {}, "新增一塊不該被內容壓到的區域（如 Logo 位、頁尾）");
	const empty = c.deck.zones.length ? "" : c.t("目前沒有預留區——若你的母版右上有 Logo、底部有頁尾，在這裡加上對應方框即可。");
	return sec(c, "zones", "預留區", [...zoneRows(c), row(c, null, add), note(c, c.t("預留區只是畫布上的輔助框與吸附參考，不寫入 pptx。") + empty)]);
}
