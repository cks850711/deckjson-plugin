/* What the controls of the chart window's visual page do (C02). A change is one undo step recorded
 * before the option is touched; the field writes only its own cell (core chart-form.ts), the slide is
 * drawn again, and the page is drawn again after a tick, a list or a colour (typed text and numbers
 * leave it as it is, as in the reference: a field that only appears after a title is typed shows up at
 * the next draw). */
import { fitBubbleRoom } from "../core/export/chart-bubble-room";
import type { Field } from "../core/model/chart-form";
import { isRec, type Rec } from "../core/model/util";
import type { EditorInstance } from "./instance";
import { isPaletteTab, typedColor } from "./palette";
import { chartTarget, formKey, optionOf, type ChartUi } from "./chart-state";
import { drawVisual, tr } from "./chart-visual";

type Node = HTMLInputElement | HTMLSelectElement;

/** What changing `node` does to the option, as a write; null when the node is not one the field is changed by. */
function writeOf(f: Field, node: Node): ((op: Rec) => void) | null {
	switch (f.type) {
		case "check":
			return "checked" in node ? (op) => f.write(op, node.checked) : null;
		case "number": {
			const n = node.value === "" ? undefined : parseFloat(node.value);
			return (op) => f.write(op, n !== undefined && Number.isNaN(n) ? undefined : n);
		}
		case "text":
			return (op) => f.write(op, node.value.trim());
		case "select":
			return (op) => f.write(op, node.value);
		case "color":
			return null;
	}
}

async function confirmed(ed: EditorInstance, question: string): Promise<boolean> {
	return ed.services.confirm ? await ed.services.confirm(question) : false;
}

/** Writes `write` into the option of the chart the window is for, as one undo step, and draws again. `again` false keeps the page as it is. */
export function applyWrite(ed: EditorInstance, ui: ChartUi, write: (op: Rec) => void, again: boolean): void {
	const el = chartTarget(ed, ui);
	if (!el) return;
	ed.commitUndo();
	if (!isRec(el.option)) el.option = {};
	write(optionOf(el));
	fitBubbleRoom(optionOf(el), el);
	void ed.render();
	if (again) drawVisual(ed, ui);
	else ui.key = formKey(el);
}

/** A tick, list, number or text of the page was changed. */
export async function fieldChanged(ed: EditorInstance, ui: ChartUi, node: Node): Promise<void> {
	const field = ui.fields.get(node.dataset.key ?? "");
	const el = chartTarget(ed, ui);
	if (!field || !el) return;
	const write = writeOf(field, node);
	if (!write) return;
	if (field.type === "select" && field.ask) {
		const q = field.ask(optionOf(el), node.value);
		if (q !== null && !(await confirmed(ed, tr(ed, q)))) {
			drawVisual(ed, ui);
			return;
		}
	}
	/* The question took a while: the chart may be gone, or the window closed, meanwhile. */
	if (ui.modal.hidden || !chartTarget(ed, ui)) return;
	applyWrite(ed, ui, write, field.redraw);
}

/** A colour was picked for the field the palette is open for. */
function pickColor(ed: EditorInstance, ui: ChartUi, hex: string): void {
	const field = ui.palette === null ? undefined : ui.fields.get(ui.palette);
	ui.palette = null;
	if (field?.type === "color") applyWrite(ed, ui, (op) => field.write(op, hex), true);
	else drawVisual(ed, ui);
}

/** A button of the visual page was pressed: a colour field (opens or closes its palette) or something of the palette. */
export function pageClicked(ed: EditorInstance, ui: ChartUi, node: HTMLElement): void {
	const role = node.dataset.role;
	if (role === "chart-field" && node.dataset.type === "color") {
		const key = node.dataset.key ?? null;
		ui.palette = ui.palette === key ? null : key;
		drawVisual(ed, ui);
	} else if (role === "palette-tab") {
		if (isPaletteTab(node.dataset.tab)) ed.propsState.paletteTab = node.dataset.tab;
		drawVisual(ed, ui);
	} else if (role === "palette-swatch") {
		if (node.dataset.color) pickColor(ed, ui, node.dataset.color);
	} else if (role === "palette-apply") {
		const hex = typedColor(node.closest('[data-role="palette"]') ?? node);
		if (hex) pickColor(ed, ui, hex);
		else ed.services.notify?.(ed.t("請輸入 6 位十六進位色碼"));
	}
}
