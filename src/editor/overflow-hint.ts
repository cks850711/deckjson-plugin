/* The hint in the bar under the canvas for text that does not fit its box (K56): how many text boxes have
 * the red frame (K15, overflow.ts), and a press goes to the next one. It covers the page being shown, or
 * the master while that is edited: the frames need layout, so counting other pages would mean drawing
 * each of them, too slow to do while editing. Nothing here edits the deck, so a press takes no undo step.
 *
 * It is counted with the other notes after a draw (break-hint.ts) and, since typing marks the box without
 * drawing the page, also after the typing pauses. */
import { h } from "./dom";
import type { EditorInstance } from "./instance";
import { onShortNote, setShortNote, updateNotesBar } from "./notes-bar";
import { overflowing } from "./overflow";
import { commitTextEdit } from "./text-edit";
import { drop, later, type Timer } from "./timers";

const PAUSE_MS = 300;

interface OverState {
	hint: HTMLButtonElement;
	timer: Timer | null;
}

const states = new WeakMap<EditorInstance, OverState>();

/** Shows the count as it is now. */
export function updateOverflowHint(ed: EditorInstance): void {
	const st = states.get(ed);
	if (!st || ed.isDestroyed()) return;
	const n = overflowing(ed).length;
	st.hint.textContent = n ? ed.t(ed.masterEdit ? "ℹ 母版 {0} 處文字超出外框" : "ℹ 本頁 {0} 處文字超出外框", n) : "";
	st.hint.hidden = !n;
	const one = n === 1 ? "\u0004one" : "";
	setShortNote(ed, "overflow-hint", ed.t((ed.masterEdit ? "ℹ 母版超框 {0}" : "ℹ 文字超框 {0}") + one, n), st.hint);
	updateNotesBar(ed);
}

/** Selects the box after the selected one, the first when the selection is none of them. */
async function goToNext(ed: EditorInstance): Promise<void> {
	const ids = overflowing(ed);
	const at = ids.indexOf(ed.selIds.length === 1 ? (ed.selIds[0] ?? "") : "");
	const id = ids[(at + 1) % ids.length];
	if (id === undefined) return;
	commitTextEdit(ed, false);
	ed.selIds = [id];
	await ed.render();
}

/** Puts the hint into the bar, behind `before`. */
export function attachOverflowHint(ed: EditorInstance, before: HTMLElement): void {
	const tip = ed.t("只算這一頁（編輯母版時只算母版）裡畫著紅色虛線框的文字框。按一下跳到下一個；放大外框、縮小字級或刪一些字就會消失。只是提醒，不改也能匯出。");
	const hint = h(ed.doc, "button", { cls: "dje-over-hint", role: "overflow-hint", attrs: { type: "button", hidden: "", title: tip } });
	before.after(hint);
	const st: OverState = { hint, timer: null };
	states.set(ed, st);
	ed.listen(hint, "click", () => void goToNext(ed));
	onShortNote(ed, "overflow-hint", () => void goToNext(ed));
	const typed = (): void => {
		drop(st.timer);
		st.timer = later(ed.win, () => updateOverflowHint(ed), PAUSE_MS);
	};
	ed.listen(ed.layout.slide, "input", typed);
	ed.listen(ed.layout.slide, "compositionend", typed);
}

export function destroyOverflowHint(ed: EditorInstance): void {
	drop(states.get(ed)?.timer);
	states.delete(ed);
}
