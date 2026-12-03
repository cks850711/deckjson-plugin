/* The format painter (K28): the brush button in the panel's action row picks up the style of the
 * selected element; while it is armed every element pressed on the slide takes that style (as one
 * undo step each, the selection staying where it was) until Escape or a press on blank space puts
 * it down. The rules of what is taken are in the core (painter.ts); this file keeps the armed state
 * on the instance's property state and wires the two ways out. */
import { applyStyle, extractStyle } from "../core/model/painter";
import type { EditorInstance } from "./instance";
import { panelTarget } from "./props-tabs";
import { commitTextEdit } from "./text-edit";

/** Arms the painter with the style of the element the panel is showing. */
export function armPainter(ed: EditorInstance): void {
	/* Text that is being edited is read back into the deck first, so its style is what is on screen. */
	if (ed.textEdit || ed.cellEdit) commitTextEdit(ed);
	const el = panelTarget(ed);
	if (!el) return;
	ed.propsState.painter = extractStyle(el);
	refresh(ed);
}

/** Puts the painter down; false when it was not armed. */
export function cancelPainter(ed: EditorInstance): boolean {
	if (!ed.propsState.painter) return false;
	ed.propsState.painter = null;
	refresh(ed);
	return true;
}

/** A press on the slide while the painter is armed: an element takes the style, blank space puts the
 *  painter down. The press does not select or drag anything. */
export function paintPress(ed: EditorInstance, id: string | null): void {
	const style = ed.propsState.painter;
	if (!style) return;
	const el = id === null ? undefined : ed.elements().find((x) => x.id === id);
	if (!el) {
		cancelPainter(ed);
		return;
	}
	ed.commitUndo();
	applyStyle(el, style);
	void ed.render();
}

/** Shows the armed state: the cursor over the slide and the brush button (drawn again through the
 *  selection, which also refreshes the panel). */
function refresh(ed: EditorInstance): void {
	ed.layout.slide.classList.toggle("dje-painting", ed.propsState.painter !== null);
	ed.setSelection(ed.selIds);
}
