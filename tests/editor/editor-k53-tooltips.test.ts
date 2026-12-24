// @vitest-environment happy-dom
/* Obsidian shows a tooltip for the closest ancestor of the pointer that has an aria-label, unless the
 * computed value of --no-tooltip on that element is "true" (its app.js, 1.13.7). The four regions of the
 * editor are named for screen readers that way, so hovering the slide or a blank spot of a panel popped
 * the region's name. The rule is replayed here against the shipped style sheet. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cleanUp, open, role } from "./view-helpers";

cleanUp();

const css = readFileSync("src/editor/editor.css", "utf8");

function styled(): void {
	const style = document.createElement("style");
	style.textContent = css;
	document.head.replaceChildren(style);
}

/** What Obsidian would pop up with the pointer over `target`; null for nothing. */
function tooltipOver(target: Element): string | null {
	const named = target.closest("[aria-label]");
	if (!named || getComputedStyle(named).getPropertyValue("--no-tooltip").trim() === "true") return null;
	return named.getAttribute("aria-label");
}

const REGIONS = [
	["slide", "投影片", "Slide"],
	["toolbar", "工具列", "Toolbar"],
	["page-panel", "頁面清單", "Pages"],
	["props", "屬性面板", "Properties"],
] as const;

describe("K53 hovering a region does not pop its name up", () => {
	it("K53 the slide, what is drawn on it and the blank of each panel show no tooltip", async () => {
		const { ed, root } = await open();
		styled();
		for (const [r] of REGIONS) expect(tooltipOver(role(root, r) as Element), r).toBeNull();
		for (const box of Array.from(ed.layout.host.querySelectorAll(".el"))) expect(tooltipOver(box)).toBeNull();
		expect(tooltipOver(ed.layout.overlay)).toBeNull();
	});

	it("K53 a screen reader still gets the name of each region, in both languages", async () => {
		for (const lang of ["zh", "en"] as const) {
			const { root } = await open({ lang });
			for (const [r, zh, en] of REGIONS) expect(role(root, r)?.getAttribute("aria-label"), r).toBe(lang === "zh" ? zh : en);
		}
	});

	it("K53 the controls inside those regions keep their own tooltips", async () => {
		const { root } = await open();
		styled();
		const inside = REGIONS.flatMap(([r]) => (r === "slide" ? [] : Array.from((role(root, r) as Element).querySelectorAll("[aria-label]"))));
		expect(inside.length).toBeGreaterThan(3);
		for (const n of inside) expect(tooltipOver(n), n.outerHTML.slice(0, 80)).toBe(n.getAttribute("aria-label"));
	});
});
