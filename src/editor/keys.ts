/* Keys the shell passes in while this editor's tab is active (Obsidian's Scope, or a test page
 * listening on its document). Keys typed into a field, or while text is edited in place, belong
 * to that field and are left alone. */
import { nudgeOffset } from "../core/model/selection";
import type { EditorInstance } from "./instance";

function inField(ed: EditorInstance): boolean {
	if (ed.editing !== null) return true;
	const a = ed.doc.activeElement;
	if (!a) return false;
	return /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || (a instanceof ed.win.HTMLElement && a.isContentEditable);
}

export function handleKey(ed: EditorInstance, e: KeyboardEvent): boolean {
	const field = inField(ed);
	if (e.key === "Escape") {
		if (field || !ed.selIds.length) return false;
		ed.setSelection([]);
		return true;
	}
	if (field || !ed.selIds.length) return false;
	/* As in the reference, modifiers other than Shift are not checked yet: K02 adds that. */
	const off = nudgeOffset(e.key, e.shiftKey);
	if (!off) return false;
	e.preventDefault();
	const els = ed.selected();
	for (const el of els) {
		el.x = Number(el.x) + off[0];
		el.y = Number(el.y) + off[1];
	}
	ed.placeBoxes(els);
	ed.setSelection(ed.selIds);
	return true;
}
