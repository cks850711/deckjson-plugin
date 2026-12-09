/* What the whole-deck settings (K37) put on the canvas besides the page: the font variables on the
 * slide, the reserved zones as dashed boxes with their names, and a marker on the page number and
 * date previews that the core draws. The boxes are editing aids in the overlay, not part of the
 * slide, so a snapshot or an export never has them. Called at the end of every draw. */
import { h } from "./dom";
import { syncChartModal } from "./chart-modal";
import { syncDeckSettings } from "./deck-settings";
import type { EditorInstance } from "./instance";

const cssString = (name: string): string => `"${name.replace(/[\\"]/g, "\\$&")}"`;

function drawZones(ed: EditorInstance): void {
	const overlay = ed.layout.overlay;
	let layer = overlay.querySelector<HTMLElement>('[data-role="zone-layer"]');
	const zones = ed.deck.zones;
	if (!zones.length) {
		layer?.remove();
		return;
	}
	const key = JSON.stringify(zones);
	if (layer?.dataset.key === key) return;
	layer?.remove();
	layer = h(ed.doc, "div", { cls: "dje-zones", role: "zone-layer", attrs: { "data-key": key, "aria-hidden": "true" } });
	for (const z of zones) {
		const box = h(ed.doc, "div", { cls: "dje-zone", role: "safe-zone", attrs: { "data-zone": z.name } }, [h(ed.doc, "span", { text: z.name })]);
		box.style.cssText = `left:${String(z.x)}px;top:${String(z.y)}px;width:${String(z.w)}px;height:${String(z.h)}px;`;
		layer.appendChild(box);
	}
	overlay.prepend(layer);
}

export function drawDeckAids(ed: EditorInstance): void {
	const slide = ed.layout.slide;
	const f = ed.deck.fonts;
	slide.style.setProperty("--font-latin", cssString(f.latin));
	slide.style.setProperty("--font-ea", cssString(f.ea));
	slide.style.setProperty("--font-table", cssString(f.tableLatin));
	for (const n of Array.from(ed.layout.host.querySelectorAll<HTMLElement>(".pgnum"))) n.dataset.role = "page-number";
	drawZones(ed);
	syncDeckSettings(ed);
	syncChartModal(ed);
}
