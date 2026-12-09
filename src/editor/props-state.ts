/* What the property panel keeps between draws. Lives on the editor instance. */
import type { DimUnit } from "../core/model/layout-props";
import { DEFAULT_PEN, type BorderPen } from "../core/model/table";
import type { PainterStyle } from "../core/model/painter";
import type { PanelRun } from "../core/model/runs";
import type { PageElement } from "../core/model/types";
import type { PaletteTab } from "./palette";
import type { Editable } from "./text-edit";

/** The tabs of an element's panel, in the order they are shown. */
export type PanelTab = "layout" | "content" | "structure" | "cells" | "paragraph" | "effects";

/** The tabs of the page panel (nothing selected): the page's own settings, and the tools. */
export type PageTab = "layout" | "content";

/** The colour buttons that open the palette; the picked colour goes to the one that opened it. */
export type ColorRole = "text-color" | "text-highlight" | "outline-color" | "glow-color" | "shadow-color" | "page-bg-color" | "fill-color" | "line-color" | "grad-stop-color" | "table-pen-color";

/** Which colour button the palette is open for: its role, and for the stops of a gradient the stop. */
export interface PaletteOwner {
	readonly role: ColorRole;
	readonly index: number;
}

/** Brings the controls up to date with the style at the selection, without building them again. */
export type PanelSync = (s: PanelRun, el: Editable) => void;

export interface PropsState {
	/** The colour button whose palette is open. */
	palette: PaletteOwner | null;
	/** The page the palette opens on: the one chosen last, for every button (K29). */
	paletteTab: PaletteTab;
	/** The tab the person chose; null until one is. It is kept when another element is selected, and
	 *  an element that has no such tab shows its layout tab meanwhile. */
	tab: PanelTab | null;
	/** The tab of the page panel, kept apart from the element tabs so that selecting and deselecting do not swap them. */
	pageTab: PageTab;
	/** A press on the slide has chosen a selection: until a tab is chosen the panel then opens on the
	 *  layout tab, as the reference does (a selection made by program opens on the text tab). */
	clicked: boolean;
	/** What the panel was last built from, so it is rebuilt only when that changes. */
	key: string;
	/** Updates the controls in place; null when no panel is drawn. */
	sync: PanelSync | null;
	/* Settings of the panel, not part of the deck (as in the reference they hold for every element
	   and last until the editor is closed). */
	dimUnit: DimUnit;
	ratioLock: boolean;
	fontSync: boolean;
	/** The scale slider also scales font sizes. */
	scaleFont: boolean;
	/** The element as it was when the scale slider was pressed; null when the slider is at rest. */
	scaleOrig: PageElement | null;
	/** The opacity slider has recorded its undo step for this drag. */
	opacityDirty: boolean;
	/** A yellow-dot slider has recorded its undo step for this drag (K18). */
	adjDirty: boolean;
	/** The style the format painter holds while it is armed (K28); null when it is not. */
	painter: PainterStyle | null;
	/** The pen the table border buttons draw with (K20); a setting of the panel like the units. */
	pen: BorderPen;
}

export const newPropsState = (): PropsState => ({
	palette: null,
	paletteTab: "designer",
	tab: null,
	pageTab: "layout",
	clicked: false,
	key: "",
	sync: null,
	dimUnit: "px",
	ratioLock: false,
	fontSync: false,
	scaleFont: true,
	scaleOrig: null,
	opacityDirty: false,
	adjDirty: false,
	painter: null,
	pen: { ...DEFAULT_PEN },
});
