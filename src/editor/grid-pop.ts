/* The grid settings panel (K30): a small panel that opens above the floating bar from the arrow next to
 * the grid button. It holds the switches, the four common sizes, a custom size with its unit, the
 * intervals of the fine and thick lines, the colour (the palette opens inside the panel, so every
 * swatch can be reached) and the reset button.
 *
 * Unlike the reference, a box that held a value the settings could not take (an interval over 200, a
 * size over 800 pixels) shows the value that was kept, not what was typed. */
import { GRID_RESET, GRID_UNITS, MM_PX, clampInterval, isGridUnit, sizeFromUnit, sizeInUnit, type GridSettings } from "../core/model/grid";
import { h } from "./dom";
import type { EditorInstance } from "./instance";
import { buildPalette, isPaletteTab, seedPalette, syncCode, typedColor } from "./palette";

/** What the panel needs from the grid: change the settings, and say when it was opened or closed. */
export interface PopHooks {
	apply(patch: Partial<GridSettings>): void;
	toggled(): void;
}

const PRESETS = [1, 2, 5, 10];
const role = (n: Element): string | undefined => n.closest<HTMLElement>("[data-role]")?.dataset.role;

function field(ed: EditorInstance, r: string, title: string, attrs: Record<string, string>): HTMLInputElement {
	return h(ed.doc, "input", { cls: "dje-prop-size", role: r, attrs: { type: "number", step: "any", title: ed.t(title), ...attrs } });
}

function check(ed: EditorInstance, r: string, label: string, tip: string): HTMLElement {
	const box = h(ed.doc, "input", { role: r, attrs: { type: "checkbox" } });
	return h(ed.doc, "label", { cls: "dje-prop-check", attrs: { title: ed.t(tip) } }, [box, ed.doc.createTextNode(ed.t(label))]);
}

function build(ed: EditorInstance): HTMLElement {
	const d = ed.doc;
	const t = ed.t;
	const row = (...kids: Node[]) => h(d, "div", { cls: "dje-prop-row" }, kids);
	const unit = (text: string) => h(d, "span", { cls: "dje-prop-unit", text: t(text) });
	const presets = PRESETS.map((mm) => h(d, "button", { cls: "dje-prop-btn", role: "grid-preset", text: `${String(mm)}mm`, attrs: { type: "button", "data-size": String(mm), title: t("格距 {0}mm", mm) } }));
	const units = Object.keys(GRID_UNITS).map((u) => h(d, "option", { text: u, attrs: { value: u } }));
	const color = h(d, "button", { cls: "dje-prop-swatch", role: "grid-color", attrs: { type: "button", title: t("選色（設計師精選／Open Color／全色域）") } });
	const reset = h(d, "button", { cls: "dje-prop-btn", role: "grid-reset", text: t("重設"), attrs: { type: "button", title: t("回到預設（5mm／5／10／#ADB5BD）") } });
	return h(d, "div", { cls: "dje-gridpop", role: "grid-pop", attrs: { hidden: "" } }, [
		h(d, "b", { cls: "dje-gp-title", text: t("格線（檢視設定）") }),
		row(check(ed, "grid-pop-on", "顯示格線", "原點在投影片左上角；一格虛線、每 N 格細實線、每 M 格粗實線"), check(ed, "grid-pop-snap", "吸附格線", "移動吸左緣與上緣；拖白點縮放吸四邊")),
		row(...presets),
		row(h(d, "label", { text: t("格距") }), field(ed, "grid-size", "格距", { min: "0.1" }), h(d, "select", { cls: "dje-prop-size", role: "grid-unit" }, units)),
		row(h(d, "label", { text: t("細線") }), field(ed, "grid-sub", "每幾格畫一條細實線", { min: "1", max: "200" }), unit("格"), h(d, "label", { text: t("粗線") }), field(ed, "grid-major", "每幾格畫一條粗實線", { min: "1", max: "200" }), unit("格")),
		row(h(d, "label", { text: t("顏色") }), color, reset),
		h(d, "div", { cls: "dje-gp-pal", role: "grid-palette" }),
		h(d, "div", { cls: "dje-prop-unit", text: t("格線只在畫布上：不匯出、不進快照、不寫進 .deck 檔。單位對照：1mm ≈ 3.78px。") }),
	]);
}

const q = <T extends HTMLElement>(pop: HTMLElement, r: string): T | null => pop.querySelector<T>(`[data-role="${r}"]`);

/** Brings the panel's boxes up to date with the settings. A box being typed into is left alone unless
 *  `force` (the entry that was just made: it shows what was kept). */
export function syncGridPop(ed: EditorInstance, force = false): void {
	const st = ed.gridState;
	const pop = st.pop;
	if (!pop || pop.hidden) return;
	const g = st.settings;
	const set = (r: string, v: string): void => {
		const box = q<HTMLInputElement>(pop, r);
		if (box && (force || ed.doc.activeElement !== box)) box.value = v;
	};
	const on = q<HTMLInputElement>(pop, "grid-pop-on");
	const snap = q<HTMLInputElement>(pop, "grid-pop-snap");
	if (on) on.checked = g.on;
	if (snap) {
		snap.checked = g.snap;
		snap.disabled = !g.on;
		snap.closest("label")?.classList.toggle("dje-off", !g.on);
	}
	const mm = g.size / MM_PX;
	for (const b of Array.from(pop.querySelectorAll<HTMLElement>('[data-role="grid-preset"]'))) {
		const lit = Math.abs(mm - Number(b.dataset.size)) < 1e-6;
		if (lit) b.dataset.on = "true";
		else delete b.dataset.on;
		b.classList.toggle("dje-on", lit);
	}
	set("grid-size", String(sizeInUnit(g.size, st.unit)));
	set("grid-sub", String(g.sub));
	set("grid-major", String(g.major));
	const unit = q<HTMLSelectElement>(pop, "grid-unit");
	if (unit) unit.value = st.unit;
	const swatch = q<HTMLElement>(pop, "grid-color");
	if (swatch) swatch.style.background = `#${g.color}`;
}

/** Shows the palette in the panel, or takes it away. */
function drawPalette(ed: EditorInstance): void {
	const st = ed.gridState;
	const slot = st.pop ? q(st.pop, "grid-palette") : null;
	if (!slot) return;
	if (!st.palette) {
		slot.replaceChildren();
		return;
	}
	const pal = buildPalette(ed.doc, { tab: ed.propsState.paletteTab, t: ed.t });
	seedPalette(pal, st.settings.color);
	slot.replaceChildren(pal);
}

function setOpen(ed: EditorInstance, open: boolean, hooks: PopHooks): void {
	const st = ed.gridState;
	if (!st.pop) return;
	st.pop.hidden = !open;
	if (open) syncGridPop(ed, true);
	else st.palette = false;
	drawPalette(ed);
	hooks.toggled();
}

function pickColor(ed: EditorInstance, hex: string, hooks: PopHooks): void {
	ed.gridState.palette = false;
	hooks.apply({ color: hex });
	drawPalette(ed);
}

function press(ed: EditorInstance, node: HTMLElement, hooks: PopHooks): void {
	const r = role(node);
	if (r === "grid-preset") hooks.apply({ size: Number(node.closest<HTMLElement>("[data-size]")?.dataset.size) * MM_PX });
	else if (r === "grid-reset") hooks.apply({ ...GRID_RESET });
	else if (r === "grid-color") {
		ed.gridState.palette = !ed.gridState.palette;
		drawPalette(ed);
	} else if (r === "palette-tab") {
		const tab = node.closest<HTMLElement>("[data-tab]")?.dataset.tab;
		if (isPaletteTab(tab)) {
			ed.propsState.paletteTab = tab;
			drawPalette(ed);
		}
	} else if (r === "palette-swatch") {
		const hex = node.closest<HTMLElement>("[data-color]")?.dataset.color;
		if (hex) pickColor(ed, hex, hooks);
	} else if (r === "palette-apply") {
		const code = typedColor(node.closest('[data-role="palette"]') ?? node);
		if (code) pickColor(ed, code, hooks);
		else ed.services.notify?.(ed.t("請輸入 6 位十六進位色碼"));
	}
}

/** What a box of the panel commits when it is entered. */
function commit(ed: EditorInstance, box: HTMLInputElement | HTMLSelectElement, hooks: PopHooks): void {
	const st = ed.gridState;
	const g = st.settings;
	const r = role(box);
	if (box instanceof ed.win.HTMLInputElement && box.type === "checkbox") {
		hooks.apply(r === "grid-pop-on" ? { on: box.checked } : { snap: box.checked });
		return;
	}
	if (r === "grid-unit" && isGridUnit(box.value)) st.unit = box.value;
	else if (r === "grid-size") {
		const px = sizeFromUnit(box.value.trim() === "" ? Number.NaN : Number(box.value), st.unit);
		if (px !== null) hooks.apply({ size: px });
	} else if (r === "grid-sub") hooks.apply({ sub: clampInterval(Number(box.value), g.sub) });
	else if (r === "grid-major") hooks.apply({ major: clampInterval(Number(box.value), g.major) });
	syncGridPop(ed, true);
}

/** Builds the panel over the floating bar and wires it to the arrow `more`. */
export function attachGridPop(ed: EditorInstance, more: HTMLElement, hooks: PopHooks): void {
	const pop = build(ed);
	ed.gridState.pop = pop;
	ed.layout.stagecol.appendChild(pop);
	ed.listen(more, "click", () => setOpen(ed, pop.hidden, hooks));
	ed.listen(pop, "click", (e) => {
		const node = e.target instanceof ed.win.Element ? e.target.closest<HTMLElement>("button") : null;
		if (node) press(ed, node, hooks);
	});
	ed.listen(pop, "change", (e) => {
		const t = e.target;
		if (t instanceof ed.win.HTMLInputElement || t instanceof ed.win.HTMLSelectElement) commit(ed, t, hooks);
	});
	ed.listen(pop, "input", (e) => {
		if (e.target instanceof ed.win.HTMLInputElement && e.target.dataset.role === "palette-color-input") syncCode(e.target);
	});
	/* A button takes no focus (text being edited keeps it), nor does a checkbox. */
	ed.listen(pop, "mousedown", (e) => {
		if (e.target instanceof ed.win.Element && e.target.closest("button, input[type=checkbox]")) e.preventDefault();
	});
	/* A press anywhere else in the editor closes the panel; the arrow decides for itself. */
	ed.listen(ed.root, "pointerdown", (e) => {
		if (pop.hidden || !(e.target instanceof ed.win.Element)) return;
		if (e.target.closest('[data-role="grid-pop"], [data-role="grid-more"]')) return;
		setOpen(ed, false, hooks);
	}, true);
}
