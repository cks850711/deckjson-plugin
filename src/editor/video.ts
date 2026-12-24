/* Inserting a video (K36): the toolbar's video button opens a dialog with two ways in. A YouTube
 * address becomes a connected video at once (the address is the only thing stored, the cover is
 * drawn here). A local file is picked through the shell (`services.pickFile`), one frame is grabbed
 * for the cover and its name, length and size are recorded; the file itself is not kept. A file the
 * browser cannot open still gives a placeholder, and the person is told.
 *
 * The dialog is built the first time it is opened and kept, hidden, after that. The close button,
 * Cancel, Escape and a press on the dark area close it and take nothing; the address field is empty
 * every time it is opened. The cover and re-grab buttons of the panel (props-video.ts) use
 * regrabVideo() and pickCover() from here. */
import { ytEmbed } from "../core/model/normalize-media";
import { isInsertableImageType, IMAGE_ACCEPT } from "../core/model/image";
import type { VideoElement } from "../core/model/types";
import { newLocalVideo, newOnlineVideo, VIDEO_ACCEPT, videoFrame, videoMeta } from "../core/model/video";
import { randomId } from "../core/model/util";
import { add } from "./actions";
import { h } from "./dom";
import { readDataUrl } from "./images";
import type { EditorInstance } from "./instance";
import { drawFallbackCover, grabVideoFrame } from "./video-grab";
import { isElement } from "./realm";

interface VideoUi {
	modal: HTMLElement;
	url: HTMLInputElement;
}
const uis = new WeakMap<EditorInstance, VideoUi>();

export const videoOpen = (ed: EditorInstance): boolean => {
	const ui = uis.get(ed);
	return !!ui && !ui.modal.hidden;
};

/** Closes the dialog if it is open; false when it was not. */
export function closeVideo(ed: EditorInstance): boolean {
	const ui = uis.get(ed);
	if (!ui || ui.modal.hidden) return false;
	ui.modal.hidden = true;
	return true;
}

function build(ed: EditorInstance): VideoUi {
	const doc = ed.doc;
	const button = (role: string, text: string, cls = "dje-json-btn"): HTMLButtonElement => h(doc, "button", { cls, role, text: ed.t(text), attrs: { type: "button" } });
	const close = h(doc, "button", { cls: "dje-json-close", role: "video-close", sign: "×", attrs: { type: "button", title: ed.t("關閉") } });
	const head = h(doc, "div", { cls: "dje-json-head" }, [h(doc, "b", { text: ed.t("插入影片") }), close]);
	const url = h(doc, "input", { cls: "dje-video-url", role: "video-url", attrs: { type: "text", placeholder: ed.t("https://www.youtube.com/watch?v=… 或 https://youtu.be/…") } });
	const online = button("video-online", "插入連結影片", "dje-json-btn dje-json-primary");
	const addr = h(doc, "div", { cls: "dje-video-row" }, [h(doc, "label", { text: ed.t("YouTube 網址") }), url, online]);
	const onlineNote = h(doc, "div", { cls: "dje-json-note", text: ed.t("匯出為 PPT 原生線上影片（外部連結）：pptx 內不含任何影片位元組，只有一張封面圖。播放時需要網路。網址可直接貼 watch／youtu.be 形式，會自動轉成 PowerPoint 需要的 embed 形式。") });
	const local = h(doc, "div", { cls: "dje-video-row dje-video-local" }, [button("video-local", "選本機影片檔…")]);
	const localNote = h(doc, "div", { cls: "dje-json-note", text: ed.t("本機影片不會嵌入（20MB 的 mp4 base64 後約 27MB，會塞爆「整份 JSON 貼給 AI」這個用法）。工具只自動抓一格畫面當封面並記下檔名與長度，匯出後會列出「哪幾頁待插入影片」，請在 PowerPoint 對照該框插入真影片。") });
	const foot = h(doc, "div", { cls: "dje-json-foot" }, [button("video-cancel", "取消")]);
	const box = h(doc, "div", { cls: "dje-json-box dje-video-box" }, [head, addr, onlineNote, local, localNote, foot]);
	const modal = h(doc, "div", { cls: "dje-json-modal", role: "video-modal", attrs: { hidden: "" } }, [box]);
	ed.root.appendChild(modal);
	const ui: VideoUi = { modal, url };
	ed.listen(modal, "click", (e) => {
		if (e.target === modal) {
			closeVideo(ed);
			return;
		}
		const node = isElement(e.target) ? e.target.closest<HTMLElement>("button[data-role]") : null;
		if (node?.dataset.role === "video-online") insertOnline(ed, ui);
		else if (node?.dataset.role === "video-local") void insertLocal(ed, ui);
		else if (node) closeVideo(ed);
	});
	return ui;
}

export function openVideo(ed: EditorInstance): void {
	const ui = uis.get(ed) ?? build(ed);
	uis.set(ed, ui);
	ui.url.value = "";
	ui.modal.hidden = false;
}

function insertOnline(ed: EditorInstance, ui: VideoUi): void {
	const embed = ytEmbed(ui.url.value);
	if (!embed) {
		ed.services.notify?.(ed.t("無法解析成 YouTube 影片網址。\n可貼 https://www.youtube.com/watch?v=…、https://youtu.be/… 或 embed 形式。"));
		return;
	}
	closeVideo(ed);
	const frame = videoFrame(16, 9, ed.deck.stage);
	add(ed, newOnlineVideo(randomId("e"), embed, drawFallbackCover(ed, frame.w, frame.h, ed.t("YouTube 影片")), ed.deck.stage));
}

/** Asks the shell for a file; null when it cannot or the person cancels. */
export async function pickOne(ed: EditorInstance, accept: string): Promise<File | null> {
	if (!ed.services.pickFile) return null;
	try {
		return await ed.services.pickFile(accept);
	} catch {
		return null;
	}
}

/** The grab of `file`, with the person told when the browser could not open it. */
async function grab(ed: EditorInstance, file: File) {
	const got = await grabVideoFrame(ed, file);
	if (!got) ed.services.notify?.(ed.t("這個影片檔瀏覽器解不開（常見於部分 .mov／HEVC 編碼），無法自動抓封面。\n仍會插入影片佔位框，請用「換封面圖」自行指定一張圖。"));
	return got;
}

async function insertLocal(ed: EditorInstance, ui: VideoUi): Promise<void> {
	const file = await pickOne(ed, VIDEO_ACCEPT);
	if (!file) return;
	ui.modal.hidden = true;
	const got = await grab(ed, file);
	if (ed.isDestroyed()) return;
	const meta = got?.meta ?? videoMeta(file.name, 0, 0, 0);
	const stage = ed.deck.stage;
	const frame = videoFrame(meta.natW, meta.natH, stage);
	add(ed, newLocalVideo(randomId("e"), meta, got?.cover ?? drawFallbackCover(ed, frame.w, frame.h, meta.name), stage));
}

/** The video `id` on the open page, if it is still there. */
const videoById = (ed: EditorInstance, id: string): VideoElement | null => {
	const el = ed.elements().find((e) => e.id === id);
	return el?.type === "video" ? (el as VideoElement) : null;
};

/** The panel's re-grab: the person picks the file again, a new frame and record replace the old
 *  ones, the frame on the slide stays as it is. One undo step. */
export async function regrabVideo(ed: EditorInstance, id: string): Promise<void> {
	const file = await pickOne(ed, VIDEO_ACCEPT);
	if (!file) return;
	const got = await grab(ed, file);
	const el = ed.isDestroyed() ? null : videoById(ed, id);
	if (!el) return;
	const meta = got?.meta ?? videoMeta(file.name, 0, 0, 0);
	const cover = got?.cover ?? drawFallbackCover(ed, el.w, el.h, meta.name);
	ed.commitUndo();
	el.src = meta;
	el.cover = cover;
	await ed.render();
}

/** The panel's "change cover": a PNG or JPEG the person picks becomes the cover as it is. One undo step. */
export async function pickCover(ed: EditorInstance, id: string): Promise<void> {
	const file = await pickOne(ed, IMAGE_ACCEPT);
	if (!file) return;
	if (!isInsertableImageType(file.type)) {
		ed.services.notify?.(ed.t("只能插入 PNG 或 JPEG 圖片"));
		return;
	}
	const dataUrl = await readDataUrl(ed, file);
	const el = ed.isDestroyed() || dataUrl === null ? null : videoById(ed, id);
	if (!el || dataUrl === null) return;
	ed.commitUndo();
	el.cover = dataUrl;
	await ed.render();
}
