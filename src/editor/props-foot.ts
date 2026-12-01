/* The action row at the foot of every tab of the panel. For now it holds the format painter's brush
 * (K28); copy, delete and the like join it with the items that bring them. */
import { sub } from "./props-tabs";
import { button, row, type Builder } from "./props-widgets";
import { h } from "./dom";

export function footRows(b: Builder): HTMLElement[] {
	const ed = b.ed;
	const brush = button(b, { role: "format-painter", title: "複製樣式（格式刷）：武裝後點其他元素套用其字體/顏色/填色/框線", text: ed.t("格式刷"), on: () => ed.propsState.painter !== null });
	const hint = h(ed.doc, "div", { cls: "dje-prop-row dje-prop-hint", text: ed.t("格式刷啟用：點元素套用（可連續，Esc 取消）") });
	b.syncs.push(() => {
		hint.hidden = ed.propsState.painter === null;
	});
	return [sub(b, "動作"), row(b, null, brush), hint];
}
