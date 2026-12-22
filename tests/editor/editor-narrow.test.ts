// @vitest-environment happy-dom
/* Narrow windows (about 700 pixels, measured in Obsidian): the toolbar ran past the window, and in the bar
 * under the canvas the link reminder's text had no width left and its last button lay under the zoom
 * controls. The test environment computes no layout, so these read the style sheet and the structure. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cleanUp, open, role } from "./view-helpers";

cleanUp();

const css = readFileSync("src/editor/editor.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** The bodies of the rules whose selector list holds a selector ending in `end`, joined. */
function rules(end: string, sheet = css): string {
	return [...sheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
		.filter((m) => (m[1] ?? "").split(",").some((s) => s.trim().endsWith(end)))
		.map((m) => m[2] ?? "")
		.join("\n");
}

/** The inside of the @container block. */
function narrow(): string {
	const at = css.indexOf("@container");
	expect(at).toBeGreaterThan(-1);
	let depth = 0;
	for (let i = css.indexOf("{", at); i < css.length; i++) {
		if (css[i] === "{") depth++;
		if (css[i] === "}" && --depth === 0) return css.slice(css.indexOf("{", at) + 1, i);
	}
	return "";
}

describe("a narrow window", () => {
	it("T09 the toolbar goes onto a second row instead of running past the window", () => {
		expect(rules(".dje-toolbar")).toContain("flex-wrap: wrap");
	});

	it("T09 the bar under the canvas is measured by its own width and wraps when that is small", () => {
		expect(rules(".dje-stagecol")).toContain("container-type: inline-size");
		expect(rules(".dje-viewbar", narrow())).toContain("flex-wrap: wrap");
		expect(rules(".dje-viewbar", narrow())).toContain("height: auto");
	});

	it("T09 there each note has a line of its own and shows all of its text", () => {
		for (const note of ["link-bar", "font-warn", "break-hint"]) {
			const own = rules(`[data-role="${note}"]`, narrow());
			expect(own, note).toContain("flex: 1 1 100%");
			expect(own, note).toContain("white-space: normal");
		}
		expect(rules('[data-role="link-bar-text"]', narrow())).toContain("white-space: normal");
	});

	it("T09 the list and the grid popup sit above the bar however tall it is", () => {
		expect(rules(".dje-stagecol")).toContain("display: grid");
		for (const popup of [".dje-link-list", ".dje-gridpop"]) {
			expect(rules(popup), popup).toContain("align-self: end");
			expect(rules(popup), popup).not.toContain("bottom:");
		}
	});

	it("K26 the master bar sits at the bottom of the canvas, above the notes, not over them", async () => {
		const { root } = await open();
		const bar = role(root, "master-bar") as HTMLElement;
		expect(bar.parentElement?.classList.contains("dje-stagecol")).toBe(true);
		expect(rules(".dje-master-bar")).toContain("align-self: end");
		expect(rules(".dje-master-bar")).not.toContain("bottom:");
	});

	it("K11 the shape gallery opens under the toolbar, however many rows that has", async () => {
		const { root } = await open();
		(role(root, "add-shape") as HTMLElement).click();
		const gallery = root.querySelector(".dje-gallery") as HTMLElement;
		expect(gallery.parentElement?.classList.contains("dje-main")).toBe(true);
	});
});
