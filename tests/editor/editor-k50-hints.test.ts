// @vitest-environment happy-dom
/* The notes under the canvas are read in full: they share a box at the left of the bar, wrap onto more
 * lines when they do not fit and are never cut with an ellipsis. The test DOM computes no layout, so this
 * reads the structure and the style sheet; what it looks like is checked in a browser. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cleanUp as cleanUpHints, open as openHints } from "./break-hint-helpers";
import { cleanUp, fireResize, open, role, sizeArea, zoomInput } from "./view-helpers";
import { openView } from "../../src/editor/index";

cleanUp();
cleanUpHints();

const css = readFileSync("src/editor/editor.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
/* the rules outside the @container blocks */
const base = css.replace(/@container[^{]*\{(?:[^{}]*\{[^{}]*\})*\s*\}/g, "");

/** The declarations of every base rule that applies to `el`, later ones winning. */
function declared(el: Element): Record<string, string> {
	const out: Record<string, string> = {};
	for (const m of base.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
		const sels = (m[1] ?? "").split(",").map((s) => s.trim()).filter((s) => !s.startsWith("@") && !s.includes("::"));
		if (!sels.some((s) => el.matches(s))) continue;
		for (const d of (m[2] ?? "").split(";")) {
			const at = d.indexOf(":");
			if (at > 0) out[d.slice(0, at).trim()] = d.slice(at + 1).trim();
		}
	}
	return out;
}

const NOTES = ["link-bar", "font-warn", "break-hint", "overflow-hint"];
const node = (root: Element, r: string) => role<HTMLElement>(root, r) as HTMLElement;

describe("K50 the notes under the canvas are read in full", () => {
	it("K50 the four notes share one box at the left of the bar, and the zoom and grid controls are beside it", async () => {
		const { root } = await openHints();
		const bar = node(root, "view-bar");
		const box = bar.firstElementChild as HTMLElement;
		expect(box.dataset.role).toBe("notes");
		expect(Array.from(box.children).map((c) => (c as HTMLElement).dataset.role)).toEqual(NOTES);
		for (const r of ["fit-page", "fit-width", "zoom-input", "zoom-slider", "grid-toggle", "grid-snap-toggle"]) {
			expect(box.contains(node(root, r)), r).toBe(false);
			expect(bar.contains(node(root, r)), r).toBe(true);
		}
	});

	it("K50 no note, and no text inside one, is cut off or kept on one line", async () => {
		const { root } = await openHints();
		for (const r of [...NOTES, "link-bar-text", "notes"]) {
			const d = declared(node(root, r));
			expect(d["text-overflow"], r).toBeUndefined();
			expect(d["white-space"] ?? "normal", r).toBe("normal");
			expect(d.overflow ?? "visible", r).toBe("visible");
		}
	});

	it("K50 the box puts a note that does not fit on the next line, and a note wider than the box wraps inside itself", async () => {
		const { root } = await openHints();
		const box = declared(node(root, "notes"));
		expect(box.display).toBe("flex");
		expect(box["flex-wrap"]).toBe("wrap");
		expect(box["min-width"]).toBe("0");
		for (const r of NOTES) {
			const d = declared(node(root, r));
			expect(d["max-width"], r).toBe("100%");
			expect(d["min-width"], r).toBe("0");
			expect(d.height, r).toBe("auto");
			expect(d["overflow-wrap"], r).toBe("anywhere");
		}
		expect(declared(node(root, "link-bar"))["flex-wrap"]).toBe("wrap");
	});

	it("K50 each note has a mark at its left that sets it apart from the one before", async () => {
		const { root } = await openHints();
		for (const r of NOTES) expect(declared(node(root, r))["border-left"], r).toMatch(/^2px solid /);
	});

	it("K50 the bar is 28 px when it holds no note, grows with them, and keeps the controls at the bottom", async () => {
		const { root } = await openHints();
		const bar = declared(node(root, "view-bar"));
		expect(bar["min-height"]).toBe("28px");
		expect(bar.height).toBeUndefined();
		expect(bar["align-items"]).toBe("flex-end");
	});

	it("K50 in a narrow column the controls close up, so a bar without notes stays one row", () => {
		const tight = css.slice(css.indexOf("@container (max-width: 519px)"));
		expect(tight).toMatch(/\.dje-viewbar \{[^}]*column-gap: 2px;/);
		expect(tight).toMatch(/\.dje-viewbar \.dje-vb \{[^}]*padding: 0 4px;/);
	});

	it("K50 when the bar grows and the canvas gets lower, the whole-slide view is worked out again", async () => {
		const { ed, root } = await open();
		const area = { w: 1000, h: 500 };
		sizeArea(ed, area);
		openView(ed, null);
		expect(zoomInput(root).value).toBe("65");
		area.h = 420;
		fireResize();
		expect(zoomInput(root).value).toBe("53");
	});

	it("K50 the notes are not counted again while something is being dragged, so the canvas does not move under the pointer", async () => {
		const { ed, root } = await openHints();
		const settle = () => new Promise((r) => setTimeout(r, 350));
		await settle();
		const hint = node(root, "break-hint");
		expect(hint.textContent).toContain("3");
		ed.drag = { type: "marquee", pointerId: 1, ox: 0, oy: 0, add: false, base: [], rect: null };
		(ed.deck.pages[1] as { elements: unknown[] }).elements.length = 0;
		await ed.render();
		await settle();
		expect(hint.textContent).toContain("3");
		ed.drag = null;
		await settle();
		expect(hint.textContent).toContain("2");
	});
});
