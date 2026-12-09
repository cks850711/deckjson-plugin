/* Compressing many pictures at once from the page panel (K35): the pictures of this page, of the
 * whole deck, the background of this page and the backgrounds of the whole deck. Each group says how
 * many there are and how much they come to, and has the same three sizes as a single picture has.
 *
 * Pressing is a question, not an action: every picture is worked out first, then the person is told
 * how many will shrink, from what total to what total, and only a yes writes anything (as one undo
 * step). When no picture can get smaller, the person is told and nothing is asked. The page panel has
 * two tabs: the page's own settings, and these tools. The page's background group sits with the
 * background button on the first tab, the other three groups are on the tools tab. */
import { isDataImage } from "../core/render/media";
import { BATCH_SCOPES, collectTargets, dataUrlBytes, fmtBytes, RECODE_PRESETS, savedPercent, type BatchScope, type RecodePreset, type RecodeTarget } from "../core/model/recode";
import { h } from "./dom";
import { ask } from "./geom-session";
import type { EditorInstance } from "./instance";
import { forgetRecode } from "./props-recode";
import type { PageTab, PropsState } from "./props-state";
import { recodeImage } from "./recode";
import { row, unit, type Builder } from "./props-widgets";
import { sub } from "./props-tabs";

/** Source text of what each group is called, as a heading and as a place in the questions. */
const TITLES: Readonly<Record<BatchScope, string>> = { page: "圖片壓縮（本頁）", deck: "圖片壓縮（整份簡報）", pagebg: "", deckbg: "背景圖壓縮（整份簡報）" };
const WHERE: Readonly<Record<BatchScope, string>> = { page: "本頁圖片", deck: "整份簡報圖片", pagebg: "本頁背景圖", deckbg: "整份簡報背景圖" };
const isBackground = (s: BatchScope): boolean => s === "pagebg" || s === "deckbg";
/** The groups of the tools tab. */
const TOOL_SCOPES: readonly BatchScope[] = ["page", "deck", "deckbg"];

const targets = (ed: EditorInstance, scope: BatchScope): RecodeTarget[] => collectTargets(ed.deck, ed.page(), scope);
const totalOf = (ts: readonly RecodeTarget[]): number => ts.reduce((a, t) => a + dataUrlBytes(t.get()), 0);

/** Which groups there are and how many pictures each has: part of what the panel is built from. */
export const batchKey = (ed: EditorInstance): string => BATCH_SCOPES.map((s) => targets(ed, s).length).join(",");

/** Whether the tools tab has anything on it. */
export const hasTools = (ed: EditorInstance): boolean => TOOL_SCOPES.some((s) => targets(ed, s).length > 0);

function sizeButton(b: Builder, scope: BatchScope, p: RecodePreset): HTMLElement {
	const { ed } = b;
	const label = h(ed.doc, "span", { cls: "dje-rec-sub", text: `${p.ppi} PPI · ${ed.t(p.label)}` });
	return h(ed.doc, "button", { cls: "dje-prop-btn dje-recode", role: "batch-recode", attrs: { type: "button", "data-batch": `${scope}:${p.key}`, title: ed.t("每張圖各自縮到自己顯示尺寸的 {0} 倍（約 {1} PPI）。會先估算並列出總量再要你確認", p.mul, p.ppi) } }, [h(ed.doc, "b", { text: `${p.mul}×` }), h(ed.doc, "span", { text: " " }), label]);
}

/** One group: its heading (but for the page's background), then the count and total and the three sizes. */
export function batchRows(b: Builder, scope: BatchScope): HTMLElement[] {
	const { ed } = b;
	if (!targets(ed, scope).length) return [];
	const info = unit(b, "");
	const group = h(ed.doc, "div", { cls: "dje-batch", role: "batch-group", attrs: { "data-scope": scope } }, [row(b, null, info), row(b, null, ...RECODE_PRESETS.map((p) => sizeButton(b, scope, p)))]);
	b.syncs.push(() => {
		const ts = targets(ed, scope);
		const total = fmtBytes(totalOf(ts));
		group.dataset.count = String(ts.length);
		group.dataset.total = total;
		info.textContent = ed.t(isBackground(scope) ? "{0} 張背景圖，合計 {1}" : "{0} 張圖片，合計 {1}", ts.length, total);
	});
	return [...(TITLES[scope] ? [sub(b, TITLES[scope])] : []), group];
}

/** The rows of the tools tab. */
export const toolRows = (b: Builder): HTMLElement[] => TOOL_SCOPES.flatMap((s) => batchRows(b, s));

/** The page panel's two tabs: "layout" is the page's settings, "content" the tools. */
export function pageTabBar(b: Builder, shown: PageTab): HTMLElement {
	const tab = (id: PageTab, name: string): HTMLElement => h(b.ed.doc, "button", { cls: `dje-prop-tab${id === shown ? " dje-on" : ""}`, role: "prop-tab", text: b.ed.t(name), attrs: { type: "button", "data-tab": id, "aria-selected": String(id === shown) } });
	return h(b.ed.doc, "div", { cls: "dje-prop-tabs" }, [tab("layout", "頁面"), tab("content", "工具")]);
}

/** The tab to show: the one chosen, unless the tools tab is empty. */
export const shownPageTab = (ed: EditorInstance, st: PropsState): PageTab => (st.pageTab === "content" && hasTools(ed) ? "content" : "layout");

/** A tab of the page panel pressed: true when the panel has to be drawn again. */
export function setPageTab(st: PropsState, tab: string | undefined): boolean {
	if ((tab !== "layout" && tab !== "content") || tab === st.pageTab) return false;
	st.pageTab = tab;
	st.palette = null;
	return true;
}

async function estimateAll(ed: EditorInstance, items: readonly RecodeTarget[], p: RecodePreset, node: HTMLElement): Promise<{ plans: { it: RecodeTarget; url: string; dataUrl: string; natW: number; natH: number }[]; before: number; after: number; skipped: number; foreign: number }> {
	const plans: { it: RecodeTarget; url: string; dataUrl: string; natW: number; natH: number }[] = [];
	let before = 0;
	let after = 0;
	let skipped = 0;
	let foreign = 0;
	for (const [i, it] of items.entries()) {
		node.textContent = ed.t("估算中 {0}/{1}…", i + 1, items.length);
		const url = it.get();
		/* A web address or path in the deck is neither estimated nor compressed: it is never loaded. */
		if (!isDataImage(url)) {
			foreign++;
			continue;
		}
		const bytes = dataUrlBytes(url);
		before += bytes;
		const [tw, th] = it.target(p.mul);
		const r = await recodeImage(ed, url, tw, th);
		if (r) {
			plans.push({ it, url, ...r });
			after += dataUrlBytes(r.dataUrl);
		} else {
			after += bytes;
			skipped++;
		}
	}
	return { plans, before, after, skipped, foreign };
}

/** A size button of a group pressed. */
export async function batchPressed(ed: EditorInstance, node: HTMLElement): Promise<void> {
	const [scope, key] = (node.dataset.batch ?? "").split(":");
	const p = RECODE_PRESETS.find((x) => x.key === key);
	if (!p || !BATCH_SCOPES.includes(scope as BatchScope) || (node as HTMLButtonElement).disabled) return;
	const items = targets(ed, scope as BatchScope);
	const where = ed.t(WHERE[scope as BatchScope]);
	if (!items.length) {
		ed.services.notify?.(ed.t("{0}沒有可壓縮的圖片。", where));
		return;
	}
	const deck = ed.deck;
	const shown = Array.from(node.childNodes);
	(node as HTMLButtonElement).disabled = true;
	let r: Awaited<ReturnType<typeof estimateAll>>;
	try {
		r = await estimateAll(ed, items, p, node);
	} catch (err) {
		ed.services.notify?.(ed.t("壓縮失敗：{0}", err instanceof Error ? err.message : String(err)));
		return;
	} finally {
		node.replaceChildren(...shown);
		(node as HTMLButtonElement).disabled = false;
	}
	if (ed.isDestroyed()) return;
	if (!r.plans.length) {
		if (r.foreign === items.length) ed.services.notify?.(ed.t("{0}的 {1} 張圖不是簡報內嵌的圖片（網址或路徑），不會去載入，因此無法壓縮。", where, items.length));
		else if (r.foreign) ed.services.notify?.(ed.t("{0}的 {1} 張圖都已經小於「{2}×（{3} PPI）」這個檔位，沒有壓縮空間（另 {4} 張不是內嵌圖片，不處理）。", where, items.length - r.foreign, p.mul, p.ppi, r.foreign));
		else ed.services.notify?.(ed.t("{0}的 {1} 張圖都已經小於「{2}×（{3} PPI）」這個檔位，沒有壓縮空間。", where, items.length, p.mul, p.ppi));
		return;
	}
	const message = [
		ed.t("{0}：將壓縮 {1} 張圖片", where, r.plans.length) + (r.skipped ? ed.t("（另 {0} 張已夠小，維持原狀）", r.skipped) : "") + (r.foreign ? ed.t("（另 {0} 張不是內嵌圖片，不處理）", r.foreign) : ""),
		"",
		ed.t("{0} → {1}　省 {2}%", fmtBytes(r.before), fmtBytes(r.after), savedPercent(r.before, r.after)),
		ed.t("檔位：{0}", `${p.mul}× · ${p.ppi} PPI · ${ed.t(p.label)}`),
		"",
		ed.t("這個操作不可逆（但可以用 Undo 還原）。要繼續嗎？"),
	].join("\n");
	/* The deck may have been undone or a picture changed while the question was open: such a picture is left alone. */
	if (!(await ask(ed, message)) || ed.isDestroyed() || ed.deck !== deck) return;
	ed.commitUndo();
	for (const q of r.plans) if (q.it.get() === q.url) q.it.set(q.dataUrl, q.natW, q.natH);
	forgetRecode(ed);
	await ed.render();
}
