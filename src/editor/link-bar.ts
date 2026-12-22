/* The reminder about links (S09), in the row under the canvas where the missing-font note is.
 *
 * Counted: links to a file on another computer, links with a protocol besides http, https, mailto and
 * tel (both are kept as written), and the links opening dropped because they would run a script (S06;
 * what opening dropped is only known at mount, so it is kept here). A path on this computer is never
 * counted. The bar has no timer: it stays until the counts reach zero or the person dismisses it, and
 * a dismissed bar stays away for the life of the editor. View lists each link with its page and address
 * and a button that removes that one; Remove all takes off every one that is kept. Both are undoable.
 *
 * Counting walks the deck, so it runs after the changes stop (break-hint.ts calls updateLinkBar). */
import { removeLink, removeRiskLinks, scanLinks, type DroppedLink, type RiskSpot } from "../core/model/link-scan";
import type { NormalizeReport } from "../core/model/chart";
import { h, setWarningText } from "./dom";
import type { EditorInstance } from "./instance";
import { isElement } from "./realm";
import { commitTextEdit } from "./text-edit";

interface BarState {
	bar: HTMLElement;
	text: HTMLElement;
	view: HTMLButtonElement;
	removeAll: HTMLButtonElement;
	list: HTMLElement;
	/** What the list was drawn from: its remove buttons name a link by place in this list. */
	kept: readonly RiskSpot[];
	dropped: readonly DroppedLink[];
	skipped: boolean;
}

const states = new WeakMap<EditorInstance, BarState>();

function pageLabel(ed: EditorInstance, page: string | number): string {
	if (page === "master" || page === 0) return ed.t("母版");
	const n = typeof page === "number" ? page : ed.deck.pages.findIndex((p) => p.id === page) + 1;
	return ed.t("第 {0} 頁", n);
}

function barText(ed: EditorInstance, kept: readonly RiskSpot[], dropped: number): string {
	const count = (kind: RiskSpot["kind"]): number => kept.filter((s) => s.kind === kind).length;
	const net = count("network");
	const odd = count("unusual");
	const parts = [net ? ed.t("指向別台電腦的檔案 {0} 個", net) : "", odd ? ed.t("使用特殊協定 {0} 個", odd) : "", dropped ? ed.t("打開時已移除（不安全）{0} 個", dropped) : ""].filter((p) => p !== "");
	return parts.length ? ed.t("⚠ 有連結要留意：{0}", parts.join(ed.t("；"))) : "";
}

function row(ed: EditorInstance, page: string | number, url: string, last: HTMLElement): HTMLElement {
	return h(ed.doc, "div", { cls: "dje-link-row", role: "link-row" }, [h(ed.doc, "span", { cls: "dje-link-page", text: pageLabel(ed, page) }), h(ed.doc, "span", { cls: "dje-link-url", text: url, attrs: { title: url } }), last]);
}

function drawList(ed: EditorInstance, st: BarState, kept: readonly RiskSpot[]): void {
	st.kept = kept;
	const rows = kept.map((s, i) => row(ed, s.page, s.url, h(ed.doc, "button", { cls: "dje-link-remove", role: "link-row-remove", text: ed.t("移除"), attrs: { type: "button", "data-i": String(i) } })));
	const gone = st.dropped.map((d) => row(ed, d.page, d.url, h(ed.doc, "span", { cls: "dje-link-gone", role: "link-row-gone", text: ed.t("已移除") })));
	st.list.replaceChildren(...rows, ...gone);
}

/** Counts again now and shows or hides the bar. */
export function updateLinkBar(ed: EditorInstance): void {
	const st = states.get(ed);
	if (!st || ed.isDestroyed()) return;
	const kept = scanLinks(ed.deck);
	const txt = st.skipped ? "" : barText(ed, kept, st.dropped.length);
	setWarningText(ed.doc, st.text, txt);
	st.bar.hidden = !txt;
	st.removeAll.hidden = !kept.length;
	if (!txt) st.list.hidden = true;
	if (!st.list.hidden) drawList(ed, st, kept);
}

/** Runs a change of the links as one undo step: nothing is recorded when it changed nothing. */
function change(ed: EditorInstance, fn: () => boolean | number): void {
	commitTextEdit(ed, false);
	const before = ed.snapshot();
	if (!fn()) return;
	ed.commitUndo(before);
	updateLinkBar(ed);
	void ed.render().then(() => updateLinkBar(ed));
}

export function attachLinkBar(ed: EditorInstance, report: NormalizeReport): void {
	const d = ed.doc;
	const button = (r: string, text: string): HTMLButtonElement => h(d, "button", { cls: "dje-link-btn", role: r, text: ed.t(text), attrs: { type: "button" } });
	const text = h(d, "span", { cls: "dje-link-text", role: "link-bar-text", attrs: { title: ed.t("指向別台電腦的檔案：Windows 開啟時可能自動送出登入資訊。使用特殊協定：點下去會交給系統裡對應的程式。這些連結照原樣保留與匯出，可以在這裡查看或移除。已移除的是 javascript:、vbscript:、data: 開頭的位址。") } });
	const view = button("link-bar-view", "查看");
	const removeAll = button("link-bar-remove-all", "全部移除");
	const skip = button("link-bar-skip", "略過");
	const bar = h(d, "span", { cls: "dje-link-bar", role: "link-bar", attrs: { hidden: "" } }, [text, view, removeAll, skip]);
	const list = h(d, "div", { cls: "dje-link-list", role: "link-list", attrs: { hidden: "" } });
	ed.layout.viewbar.prepend(bar);
	ed.layout.stagecol.append(list);
	const st: BarState = { bar, text, view, removeAll, list, kept: [], dropped: report.linksDroppedAt, skipped: false };
	states.set(ed, st);
	ed.listen(view, "click", () => {
		list.hidden = !list.hidden;
		updateLinkBar(ed);
	});
	ed.listen(list, "click", (e) => {
		const at = isElement(e.target) ? e.target.closest<HTMLElement>('[data-role="link-row-remove"]') : null;
		const spot = st.kept[Number(at?.dataset.i)];
		if (spot) change(ed, () => removeLink(ed.deck, spot));
	});
	ed.listen(removeAll, "click", () => change(ed, () => removeRiskLinks(ed.deck)));
	ed.listen(skip, "click", () => {
		st.skipped = true;
		updateLinkBar(ed);
	});
	updateLinkBar(ed);
}

export function destroyLinkBar(ed: EditorInstance): void {
	states.delete(ed);
}
