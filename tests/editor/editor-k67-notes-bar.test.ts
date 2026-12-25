// @vitest-environment happy-dom
/* K67: the bar under the canvas is one line however many notes it has, so a note never moves the canvas.
 * The test DOM computes no layout: this reads the structure, the classes and the style sheet; heights are
 * measured in a browser. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cleanUp, hintDeck, open, wait } from "./break-hint-helpers";
import { role } from "./format-helpers";

cleanUp();

const css = readFileSync("src/editor/editor.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const node = (root: Element, r: string) => role<HTMLElement>(root, r) as HTMLElement;
const isOpen = (root: Element) => node(root, "notes").classList.contains("dje-notes-open");
/** The notes a person sees in the bar while the panel is closed: the rule of the style sheet, asked of the DOM. */
const inBar = (root: Element) => Array.from(node(root, "notes").children).filter((c) => !(c as HTMLElement).hidden && !c.matches(".dje-notes:not(.dje-notes-open) > :not([hidden]) ~ *"));
const RISKY = { id: "k", type: "shape", shape: "rect", x: 1, y: 1, w: 9, h: 9, link: { url: "ms-msdt:id=x" } };
const riskyDeck = () => {
	const d = hintDeck();
	(d.pages[0]?.elements as unknown[]).push(RISKY);
	return d;
};

describe("K67 the bar stays one line", () => {
	it("K67 its height is fixed and nothing in the style sheet lets it wrap or grow", () => {
		const tiny = css.indexOf("@container (max-width: 359px)");
		const wide = css.slice(0, tiny);
		const rules = Array.from(wide.matchAll(/([^{}]+)\{([^{}]*)\}/g)).filter((m) => (m[1] ?? "").trim().endsWith(".dje-viewbar")).map((m) => m[2] ?? "");
		expect(rules.length).toBeGreaterThan(0);
		expect(rules[0]).toMatch(/[^-]height: 28px/);
		for (const r of rules) expect(r).not.toMatch(/flex-wrap: wrap|min-height|height: auto/);
		expect(css).toContain(".dje-notes:not(.dje-notes-open) > :not([hidden]) ~ *");
	});

	it("K67 only a canvas column under 360 pixels gives the controls a second row, where no note is in the bar", () => {
		const at = css.indexOf("@container (max-width: 359px)");
		expect(at).toBeGreaterThan(css.indexOf("@container (max-width: 899px)"));
		const block = css.slice(at, css.indexOf(".dje-gridpop", at));
		expect(block).toMatch(/\.dje-viewbar \{[^}]*flex-wrap: wrap;[^}]*height: auto;/);
	});

	it("K67 with several notes the bar shows the first one and a button with how many there are", async () => {
		const { root } = await open(riskyDeck());
		await wait(400);
		expect(node(root, "notes-toggle").hidden).toBe(false);
		expect(node(root, "notes-count").textContent).toBe("3"); // links, missing fonts, writings a line can split
		expect(inBar(root).map((n) => (n as HTMLElement).dataset.role)).toEqual(["link-bar"]);
	});

	it("K67 a deck without notes has no button", async () => {
		const { root } = await open({ format: "deckjson", version: 1, pages: [{ id: "p1", elements: [] }] });
		await wait(400);
		node(root, "font-warn").hidden = true; // the test canvas has none of the fonts
		const { updateNotesBar } = await import("../../src/editor/notes-bar");
		const { ed, root: other } = await open({ format: "deckjson", version: 1, pages: [{ id: "p1", elements: [] }] });
		await wait(400);
		node(other, "font-warn").hidden = true;
		updateNotesBar(ed);
		expect(node(other, "notes-toggle").hidden).toBe(true);
	});
});

describe("K67 the panel", () => {
	it("K67 the button opens it over the canvas and closes it again, in both languages", async () => {
		for (const [lang, text] of [["zh", "提醒"], ["en", "Notes"]] as const) {
			const { root } = await open(riskyDeck(), lang);
			await wait(400);
			const toggle = node(root, "notes-toggle");
			expect(toggle.textContent).toContain(text);
			expect(isOpen(root)).toBe(false);
			toggle.click();
			expect(isOpen(root)).toBe(true);
			expect(toggle.getAttribute("aria-expanded")).toBe("true");
			toggle.click();
			expect(isOpen(root)).toBe(false);
		}
		expect(css).toMatch(/\.dje-notes\.dje-notes-open \{[^}]*position: absolute;/);
	});

	it("K67 a press on a note in it goes to the element and leaves it open", async () => {
		const { ed, root } = await open(riskyDeck());
		await wait(400);
		node(root, "notes-toggle").click();
		node(root, "break-hint").click();
		await wait(400);
		expect(ed.selIds).toEqual(["b"]);
		expect(isOpen(root)).toBe(true);
	});

	it("K67 View opens it with the list of links under the reminder, also when the list was left on", async () => {
		const { root } = await open(riskyDeck());
		await wait(400);
		node(root, "link-bar-view").click();
		expect(isOpen(root)).toBe(true);
		expect(node(root, "link-list").hidden).toBe(false);
		expect(node(root, "link-bar").nextElementSibling).toBe(node(root, "link-list"));
		node(root, "notes-toggle").click(); // closed with the list still on
		node(root, "link-bar-view").click();
		expect(isOpen(root)).toBe(true);
		expect(node(root, "link-list").hidden).toBe(false);
	});

	it("K67 dismissing the link reminder counts one less", async () => {
		const { root } = await open(riskyDeck());
		await wait(400);
		node(root, "link-bar-skip").click();
		expect(node(root, "notes-count").textContent).toBe("2");
		expect(inBar(root).map((n) => (n as HTMLElement).dataset.role)).toEqual(["font-warn"]);
	});
});
