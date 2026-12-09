/* What the panel's controls do. A control is found by its `data-role`; the tables below map a
 * role to the change it makes (the layout and effects tabs' own are in props-layout.ts and
 * props-effects.ts). Run and paragraph styles go through applyFormat() (the selected
 * characters while editing, the whole box otherwise), settings of the box itself through
 * applyBox(); both are one undo step. */
import { VERT_MODES } from "../core/model/constants";
import { runOpt } from "../core/model/runs";
import { GLOW_DEFAULT, NUM_FIELDS, OUTLINE_DEFAULT, bulletOf, fieldValue, fontFaceValue, lineSpacingValue, shiftBullet, type NumSpec, type ToggleKind } from "../core/model/text-props";
import { cloneJson, own } from "../core/model/util";
import type { EditorInstance } from "./instance";
import { EFFECT_CHANGES, setShadow } from "./props-effects";
import { CHART_CHANGES, chartPressed } from "./props-chart";
import { IMAGE_CHANGES, imagePressed } from "./props-image";
import { VIDEO_CHANGES, videoPressed } from "./props-video";
import { masterPressed } from "./master";
import { pageJsonPressed } from "./page-json";
import { armPainter } from "./painter";
import { LAYOUT_CHANGES, layoutPressed } from "./props-layout";
import { MULTI_CHANGES, multiLength, multiPressed } from "./props-multi";
import { cellColor, cellPressed } from "./props-cells";
import { pagePressed, setPageBgColor } from "./props-page";
import { tablePressed } from "./props-table";
import { SHAPE_CHANGES, setShapeColor, shapePressed } from "./props-shape";
import type { ColorRole, PanelTab } from "./props-state";
import { MAX_SIZE_PT, multiTarget } from "./props-tabs";
import { applyBox, applyCharFormat, applyFormat, panelState, toggleFormat } from "./text-edit";

export type Redraw = (ed: EditorInstance) => void;

const TOGGLES: Readonly<Record<string, ToggleKind>> = {
	"text-bold": "bold",
	"text-italic": "italic",
	"text-underline": "underline",
	"text-strike": "strike",
	"text-sup": "sup",
	"text-sub": "sub",
};

const COLORS: readonly ColorRole[] = ["text-color", "text-highlight", "outline-color", "glow-color", "shadow-color", "page-bg-color", "fill-color", "line-color", "grad-stop-color", "table-pen-color"];
const TABS: readonly PanelTab[] = ["layout", "content", "structure", "cells", "paragraph", "effects"];

/** Sets the colour that the palette opened by `role` stands for (`index`: which stop of a gradient).
 *  `hex` is undefined for "none". */
export function setColor(ed: EditorInstance, role: ColorRole, hex: string | undefined, index = 0): void {
	if (cellColor(ed, role, hex)) return;
	const s = panelState(ed);
	switch (role) {
		case "text-color":
			if (hex) applyCharFormat(ed, (r) => void (r.color = hex));
			break;
		case "text-highlight":
			applyFormat(ed, runOpt("highlight", hex));
			break;
		case "outline-color":
			if (hex) applyFormat(ed, runOpt("outline", { ...OUTLINE_DEFAULT, ...s?.outline, color: hex }));
			break;
		case "glow-color":
			if (hex) applyFormat(ed, runOpt("glow", { ...GLOW_DEFAULT, ...s?.glow, color: hex }));
			break;
		case "shadow-color":
			if (hex) setShadow(ed, { color: hex });
			break;
		case "page-bg-color":
			if (hex) setPageBgColor(ed, hex);
			break;
		case "fill-color":
		case "line-color":
		case "grad-stop-color":
			setShapeColor(ed, role, hex, index);
			break;
	}
}

/** The font size field: not a number above 0 puts the old value back (through `restore`). */
export function setSize(ed: EditorInstance, field: HTMLInputElement, restore: Redraw): void {
	const v = Number(field.value);
	if (!Number.isFinite(v) || v <= 0 || field.value.trim() === "") {
		restore(ed);
		return;
	}
	const sizePt = Math.min(MAX_SIZE_PT, v);
	applyCharFormat(ed, (r) => void (r.sizePt = sizePt));
}

/** A numeric field: what is typed is limited as the field's spec says, then handed on. */
const numeric = (spec: NumSpec, apply: (ed: EditorInstance, v: number) => void): ((ed: EditorInstance, node: HTMLInputElement | HTMLSelectElement) => void) => (ed, node) => apply(ed, fieldValue(node.value, spec));

const setPara = (ed: EditorInstance, key: "spaceBefore" | "spaceAfter", v: number): void =>
	applyFormat(ed, (_r, p) => {
		if (v > 0) p[key] = v;
		else delete p[key];
	});

type Change = (ed: EditorInstance, node: HTMLInputElement | HTMLSelectElement) => void;

/** The four length fields are in the panel of one element and in that of a selection; a field acts
 *  on whichever is shown. */
const LENGTHS = ["pos-x", "pos-y", "size-w", "size-h"].map((role): [string, Change] => {
	const one = LAYOUT_CHANGES.get(role);
	const many = multiLength(role);
	return [role, (ed, node) => (multiTarget(ed) ? many(ed, node) : one?.(ed, node))];
});

/** What a changed field or checkbox does, by role. */
export const CHANGES: ReadonlyMap<string, Change> = new Map<string, Change>([
	["line-spacing", (ed, n) => {
		const v = lineSpacingValue(n.value);
		applyBox(ed, (el) => {
			if (v === undefined) delete el.lineSpacing;
			else el.lineSpacing = v;
		});
	}],
	["text-inset", numeric(NUM_FIELDS.inset, (ed, v) => applyBox(ed, (el) => {
		if (v > 0) el.inset = v;
		else delete el.inset;
	}))],
	["char-spacing", numeric(NUM_FIELDS.charSpacing, (ed, v) => applyFormat(ed, runOpt("charSpacing", v || undefined)))],
	["font-face", (ed, n) => applyFormat(ed, runOpt("fontFace", fontFaceValue(n.value)))],
	["outline-width", numeric(NUM_FIELDS.outlineWidth, (ed, v) => applyFormat(ed, runOpt("outline", { ...OUTLINE_DEFAULT, ...panelState(ed)?.outline, size: v })))],
	["glow-size", numeric(NUM_FIELDS.glowSize, (ed, v) => applyFormat(ed, runOpt("glow", { ...GLOW_DEFAULT, ...panelState(ed)?.glow, size: v })))],
	["para-before", numeric(NUM_FIELDS.spaceBefore, (ed, v) => setPara(ed, "spaceBefore", v))],
	["para-after", numeric(NUM_FIELDS.spaceAfter, (ed, v) => setPara(ed, "spaceAfter", v))],
	["no-wrap", (ed, n) => applyBox(ed, (el) => {
		if ((n as HTMLInputElement).checked) el.nowrap = true;
		else delete el.nowrap;
	})],
	["text-direction", (ed, n) => applyBox(ed, (el) => {
		if (own(VERT_MODES, n.value)) el.vert = n.value;
		else delete el.vert;
	})],
	["text-outline", (ed, n) => applyFormat(ed, runOpt("outline", (n as HTMLInputElement).checked ? { ...OUTLINE_DEFAULT } : undefined))],
	["text-glow", (ed, n) => applyFormat(ed, runOpt("glow", (n as HTMLInputElement).checked ? { ...GLOW_DEFAULT } : undefined))],
	...LAYOUT_CHANGES,
	...LENGTHS,
	...MULTI_CHANGES,
	...SHAPE_CHANGES,
	...IMAGE_CHANGES,
	...CHART_CHANGES,
	...VIDEO_CHANGES,
	...EFFECT_CHANGES,
]);

const ALIGNS = ["left", "center", "right"];
const VALIGNS = ["top", "middle", "bottom"];

function setBullet(ed: EditorInstance, type: string | undefined): void {
	if (type !== "none" && type !== "bullet" && type !== "number") return;
	const v = bulletOf(type, panelState(ed)?.bullet);
	applyFormat(ed, (_r, p) => {
		if (v) p.bullet = cloneJson(v);
		else delete p.bullet;
	});
}

function shiftLevel(ed: EditorInstance, dir: string | undefined): void {
	const shown = panelState(ed)?.bullet;
	if (!shown || (dir !== "in" && dir !== "out")) return;
	const v = shiftBullet(shown, dir);
	applyFormat(ed, (_r, p) => void (p.bullet = cloneJson(v)));
}

/** What a pressed button does. Colour buttons and tabs are handled by the panel itself (props.ts),
 *  which owns the palette and the tab; this returns false for them. */
export function pressed(ed: EditorInstance, role: string, node: HTMLElement): boolean {
	if (cellPressed(ed, role, node)) return true;
	if (pagePressed(ed, role, node)) return true;
	if (masterPressed(ed, role)) return true;
	if (pageJsonPressed(ed, role)) return true;
	if (imagePressed(ed, role, node)) return true;
	if (videoPressed(ed, role)) return true;
	if (chartPressed(ed, role)) return true;
	const toggle = own(TOGGLES, role);
	if (toggle) toggleFormat(ed, toggle);
	else if (role === "text-highlight-none") setColor(ed, "text-highlight", undefined);
	else if (role === "text-align" && ALIGNS.includes(node.dataset.align ?? "")) {
		const a = node.dataset.align;
		applyFormat(ed, (_r, p) => void (p.align = a));
	} else if (role === "text-valign" && VALIGNS.includes(node.dataset.valign ?? "")) {
		const v = node.dataset.valign;
		applyBox(ed, (el) => void (el.valign = v));
	} else if (role === "bullet-type") setBullet(ed, node.dataset.type);
	else if (role === "bullet-level") shiftLevel(ed, node.dataset.dir);
	else if (role === "format-painter") armPainter(ed);
	else if (shapePressed(ed, role, node)) return true;
	else if (multiPressed(ed, role, node)) return true;
	else if (tablePressed(ed, role)) return true;
	else return layoutPressed(ed, role, node);
	return true;
}

export const isColorRole = (role: string | undefined): role is ColorRole => COLORS.includes(role as ColorRole);
export const isTab = (v: string | undefined): v is PanelTab => TABS.includes(v as PanelTab);
