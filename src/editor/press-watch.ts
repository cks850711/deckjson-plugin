/* The end of a press on a row of a list, when the list is not told of it (K24, K27). A row is dragged only once
 * the pointer has moved a few pixels up or down, and the list captures the pointer only then. A press that slides
 * out sideways and ends on the slide, outside the editor or outside the window would be remembered for ever: the
 * next pointer over the list, with no button down, would drag that row. The same goes for a capture that the
 * browser refuses or takes back.
 *
 * Whatever happens in the editor is seen on its root before the list sees it. The press is over when the pointer
 * is let go anywhere but in the list, moves with the button up, or presses again. A press that is over moves
 * nothing. */
import type { EditorInstance } from "./instance";
import { isNode } from "./realm";

/** Whether the pointer moves with its main button up. A finger has no such moves; events without a kind say nothing. */
const buttonUp = (e: PointerEvent): boolean => (e.pointerType === "mouse" || e.pointerType === "pen") && (e.buttons & 1) === 0;

/** Calls `end` when the press that `press` returns is over and `list` does not get to know. `end` leaves
 *  everything where it was. */
export function watchPress(ed: EditorInstance, list: HTMLElement, press: () => { readonly pointerId: number } | null, end: () => void): void {
	const mine = (e: PointerEvent): boolean => press()?.pointerId === e.pointerId;
	const watch = (type: "pointerdown" | "pointermove" | "pointerup" | "pointercancel", over: (e: PointerEvent) => boolean): void => {
		ed.listen(ed.root, type, (e) => {
			if (press() && over(e)) end();
		}, true);
	};
	const outside = (e: PointerEvent): boolean => mine(e) && !(isNode(e.target) && list.contains(e.target));
	watch("pointerup", outside);
	watch("pointercancel", outside);
	watch("pointermove", (e) => mine(e) && buttonUp(e));
	/* A second finger does not end the press of the first. A first finger has a new number each time. */
	watch("pointerdown", (e) => mine(e) || e.isPrimary);
}
