// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cleanUp as cleanUpHints, fontNode, open as openHints } from "./break-hint-helpers";
import { barNode, cleanUp, open, plainDeck, linkDeck, role, settle } from "./link-bar-helpers";

/* The warnings were written in the warning colour itself: pale amber on a nearly white background in the light
 * theme. Text is in the theme's text colour; only the warning sign keeps the warning colour. happy-dom computes
 * no style, so the colours are read from the style sheet (the contrast itself is measured in Obsidian). */

cleanUp();
cleanUpHints();

const css = readFileSync("src/editor/editor.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selectors: (m[1] ?? "").split(",").map((s) => s.trim()), body: m[2] ?? "" }));
const bodyOf = (end: string) => rules.filter((r) => r.selectors.some((s) => s.endsWith(end))).map((r) => r.body).join("\n");
/* The text colour a rule sets: `color:` alone, not border-color or background. */
const colourOf = (body: string) => [...body.matchAll(/(?:^|;|\n)\s*color\s*:\s*([^;\n]+)/g)].map((m) => m[1] ?? "");
const AMBER = /--text-warning|#e0b34d|#e8b339|#c08a33/i;

const sign = (node: HTMLElement) => node.querySelector<HTMLElement>(".dje-warn-icon")?.textContent ?? "";

describe("warning colour on the signs only", () => {
	it("S09 no rule writes text in an amber colour, except the warning sign's", () => {
		const amber = rules.filter((r) => colourOf(r.body).some((c) => AMBER.test(c))).flatMap((r) => r.selectors);
		expect(amber.length).toBeGreaterThan(0);
		expect(amber.filter((s) => !s.endsWith(".dje-warn-icon") && !s.endsWith("::before"))).toEqual([]);
	});

	it("S09 the link reminder's sign is a part of its own, and the sentence reads as before", async () => {
		const { root } = await open(linkDeck());
		await settle();
		const text = role(barNode(root), "link-bar-text") as HTMLElement;
		expect(sign(text)).toBe("⚠");
		expect(text.textContent).toMatch(/^⚠ 有連結要留意：/);
	});

	it("S09 a reminder that is not there leaves no sign behind", async () => {
		const { root } = await open(plainDeck());
		await settle();
		expect(sign(role(barNode(root), "link-bar-text") as HTMLElement)).toBe("");
	});

	it("K31 the font warning's sign is a part of its own too", async () => {
		const { root } = await openHints();
		await settle();
		expect(sign(fontNode(root))).toBe("⚠");
		expect(fontNode(root).textContent).toMatch(/^⚠ 本機未安裝 /);
	});

	it("S09 in the property panel the sign starts the sentence's line, and the sentence is not faded", () => {
		expect(bodyOf(".dje-link-mark")).toMatch(/display:\s*none/);
		expect(bodyOf(".dje-link-flag::before")).toContain('content: "⚠ "');
		expect(bodyOf(".dje-prop-unit.dje-link-flag")).toMatch(/opacity:\s*1/);
	});
});
