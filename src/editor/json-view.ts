/* The whole-deck JSON dialog (K38): the toolbar's JSON button opens a dialog over the whole window with
 * the deck as text, pictures hidden. Apply loads that text as a deck (json-apply.ts: first page, no
 * selection, master editing ended, one undo step); a text that is wrong keeps the dialog open and the
 * reason is told. The close button, Escape and a press on the dark area close it. */
import { maskedJson } from "../core/model/json-assets";
import { h } from "./dom";
import type { EditorInstance } from "./instance";
import { loadDeckText } from "./json-apply";
import { copyWithFlash } from "./json-copy";
import { isElement } from "./realm";

export const jsonViewOpen = (ed: EditorInstance): boolean => !!ed.jsonState.modal && !ed.jsonState.modal.hidden;

function read(ed: EditorInstance): void {
	const st = ed.jsonState;
	if (st.viewArea) st.viewArea.value = maskedJson(ed.deck, st.keys);
}

export function openJsonView(ed: EditorInstance): void {
	if (!ed.jsonState.modal) return;
	read(ed);
	ed.jsonState.modal.hidden = false;
}

/** Closes the dialog if it is open; false when it was not. */
export function closeJsonView(ed: EditorInstance): boolean {
	if (!jsonViewOpen(ed) || !ed.jsonState.modal) return false;
	ed.jsonState.modal.hidden = true;
	return true;
}

async function press(ed: EditorInstance, node: HTMLElement): Promise<void> {
	const area = ed.jsonState.viewArea;
	if (!area) return;
	switch (node.dataset.role) {
		case "json-close":
			closeJsonView(ed);
			break;
		case "json-refresh":
			read(ed);
			break;
		case "json-copy":
			read(ed);
			await copyWithFlash(ed, node, area.value);
			break;
		case "json-apply":
			if (await loadDeckText(ed, area.value)) closeJsonView(ed);
			break;
	}
}

export function attachJsonView(ed: EditorInstance): void {
	const doc = ed.doc;
	const btn = (role: string, label: string, cls = "dje-json-btn") => h(doc, "button", { cls, role, text: ed.t(label), attrs: { type: "button" } });
	const close = h(doc, "button", { cls: "dje-json-close", role: "json-close", sign: "×", attrs: { type: "button", title: ed.t("關閉") } });
	const head = h(doc, "div", { cls: "dje-json-head" }, [h(doc, "b", { text: ed.t("整份簡報 JSON") }), close]);
	const area = h(doc, "textarea", { cls: "dje-json-area dje-json-area-tall", role: "json-area", attrs: { spellcheck: "false", "aria-label": ed.t("整份簡報 JSON") } });
	const note = h(doc, "div", { cls: "dje-json-note", text: ed.t("整份簡報加全域設定（標題、字型、語言、投影片尺寸、預留區、頁碼、日期、母版）。圖片顯示成短字串。「複製」→ 貼給 AI 討論修改 → 貼回「套用」；單頁微調請用「本頁 JSON」。座標單位 px。") });
	const foot = h(doc, "div", { cls: "dje-json-foot" }, [btn("json-refresh", "重新讀取"), btn("json-copy", "複製到剪貼簿"), btn("json-apply", "套用", "dje-json-btn dje-json-primary")]);
	const box = h(doc, "div", { cls: "dje-json-box" }, [head, area, note, foot]);
	const modal = h(doc, "div", { cls: "dje-json-modal", role: "json-modal", attrs: { hidden: "" } }, [box]);
	Object.assign(ed.jsonState, { modal, viewArea: area });
	ed.root.appendChild(modal);
	ed.listen(modal, "click", (e) => {
		if (e.target === modal) {
			closeJsonView(ed);
			return;
		}
		const node = isElement(e.target) ? e.target.closest<HTMLElement>("button[data-role]") : null;
		if (node) void press(ed, node);
	});
}
