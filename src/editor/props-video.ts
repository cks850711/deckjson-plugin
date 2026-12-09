/* The video tab of the panel (K36): what kind of video it is, the address of a connected one (typed,
 * then Enter), the file a local one was taken from, the buttons that change the cover or grab it
 * again, and the alt text (its field and its change are the picture's, in props-recode.ts). The rows
 * depend on the kind of video, which cannot change for an element, so the panel is built per element
 * and only the texts follow it. */
import { ytEmbed } from "../core/model/normalize-media";
import type { VideoElement } from "../core/model/types";
import { durText } from "../core/render/media";
import type { EditorInstance } from "./instance";
import { mutate } from "./props-layout";
import { panelTarget } from "./props-tabs";
import { button, row, textField, unit, type Builder } from "./props-widgets";
import { pickCover, regrabVideo } from "./video";

const asVideo = (el: { type: unknown }): VideoElement => el as VideoElement;

/** The line about a local video's file: its name, length and size, and what has to be done after export. */
function fileLine(ed: EditorInstance, v: VideoElement): string {
	const dur = durText(v);
	const s = v.src;
	return [ed.t("檔案：{0}", s?.name || "—"), dur ? ed.t("（{0}）", dur) : "", s?.natW ? ed.t("，原始 {0}×{1}", s.natW, s.natH) : "", ed.t("。影片本身不在這份簡報裡——匯出後請在 PowerPoint 該頁把封面換成真影片（匯出時會列清單提醒）。")].join("");
}

export function videoRows(b: Builder, el: { type: unknown }): HTMLElement[] {
	const ed = b.ed;
	const online = asVideo(el).mode === "online";
	const out: HTMLElement[] = [row(b, null, unit(b, ed.t("模式：{0}", ed.t(online ? "YouTube 連結影片" : "本機影片（封面佔位）"))))];
	if (online) {
		out.push(row(b, "網址", textField(b, "video-embed", "PowerPoint 需要 embed 形式；貼 watch／youtu.be 也會自動轉換", "", (_s, target) => asVideo(target).embed ?? "")));
		out.push(row(b, null, unit(b, ed.t("匯出為原生線上影片：pptx 內只有封面圖，影片走外部連結，播放需要網路。"))));
	} else {
		const info = unit(b, "");
		b.syncs.push((_s, target) => {
			info.textContent = fileLine(ed, asVideo(target));
		});
		out.push(row(b, null, info));
	}
	const cover = button(b, { role: "video-cover", title: "選一張圖當封面（PNG／JPG）", text: ed.t("換封面圖") });
	out.push(row(b, null, cover, ...(online ? [] : [button(b, { role: "video-recover", title: "重新選同一個影片檔並抓一格畫面", text: ed.t("重抓封面") })])));
	out.push(row(b, "替代文字", textField(b, "media-alt", "寫入 pptx 的圖片說明（descr），螢幕閱讀器與「替代文字」窗格會讀到", "無障礙說明", (_s, target) => (asVideo(target) as { alt?: string }).alt ?? "")));
	return out;
}

/** What the video tab's buttons do; false for any other role. */
export function videoPressed(ed: EditorInstance, role: string): boolean {
	if (role !== "video-cover" && role !== "video-recover") return false;
	const el = panelTarget(ed);
	if (el?.type !== "video") return true;
	void (role === "video-cover" ? pickCover(ed, el.id) : regrabVideo(ed, el.id));
	return true;
}

/** The address field changed: written in the embed form as one undo step; one that cannot be read is
 *  told to the person and the old address goes back. Enter leaves the field, as the alt text does,
 *  so a Ctrl+Z that follows undoes the deck and not the text of the field. */
function embedChanged(ed: EditorInstance, node: HTMLInputElement | HTMLSelectElement): void {
	const embed = ytEmbed(node.value);
	const el = panelTarget(ed);
	if (el?.type !== "video") return;
	if (!embed) {
		node.value = asVideo(el).embed ?? "";
		ed.services.notify?.(ed.t("無法解析成 YouTube 影片網址。可貼 watch?v=、youtu.be/ 或 embed/ 形式。"));
		return;
	}
	mutate(ed, (e) => void (asVideo(e).embed = embed));
	node.blur();
}

export const VIDEO_CHANGES: ReadonlyMap<string, (ed: EditorInstance, node: HTMLInputElement | HTMLSelectElement) => void> = new Map([["video-embed", embedChanged]]);
