/* The toolbar: undo, redo and save (history-buttons.ts), then the insert buttons. Later items add their
 * own buttons here; `data-role` names are the ones in the comparison harness's table. */
import { insertChart, insertTable, insertText } from "./actions";
import { buildHistoryButtons } from "./history-buttons";
import { pickImage } from "./images";
import { h } from "./dom";
import { openDeckSettings } from "./deck-settings";
import { toggleGallery } from "./gallery";
import { toggleLayers } from "./layers";
import { openHelp } from "./help/panel";
import { openJsonView } from "./json-view";
import { openSnapshot } from "./snapshot";
import { holdTyped, present } from "./present";
import { openVideo } from "./video";
import type { EditorInstance } from "./instance";

export function buildToolbar(ed: EditorInstance): void {
	buildHistoryButtons(ed);
	const buttons: [role: string, label: string, run: () => void, tip?: string][] = [
		["add-text", "插入文字", () => insertText(ed)],
		["add-table", "插入表格", () => insertTable(ed)],
		["add-image", "插入圖片", () => void pickImage(ed)],
		["add-shape", "插入形狀", () => toggleGallery(ed)],
		["add-chart", "插入圖表", () => insertChart(ed)],
		["add-video", "插入影片", () => openVideo(ed), "插入影片：YouTube 連結（匯出為 PPT 原生線上影片）或本機影片（只取一張封面，匯出後在 PPT 換成真影片）"],
		["deck-open", "全簡報設定", () => openDeckSettings(ed), "全簡報設定：投影片尺寸、字體、語言、頁碼與日期、預留區、母版與環境設定檔"],
		["layers-toggle", "圖層", () => toggleLayers(ed)],
		["json-open", "JSON", () => openJsonView(ed)],
		["snap-open", "快照", () => openSnapshot(ed), "快照匯出 PNG／JPG"],
		["present-open", "放映", () => void present(ed), "放映：從這一頁開始全螢幕放映。方向鍵、空白鍵或點一下換頁，Esc 離開"],
		["help-open", "說明", () => openHelp(ed), "使用說明"],
	];
	for (const [role, label, run, tip] of buttons) {
		const text = ed.t(label);
		const b = h(ed.doc, "button", { cls: "dje-tb", role, text, attrs: { title: tip ? ed.t(tip) : text, type: "button" } });
		if (role === "present-open") {
			b.prepend(h(ed.doc, "span", { cls: "dje-sign dje-present-sign", text: "\u25B6\uFE0E", attrs: { "aria-hidden": "true" } }));
			holdTyped(ed, b);
		}
		ed.listen(b, "click", run);
		ed.layout.toolbar.appendChild(b);
	}
}
