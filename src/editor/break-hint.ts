/* Two notes in the bar under the canvas (K31). They only inform; nothing here edits the deck.
 *
 *  - How many writings a line break can split ("2 GHz", "F-42%", "2–18", "x > 5", rules in
 *    core/model/break-lint.ts). Pressing the note goes to the next element that has one: it opens the
 *    page (or the master), selects the element and lists the fragments.
 *  - Which of the deck's fonts this computer lacks. The canvas then draws with a substitute and lines
 *    may break elsewhere than in PowerPoint; the export still writes the original font name.
 *
 * Counting scans the whole deck, so it waits until the changes stop (each draw restarts the wait)
 * instead of running on every drag step or key. State is per editor instance, in a WeakMap.
 * The link reminder (S09, link-bar.ts) and the count of text that does not fit (K56, overflow-hint.ts) are
 * in the same row and counted in the same pause. How the row stays one line, and the few words each
 * note has there: notes-bar.ts (K67, K89). */
import { breakScan, type BreakSpot } from "../core/model/break-lint";
import { h, setWarningText } from "./dom";
import { fontAvailable } from "./env";
import type { NormalizeReport } from "../core/model/chart";
import type { EditorInstance } from "./instance";
import { layerLabel } from "./layers";
import { attachLinkBar, destroyLinkBar, updateLinkBar } from "./link-bar";
import { attachNotesBar, destroyNotesBar, onShortNote, openNotes, setShortNote, updateNotesBar } from "./notes-bar";
import { attachOverflowHint, destroyOverflowHint, updateOverflowHint } from "./overflow-hint";
import { drop, later, type Timer } from "./timers";

const PAUSE_MS = 300;
const SHOWN_FRAGMENTS = 3;

interface HintState {
	hint: HTMLButtonElement;
	font: HTMLElement;
	list: BreakSpot[];
	/** Where the last press went; kept while that element still has such writing. */
	curId: string | null;
	curPage: string | null;
	cur: number;
	timer: Timer | null;
}

const states = new WeakMap<EditorInstance, HintState>();

function where(ed: EditorInstance, it: BreakSpot): string {
	if (it.page === "master") return ed.t("母版");
	return ed.t("第 {0} 頁", ed.deck.pages.findIndex((p) => p.id === it.page) + 1);
}

function nameOf(ed: EditorInstance, it: BreakSpot): string {
	const els = it.page === "master" ? (ed.deck.master?.elements ?? []) : (ed.deck.pages.find((p) => p.id === it.page)?.elements ?? []);
	const el = els.find((e) => e.id === it.id);
	return el ? layerLabel(ed, el) : it.id;
}

const countOf = (st: HintState): number => st.list.reduce((a, it) => a + it.hits.length, 0);

function hintText(ed: EditorInstance, st: HintState): string {
	const n = countOf(st);
	if (!n) return "";
	let txt = ed.t("ℹ {0} 處的數字和單位，自動換行時可能被拆到兩行", n);
	const it = st.list[st.cur];
	if (it) {
		const frags = it.hits.slice(0, SHOWN_FRAGMENTS).map((f) => ed.t("「{0}」", f)).join("") + (it.hits.length > SHOWN_FRAGMENTS ? ed.t("…等 {0} 處", it.hits.length) : "");
		txt += ed.t("　▸ {0}／{1}：{2}　（{3}/{4}）", where(ed, it), nameOf(ed, it), frags, st.cur + 1, st.list.length);
	}
	return txt;
}

/** The few words: how many there are, and after a press which element of how many was gone to. */
function showShort(ed: EditorInstance, st: HintState): void {
	const n = countOf(st);
	const all = st.list.length;
	const place = (i: number): string => ed.t("ℹ 可能拆行 {0}／{1}", i, all);
	const count = ed.t(n === 1 ? "ℹ 可能拆行 {0}\u0004one" : "ℹ 可能拆行 {0}", n);
	setShortNote(ed, "break-hint", st.cur >= 0 ? place(st.cur + 1) : count, st.hint, place(all));
}

function showFonts(ed: EditorInstance, st: HintState): void {
	const f = ed.deck.fonts;
	const names = [...new Set([f.ea, f.latin, f.tableLatin])];
	const missing = names.filter((n) => !fontAvailable(ed.doc, n));
	setWarningText(ed.doc, st.font, missing.length ? ed.t("⚠ 本機未安裝 {0}：畫布以替代字體預覽（折行位置可能不同），匯出仍寫原字體名", missing.join(ed.t("、"))) : "");
	st.font.title = missing.length ? ed.t("安裝該字體、或在「全簡報設定 → 字體」改成本機已有的字體，預覽就會與輸出一致") : "";
	st.font.hidden = !missing.length;
	setShortNote(ed, "font-warn", ed.t(missing.length === 1 ? "⚠ 缺字型 {0}\u0004one" : "⚠ 缺字型 {0}", missing.length), st.font);
}

/** Counts again now. */
export function updateBreakHint(ed: EditorInstance): void {
	const st = states.get(ed);
	if (!st || ed.isDestroyed()) return;
	st.list = breakScan(ed.deck);
	/* The element just visited is dropped once it is fixed; while it still has such writing it stays. */
	st.cur = st.list.findIndex((it) => it.id === st.curId && it.page === st.curPage);
	const txt = hintText(ed, st);
	st.hint.textContent = txt;
	st.hint.hidden = !txt;
	showShort(ed, st);
	showFonts(ed, st);
	updateLinkBar(ed);
	updateOverflowHint(ed);
	updateNotesBar(ed);
}

/** Counts after the changes stop; every call restarts the wait. */
export function scheduleBreakHint(ed: EditorInstance): void {
	const st = states.get(ed);
	if (!st) return;
	drop(st.timer);
	/* Not while something is dragged (K50): the count walks the whole deck, and the notes would change meanwhile. */
	st.timer = later(ed.win, () => (ed.drag ? scheduleBreakHint(ed) : updateBreakHint(ed)), PAUSE_MS);
}

/** A count that is waiting is made now (the window its timer is in may be closing). */
export function flushBreakHint(ed: EditorInstance): void {
	const st = states.get(ed);
	if (!st) return;
	drop(st.timer);
	updateBreakHint(ed);
}

async function nextBreakHint(ed: EditorInstance, st: HintState): Promise<void> {
	if (!st.list.length) return;
	const it = st.list[(st.cur + 1) % st.list.length];
	if (!it) return;
	st.curId = it.id;
	st.curPage = it.page;
	if (it.page === "master") {
		if (!ed.masterEdit) ed.setMasterEdit(true, false);
	} else {
		ed.openPage(it.page);
	}
	ed.selIds = [it.id];
	await ed.render();
	updateBreakHint(ed);
}

export function attachBreakHint(ed: EditorInstance, opened: NormalizeReport): void {
	const font = h(ed.doc, "span", { cls: "dje-font-warn", role: "font-warn", attrs: { hidden: "" } });
	const tip = ed.t("畫布和 PowerPoint 自動換行時，「2 GHz」「2–18」可能拆開。按一下看下一處。不拆開：空白改按 Cmd/Ctrl+Shift+空白，連字號改按 Cmd/Ctrl+Shift+連字號，範圍寫成「2 至 18」。不改也能匯出。");
	const hint = h(ed.doc, "button", { cls: "dje-break-hint", role: "break-hint", attrs: { type: "button", hidden: "", title: tip } });
	ed.layout.notes.prepend(font, hint);
	const st: HintState = { hint, font, list: [], curId: null, curPage: null, cur: -1, timer: null };
	states.set(ed, st);
	ed.listen(hint, "click", () => void nextBreakHint(ed, st));
	attachNotesBar(ed);
	onShortNote(ed, "break-hint", () => void nextBreakHint(ed, st));
	onShortNote(ed, "font-warn", () => openNotes(ed));
	attachOverflowHint(ed, hint);
	attachLinkBar(ed, opened);
	scheduleBreakHint(ed);
}

export function destroyBreakHint(ed: EditorInstance): void {
	const st = states.get(ed);
	drop(st?.timer);
	states.delete(ed);
	destroyLinkBar(ed);
	destroyOverflowHint(ed);
	destroyNotesBar(ed);
}
