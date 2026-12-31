/* The content tab of a chart's panel (C02): the button that opens the chart window, the "export as
 * native chart" tick (a flag on the same element, so the option is untouched and switching loses
 * nothing), a note on what the export will be and the settings a native chart loses (X20). The tick is
 * off and disabled for a chart that cannot be exported natively. */
import { nativeChartOk, seriesList } from "../core/model/chart";
import { radarRefusal, type RadarRefusal } from "../core/model/chart-radar";
import type { ChartElement } from "../core/model/types";
import { isObj, own } from "../core/model/util";
import { lossList } from "./chart-losses";
import { openChart } from "./chart-modal";
import type { EditorInstance } from "./instance";
import { mutate } from "./props-layout";
import { panelTarget } from "./props-tabs";
import { button, checkField, row, unit, type Builder } from "./props-widgets";

const asChart = (el: { type: unknown }): ChartElement => el as ChartElement;

/** What keeps a radar chart from being a native one, and what to do about it. */
const RADAR_NOTES: Readonly<Partial<Record<RadarRefusal, string>>> = {
	radarScale: "這張圖走 PNG，因為 PowerPoint 的雷達圖全部項目只能共用一組最大值和最小值，這張圖各項目不同或沒有設定。到「編輯圖表」的「視覺編輯」設定全部共用的最大值，就能匯出為原生圖表。",
	radarAngle: "這張圖走 PNG，因為 PowerPoint 的雷達圖一定有一個項目在正上方，這張圖轉了別的角度。",
	radarOther: "這張圖走 PNG，因為 PowerPoint 的雷達圖只能有一個雷達、一組資料，這張圖不是這樣。",
};
const radarReason = (option: unknown): RadarRefusal | null => {
	if (!isObj(option)) return null;
	const ss = seriesList(option.series).filter(isObj);
	return ss.length && ss.every((s) => s.type === "radar") ? radarRefusal(option, ss) : null;
};

function noteText(ed: EditorInstance, el: ChartElement): string {
	if (!nativeChartOk(el.option)) return ed.t(own(RADAR_NOTES, radarReason(el.option)) ?? "這張圖走 PNG，因為面板無法把它對應成 PowerPoint 的原生圖表。");
	return ed.t(el.native ? "匯出為原生圖表，在 PowerPoint 裡可以改資料；外觀由 PowerPoint 排版，與畫布不會完全一致。" : "目前以 3 倍解析度 PNG 匯出（外觀與畫布一致，PPT 內不可改資料）。可勾選改為原生圖表。");
}

export function chartRows(b: Builder): HTMLElement[] {
	const open = button(b, { role: "chart-edit", title: "開啟圖表視窗：改資料、圖種、標題、座標軸、顏色等", text: b.ed.t("編輯圖表") });
	const native = checkField(b, "chart-native", "匯出為原生圖表", (_s, el) => !!asChart(el).native && nativeChartOk(asChart(el).option));
	const box = native.querySelector("input");
	const note = unit(b, "");
	const losses = lossList(b.ed);
	b.syncs.push((_s, el) => {
		if (box) box.disabled = !nativeChartOk(asChart(el).option);
		note.textContent = noteText(b.ed, asChart(el));
		losses.sync(asChart(el));
	});
	native.title = b.ed.t("在 PPT 內可「編輯資料」、跟隨目標母版；外觀由 PowerPoint 排版，與畫布不會完全一致");
	return [row(b, null, open), row(b, null, native), row(b, null, note), losses.node];
}

/** What the chart tab's button does; false for any other role. */
export function chartPressed(ed: EditorInstance, role: string): boolean {
	if (role !== "chart-edit") return false;
	const el = panelTarget(ed);
	if (el?.type === "chart") openChart(ed, el);
	return true;
}

/** The tick was changed: the flag is set or removed as one undo step. */
function nativeChanged(ed: EditorInstance, node: HTMLInputElement | HTMLSelectElement): void {
	const on = (node as HTMLInputElement).checked;
	mutate(ed, (e) => {
		if (on) asChart(e).native = true;
		else delete asChart(e).native;
	});
}

export const CHART_CHANGES: ReadonlyMap<string, (ed: EditorInstance, node: HTMLInputElement | HTMLSelectElement) => void> = new Map([["chart-native", nativeChanged]]);
