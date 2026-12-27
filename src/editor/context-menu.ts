/* The right mouse button on the slide (K78): selects what it is pressed on, as the left button does, and opens a menu
 * with copy, paste, delete and the two ends of the order; beside the elements only paste. Every command does what its
 * key or its button in the panel does. In text that is being edited the browser's own menu is left alone, for its
 * spelling suggestions. */
import { atEnd } from "../core/model/layers";
import { menuSelection } from "../core/model/selection";
import { normalizeCellSel } from "../core/model/table-cells";
import { isTableEl } from "../core/model/table-structure";
import { deleteSelected, selectedToEnd } from "./actions";
import { canRead, canWrite, copyFromMenu, onMac, pasteFromMenu } from "./clipboard-menu";
import { cropId, endCrop } from "./crop";
import { closeGallery } from "./gallery";
import type { EditorInstance } from "./instance";
import { attachMenuClosing, openMenu, type MenuCommand } from "./menu-box";
import { cancelPainter } from "./painter";
import { hitId } from "./pointer";
import { isNode } from "./realm";
import { cellAt } from "./table-cells";
import { commitTextEdit } from "./text-edit";

/** A press that opens the menu and does nothing else: the right button, and on a Mac Ctrl with the left one. */
export const isMenuPress = (ed: EditorInstance, e: PointerEvent): boolean => e.button === 2 || (e.button === 0 && e.ctrlKey && onMac(ed));

/** With cells of a table selected, a press on that table keeps them, or takes the cell pressed when it is another one. */
function cellPressed(ed: EditorInstance, e: MouseEvent, hit: string | null): boolean {
	const sel = ed.cellSel;
	const el = ed.elements().find((x) => x.id === hit);
	if (!sel || !el || sel.id !== hit || !isTableEl(el)) return false;
	const at = cellAt(ed, el.id, e);
	if (at && (at.r < sel.r0 || at.r > sel.r1 || at.c < sel.c0 || at.c > sel.c1)) {
		ed.cellSel = normalizeCellSel(el, at.r, at.c, at.r, at.c);
		ed.setSelection(ed.selIds);
	}
	return true;
}

function commandsFor(ed: EditorInstance): MenuCommand[][] {
	const mac = onMac(ed);
	const paste: MenuCommand = { role: "menu-paste", label: ed.t("貼上"), keys: mac ? "⌘V" : "Ctrl+V", disabled: !canRead(ed), run: () => void pasteFromMenu(ed) };
	if (!ed.selIds.length) return [[paste]];
	const toEnd = (role: string, label: string, front: boolean): MenuCommand => ({ role, label: ed.t(label), disabled: atEnd(ed.elements(), ed.selIds, front), run: () => selectedToEnd(ed, front) });
	return [
		[{ role: "menu-copy", label: ed.t("複製"), keys: mac ? "⌘C" : "Ctrl+C", disabled: !canWrite(ed), run: () => void copyFromMenu(ed) }, paste],
		/* The Delete key takes the table and not the cells' text; a menu opened on a cell has to say so. */
		[{ role: "menu-delete", label: ed.t(ed.cellSel ? "刪除整張表格" : "刪除"), keys: mac ? "⌫" : "Del", disabled: false, run: () => deleteSelected(ed) }],
		[toEnd("menu-front", "移到最上層", true), toEnd("menu-back", "移到最下層", false)],
	];
}

/** Whether a drag is really going on. One that has only been pressed for (a long press on a touch screen) ends here. */
function dragging(ed: EditorInstance): boolean {
	const d = ed.drag;
	if (d && (d.type === "marquee" ? d.rect !== null : d.moved)) return true;
	ed.drag = null;
	return false;
}

function onContextMenu(ed: EditorInstance, e: MouseEvent): void {
	const { scroll, overlay } = ed.layout;
	const target = isNode(e.target) ? e.target : null;
	if ((ed.textEdit ?? ed.cellEdit)?.root?.contains(target)) return;
	if (target === scroll) {
		const box = scroll.getBoundingClientRect();
		const x = e.clientX - box.left;
		const y = e.clientY - box.top;
		if ((x >= scroll.clientWidth && x < box.width) || (y >= scroll.clientHeight && y < box.height)) return; // on a scrollbar
	}
	e.preventDefault();
	if (dragging(ed)) return;
	const hit = hitId(ed, e.target);
	if (ed.editing !== null) {
		/* The focus first, as with a press on the gray (canvas.ts): an input method then finishes what it is composing. */
		ed.focusEditor();
		commitTextEdit(ed);
	}
	closeGallery(ed);
	cancelPainter(ed);
	/* On a handle or another aid over the slide the menu is for what is selected. */
	if (!overlay.contains(target)) {
		const crop = cropId(ed);
		if (crop !== null && crop !== hit) endCrop(ed);
		if (!cellPressed(ed, e, hit)) {
			ed.propsState.clicked = true;
			ed.setSelection(menuSelection({ hitId: hit, selIds: ed.selIds, elements: ed.elements() }));
		}
	}
	openMenu(ed, ed.t(ed.selIds.length ? "選取物件的指令" : "投影片的指令"), commandsFor(ed), { left: e.clientX, top: e.clientY });
}

export function attachContextMenu(ed: EditorInstance): void {
	attachMenuClosing(ed);
	ed.listen(ed.layout.scroll, "contextmenu", (e) => onContextMenu(ed, e));
}
