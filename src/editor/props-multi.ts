/* The panel of a selection of several elements (K17): one page, no tabs. It shows the bounding box of
 * the selection as position and size (typing moves or scales every element from it), the centre
 * buttons, a scale percentage, opacity, alignment and equal gaps, grouping, and duplicate and
 * delete (K99). A group is only its members sharing a `groupId`; the panel treats a selected group
 * as that many selected elements. The rules are in the core (multi-select.ts); this file builds the
 * rows and says what each control does. */
import { alignAxis, boxScale, centerInStage, distributeAxis, groupScaleAround, shiftAll, type AlignMode, type Axis, type Placed } from "../core/model/multi-select";
import { dimPx, dimText } from "../core/model/layout-props";
import type { ElementPatch } from "../core/model/resize";
import { groupBBox } from "../core/model/selection";
import { cloneJson, randomId } from "../core/model/util";
import { deleteSelected, duplicateSelected } from "./actions";
import { h } from "./dom";
import type { EditorInstance } from "./instance";
import { centerRow, dimRow, DIMS, lockRow, opacityRow, unitRow } from "./props-layout";
import { multiTarget, sub } from "./props-tabs";
import { alignRow, button, row, unit, type Builder } from "./props-widgets";
import type { Editable } from "./text-edit";
import { showEntered } from "./typed-field";

type Change = (ed: EditorInstance, node: HTMLInputElement | HTMLSelectElement) => void;

const ALIGN_H: readonly (readonly [string, string, string])[] = [["left", "左", "左對齊"], ["center", "中", "水平置中"], ["right", "右", "右對齊"]];
const ALIGN_V: readonly (readonly [string, string, string])[] = [["top", "上", "上對齊"], ["middle", "中", "垂直置中"], ["bottom", "下", "下對齊"]];
const MODES: Readonly<Record<string, AlignMode>> = { left: "start", top: "start", center: "middle", middle: "middle", right: "end", bottom: "end" };

const isGroup = (els: readonly Editable[]): boolean => {
	const gid = els[0]?.groupId;
	return !!gid && els.every((e) => e.groupId === gid);
};

/** What the panel was built from, besides the elements: the rows that come and go. */
export const multiKey = (els: readonly Editable[]): string => JSON.stringify(["multi", els.map((e) => e.id), els.some((e) => e.groupId), isGroup(els)]);

/** Changes every selected element as one undo step and draws again. */
function mutateAll(ed: EditorInstance, fn: (els: Editable[]) => void): void {
	const els = multiTarget(ed);
	if (!els) return;
	ed.commitUndo();
	fn(els);
	void ed.render();
}

const place = (els: readonly Editable[], placed: readonly Placed[], key: "x" | "y"): void => {
	for (const p of placed) {
		const el = els.find((e) => e.id === p.id);
		if (el) el[key] = p.at;
	}
};

function apply(els: readonly Editable[], patches: readonly { id: string; patch: ElementPatch }[]): void {
	for (const { id, patch } of patches) {
		const el = els.find((e) => e.id === id);
		if (el) Object.assign(el, patch);
	}
}

function scaleRow(b: Builder): HTMLElement {
	const field = h(b.ed.doc, "input", { cls: "dje-prop-size", role: "group-scale", attrs: { type: "number", min: "5", max: "1000", step: "5", value: "100", title: b.ed.t("縮放") } });
	b.syncs.push(() => {
		if (b.ed.viewDoc.activeElement !== field) field.value = "100";
	});
	return row(b, "縮放", field, unit(b, b.ed.t("%（比例）")));
}

function alignRows(b: Builder): HTMLElement[] {
	const group = (label: string, role: string, items: typeof ALIGN_H): HTMLElement => alignRow(b, label, ...items.map(([value, text, title]) => button(b, { role, title, text: b.ed.t(text), attrs: { "data-align": value } })));
	const gaps = row(b, null, button(b, { role: "distribute-h", title: "水平方向等間距（需 ≥3 個）", text: b.ed.t("水平等距") }), button(b, { role: "distribute-v", title: "垂直方向等間距（需 ≥3 個）", text: b.ed.t("垂直等距") }));
	return [group("水平", "align-h", ALIGN_H), group("垂直", "align-v", ALIGN_V), gaps];
}

function groupRow(b: Builder, els: readonly Editable[]): HTMLElement {
	const buttons = [button(b, { role: "group", title: "綁為軟群組：日後點任一即選全組", text: b.ed.t("群組") })];
	if (els.some((e) => e.groupId)) buttons.push(button(b, { role: "ungroup", title: "解除群組", text: b.ed.t("解散") }));
	return row(b, null, ...buttons);
}

/** Duplicate and delete do what the keys do (actions.ts). "Duplicate" is not the menu's "Copy", which writes to the
 *  clipboard. */
function actionRow(b: Builder): HTMLElement {
	const action = (role: string, text: string, title: string): HTMLElement => button(b, { role, title, text: b.ed.t(text) });
	return row(b, null, action("multi-duplicate", "複製一份", "在旁邊放一份並選取（Cmd/Ctrl+D）"), action("multi-delete", "刪除", "刪除選取的物件（Delete）"));
}

export function multiRows(b: Builder, els: readonly Editable[]): HTMLElement[] {
	const title = b.ed.t(isGroup(els) ? "軟群組 {0} 個物件" : "多選 {0} 個物件", els.length);
	return [
		h(b.ed.doc, "div", { cls: "dje-prop-sub", text: title }),
		sub(b, "位置尺寸（包圍盒）"),
		unitRow(b),
		dimRow(b, "X", "pos-x"),
		dimRow(b, "Y", "pos-y"),
		dimRow(b, "寬", "size-w"),
		dimRow(b, "高", "size-h"),
		lockRow(b),
		sub(b, "變形"),
		centerRow(b),
		scaleRow(b),
		opacityRow(b),
		sub(b, "對齊與分佈"),
		...alignRows(b),
		sub(b, "群組與動作"),
		groupRow(b, els),
		actionRow(b),
	];
}

/** A length field of the selection was entered: X and Y move every element by the same distance,
 *  width and height scale them from the top-left corner of the box (the ratio lock and font sync
 *  of the panel apply). A value that scales nothing leaves no undo step. The field then shows what
 *  the box really is. */
export function multiLength(role: string): Change {
	return (ed, node) => {
		const els = multiTarget(ed);
		const read = DIMS.get(role);
		if (!els || !read) return;
		const st = ed.propsState;
		const px = dimPx(node.value, st.dimUnit);
		const box = groupBBox(els, ed.sizeOf);
		if (role === "pos-x" || role === "pos-y") {
			const moved = role === "pos-x" ? shiftAll(els, px - box.x, 0) : shiftAll(els, 0, px - box.y);
			mutateAll(ed, (list) => apply(list, moved.map((m) => ({ id: m.id, patch: { x: m.x, y: m.y } }))));
		} else {
			const isWidth = role === "size-w";
			const patches = boxScale(cloneJson(els), box, isWidth ? px : undefined, isWidth ? undefined : px, st);
			if (patches) mutateAll(ed, (list) => apply(list, patches));
		}
		showEntered(ed, node, ed.render(), () => {
			const now = multiTarget(ed)?.[0];
			return now ? dimText(read(ed, now), st.dimUnit) : undefined;
		});
	};
}

/** The scale percentage: about the centre of the box, fonts included. The field goes back to 100. */
const scaleChange: Change = (ed, node) => {
	const els = multiTarget(ed);
	if (!els) return;
	const patches = groupScaleAround(cloneJson(els), groupBBox(els, ed.sizeOf), Number(node.value));
	if (patches) mutateAll(ed, (list) => apply(list, patches));
	node.value = "100";
};

export const MULTI_CHANGES: ReadonlyMap<string, Change> = new Map([["group-scale", scaleChange]]);

function alignPressed(ed: EditorInstance, role: string, which: string | undefined): void {
	const mode = MODES[which ?? ""];
	if (!mode) return;
	const axis: Axis = role === "align-h" ? "h" : "v";
	mutateAll(ed, (els) => place(els, alignAxis(els, ed.sizeOf, axis, mode), axis === "h" ? "x" : "y"));
}

function distributePressed(ed: EditorInstance, axis: Axis): void {
	const els = multiTarget(ed);
	const placed = els ? distributeAxis(els, ed.sizeOf, axis) : null;
	if (!placed) return;
	mutateAll(ed, (list) => place(list, placed, axis === "h" ? "x" : "y"));
}

function centerPressed(ed: EditorInstance, axis: Axis): void {
	mutateAll(ed, (els) => {
		const box = groupBBox(els, ed.sizeOf);
		const shift = centerInStage(box, axis, ed.deck.stage);
		const moved = shiftAll(els, axis === "h" ? shift : 0, axis === "v" ? shift : 0);
		apply(els, moved.map((m) => ({ id: m.id, patch: { x: m.x, y: m.y } })));
	});
}

/** The dissolve button of the selection's panel: every selected element leaves its group (the
 *  button of a single member frees the whole group, see props-layout.ts). */
function ungroupSelected(els: readonly Editable[]): void {
	for (const e of els) delete e.groupId;
}

/** What a pressed button of the selection's panel does; false for buttons that are not its own, and
 *  for the ones it only shares (centre, dissolve) while a single element is selected. */
export function multiPressed(ed: EditorInstance, role: string, node: HTMLElement): boolean {
	if (!multiTarget(ed)) return false;
	if (role === "align-h" || role === "align-v") alignPressed(ed, role, node.dataset.align);
	else if (role === "distribute-h" || role === "distribute-v") distributePressed(ed, role === "distribute-h" ? "h" : "v");
	else if (role === "align-page-h" || role === "align-page-v") centerPressed(ed, role === "align-page-h" ? "h" : "v");
	else if (role === "group") {
		const gid = randomId("g");
		mutateAll(ed, (els) => void els.forEach((e) => (e.groupId = gid)));
	} else if (role === "ungroup") mutateAll(ed, ungroupSelected);
	else if (role === "multi-duplicate") duplicateSelected(ed);
	else if (role === "multi-delete") deleteSelected(ed);
	else return false;
	return true;
}
