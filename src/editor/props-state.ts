/* What the property panel keeps between draws. Lives on the editor instance. */
import type { PanelRun } from "../core/model/runs";
import type { SizeRefs } from "./props-size";
import type { Editable } from "./text-edit";

/** The tabs of a text box's panel, in the order they are shown. */
export type PanelTab = "layout" | "content" | "paragraph" | "effects";

/** The colour buttons that open the palette; the picked colour goes to the one that opened it. */
export type ColorRole = "text-color" | "text-highlight" | "outline-color" | "glow-color";

/** Brings the controls up to date with the style at the selection, without building them again. */
export type PanelSync = (s: PanelRun, el: Editable) => void;

export interface PropsState {
	/** The colour button whose palette is open. */
	palette: ColorRole | null;
	/** The tab shown for text boxes and shapes. It is kept when another element is selected. */
	tab: PanelTab;
	/** What the panel was last built from, so it is rebuilt only when that changes. */
	key: string;
	/** Updates the text controls in place; null when no text panel is drawn. */
	sync: PanelSync | null;
	/** The width and height fields while one picture is selected (K12). */
	size: SizeRefs | null;
}

export const newPropsState = (): PropsState => ({ palette: null, tab: "content", key: "", sync: null, size: null });
