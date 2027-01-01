/* What is still under way when undo or redo is asked for. A page or a layer being dragged stays where it was: the
 * lists are drawn again under the pointer, and the place it was aimed at is gone. What is typed in a field is a step
 * of its own, the first one to go back; so is what a slider of the panel has done so far. */
import type { EditorInstance } from "./instance";
import { endRowDrag } from "./layers-drag";
import { endPageDrag } from "./page-drag";
import { endSliderDrag } from "./props-range";
import { endRename } from "./sorter-rename";
import { leaveTyped } from "./typed-field";

export function beforeStep(ed: EditorInstance): void {
	endPageDrag(ed);
	endRowDrag(ed);
	endSliderDrag(ed);
	endRename(ed);
	leaveTyped(ed);
}
