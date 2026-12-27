// @vitest-environment happy-dom
/* Every box and list of the editor says what it is: a tooltip, a name for a screen reader, a hint
 * inside it, or a label around it. */
import { describe, expect, it } from "vitest";
import { cleanUp, open, role, tick } from "./view-helpers";

cleanUp();

const PNG = "data:image/png;base64,AAAA";
const box = (id: string, type: string, more: Record<string, unknown>) => ({ id, type, x: 100, y: 100, w: 300, h: 200, ...more });
const OBJECTS = [
	box("text", "text", { paras: [{ runs: [{ text: "a" }] }] }),
	box("shape", "shape", { shape: "roundRect" }),
	box("image", "image", { natW: 400, natH: 200, dataUrl: PNG }),
	box("table", "table", { colW: [150, 150], rowH: [40, 40], cells: [[{ text: "a" }, { text: "b" }], [{ text: "c" }, { text: "d" }]] }),
	box("chart", "chart", { option: { xAxis: { type: "category", data: ["a"] }, yAxis: {}, series: [{ type: "bar", data: [1] }] } }),
];

const named = (el: Element): boolean => ["aria-label", "title", "placeholder"].some((a) => !!el.getAttribute(a)) || !!el.closest("label")?.textContent?.trim();

function sweep(mute: Set<string>): void {
	for (const el of Array.from(document.body.querySelectorAll("input, select, textarea"))) {
		if (el.getAttribute("type") === "file" || el.closest("[hidden]")) continue;
		if (!named(el)) mute.add(`${el.tagName.toLowerCase()}[${el.getAttribute("data-role") ?? el.className}]`);
	}
}

describe("names of boxes and lists", () => {
	it("no box or list in the panels and windows is without a name", async () => {
		const { ed, root } = await open({ lang: "en" });
		ed.deck.pages[0]?.elements.push(...(structuredClone(OBJECTS) as never[]));
		ed.deck.zones.push({ name: "Logo", x: 0, y: 0, w: 100, h: 100 });
		const mute = new Set<string>();
		const press = async (r: string): Promise<void> => {
			(role<HTMLElement>(root, r) ?? document.body.querySelector<HTMLElement>(`[data-role="${r}"]`))?.click();
			await tick();
			sweep(mute);
		};
		const show = async (ids: string[]): Promise<void> => {
			ed.selIds = ids;
			await ed.render();
			await tick();
			sweep(mute);
			for (const tab of Array.from(root.querySelectorAll<HTMLElement>('[data-role="prop-tab"]')).map((t) => t.dataset.tab ?? "")) {
				await press("prop-tab");
				root.querySelector<HTMLElement>(`[data-role="prop-tab"][data-tab="${tab}"]`)?.click();
				await tick();
				sweep(mute);
			}
		};
		await show([]);
		for (const el of OBJECTS) await show([el.id]);
		await show([]);
		for (const [open_, close] of [["deck-open", "deck-close"], ["json-open", "json-close"], ["grid-more", "grid-more"], ["page-json-open", "page-json-close"]] as const) {
			await press(open_);
			await press(close);
		}
		await show(["chart"]);
		await press("chart-edit");
		expect([...mute]).toEqual([]);
	}, 120_000);
});
