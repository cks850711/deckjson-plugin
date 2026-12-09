/* The master section of the whole-deck settings dialog (K37): the switch that turns the master on
 * and off, and whether an export puts it on the PowerPoint master or draws it into every slide.
 * While the master itself is being edited the switch is not offered (turning it off under the
 * editing hands would leave the editor on a master that is not there). */
import { h } from "./dom";
import { check, note, row, sec, type Ctx } from "./deck-widgets";

export function masterSection(c: Ctx): HTMLElement {
	const m = c.deck.master;
	const kids: HTMLElement[] = [];
	if (c.ed.masterEdit) kids.push(note(c, c.t("正在編輯母版時不能在這裡切換，請先離開母版編輯。")));
	else kids.push(row(c, null, check(c, "deck-master-on", "啟用母版", m?.on === true, {}, "母版的元素會畫在每一頁的最底層")));
	if (m?.on && !c.ed.masterEdit) {
		const select = h(c.d, "select", { cls: "dje-prop-size dje-prop-wide", role: "deck-master-export" }, [
			h(c.d, "option", { text: c.t("放在母版上"), attrs: { value: "master" } }),
			h(c.d, "option", { text: c.t("畫進每一頁"), attrs: { value: "flat" } }),
		]);
		select.value = m.flatten ? "flat" : "master";
		kids.push(row(c, "匯出方式", select), note(c, c.t("放在母版上：匯出成 PowerPoint 的母版，之後在 PowerPoint 改母版全部會跟著變。畫進每一頁：每頁各放一份，不依賴母版。")));
	}
	return sec(c, "master", "母版", kids);
}
