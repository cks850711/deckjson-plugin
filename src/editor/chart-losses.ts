/* The settings a native chart will not keep, as a list below the note of the chart's panel (X20). */
import type { LossCode } from "../core/export/chart-losses";
import { exportLabelsFor } from "../core/export/labels";
import { nativeMap } from "../core/export/native-chart";
import type { ChartElement } from "../core/model/types";
import { h } from "./dom";
import type { EditorInstance } from "./instance";

/** What a person calls each of them. Codes with the same words make one line. */
const WORDS: Readonly<Record<LossCode, string>> = {
	markLine: "標示線、標示區域與標示點",
	labelFormatter: "資料標籤的自訂文字",
	labelPosition: "部分資料標籤的位置",
	labelOutside: "放在堆疊長條外側的標籤（會移到長條內）",
	pieLabel: "扇形標籤的自訂文字",
	pointColor: "單一長條或資料點自己的顏色",
	lineItemColor: "線和資料點各自的顏色",
	gradient: "漸層填色",
	colorForm: "半透明的顏色，以及特殊寫法的顏色",
	palette: "整張圖的配色",
	barRadius: "長條、扇形的圓角",
	barWidth: "用像素指定的長條寬度",
	barGap: "長條之間的距離",
	barBackground: "長條後面的底色",
	opacity: "長條、扇形、線或點的透明度",
	shadow: "陰影",
	roseType: "扇形不同的長度（玫瑰圖）",
	visualMap: "隨數值變化的顏色與大小",
	symbolShape: "資料點的形狀",
	symbolSize: "資料點的大小",
	lineStack: "折線的堆疊",
	lineType: "折線的虛線",
	step: "階梯狀的線",
	areaLine: "區域上緣的線（會變成整圈）",
	areaMixed: "只有部分系列填滿的區域",
	areaGap: "區域圖空白資料的缺口",
	connectNulls: "各系列不同的空白資料連法",
	secondAxis: "第二條座標軸",
	axisList: "寫成清單的座標軸裡的設定",
	axisHidden: "隱藏的座標軸",
	axisPosition: "放在上方或右側的座標軸",
	axisLineEdge: "類別軸線的位置（會移到數值小的那一端）",
	axisType: "對數與時間座標軸",
	axisFormatter: "座標軸標籤的自訂文字",
	minorTick: "次刻度",
	minorGrid: "兩條數值軸各自的副格線",
	minorGridInterval: "副格線的間隔",
	hiddenValueLabels: "只隱藏其中一條數值軸的標籤",
	titlePosition: "標題的位置（會置中）",
	subtitle: "副標題",
	legendPosition: "圖例靠左或靠右的位置",
	textSize: "整張圖的文字大小",
	graphic: "另外加上的圖形與文字",
	dataset: "用 dataset 寫的資料",
	extraData: "比類別多出來的資料",
	dataZoom: "縮放資料範圍的控制列",
	emphasis: "滑鼠移到圖上時的提示與變化",
	tooltip: "滑鼠移到圖上時的提示與變化",
	bubbleCut: "泡泡圖超出繪圖區的圓（超出的部分會被切掉）",
	radarArea: "雷達圖各圈的底色",
	radarCircle: "圓形的雷達外形（會變成多邊形）",
	radarHole: "雷達圖中間的空心",
	radarNames: "雷達圖各項目名稱自己的顏色",
	radarNumbers: "雷達圖每條軸上的數字（只留正上方那條）",
	radarPoints: "填色雷達圖的資料點",
	radarRange: "雷達圖超出範圍的數值與空白資料的位置",
};

/** More than this many are folded, so that the list does not push the rest of the panel away. */
const SHOWN = 6;

function lostWords(ed: EditorInstance, el: ChartElement): string[] {
	const map = el.native ? nativeMap(el.option, exportLabelsFor(ed.lang), el) : null;
	return map?.ok ? [...new Set(map.drop.map((code) => ed.t(WORDS[code])))] : [];
}

/** The list, and how it follows the chart. It is hidden while nothing is lost. */
export function lossList(ed: EditorInstance): { node: HTMLElement; sync: (el: ChartElement) => void } {
	const node = h(ed.doc, "div", { cls: "dje-chart-losses dje-prop-unit", role: "chart-losses" });
	let shown = "";
	const sync = (el: ChartElement): void => {
		const words = lostWords(ed, el);
		node.hidden = !words.length;
		const now = words.join("\n");
		if (now === shown) return;
		shown = now;
		const open = !!node.querySelector("details")?.open;
		const lines = words.map((text) => h(ed.doc, "div", { cls: "dje-chart-loss", role: "chart-loss", text }));
		if (words.length <= SHOWN) node.replaceChildren(h(ed.doc, "div", { text: ed.t("PowerPoint 不會保留這些設定：") }), ...lines);
		else {
			const fold = h(ed.doc, "details", {}, [h(ed.doc, "summary", { text: ed.t("PowerPoint 不會保留 {0} 項設定", words.length) }), ...lines]);
			fold.open = open;
			node.replaceChildren(fold);
		}
	};
	node.hidden = true;
	return { node, sync };
}
