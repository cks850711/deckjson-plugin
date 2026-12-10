/* T09: the two notes at the left of the bar under the canvas share its width. Measured in Obsidian (a pop-out window, a deck with a
   missing font and a writing a line can split): the font note is 564 px wide by nature and the line-break hint had a flex basis of 0,
   so it was squeezed to 0 px in every window narrower than about 1300 px. Layout is not computed in the test environment, so this
   reads the style sheet: the hint must start from its own width and give way more slowly than the font note. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("src/editor/editor.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** The declarations that apply to one class, later rules winning (selector lists are split on commas). */
function declared(cls: string): Record<string, string> {
	const out: Record<string, string> = {};
	for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
		const sels = (m[1] ?? "").split(",").map((s) => s.trim());
		if (!sels.some((s) => s.endsWith(`.${cls}`))) continue;
		for (const d of (m[2] ?? "").split(";")) {
			const [k, v] = d.split(":");
			if (k && v) out[k.trim()] = v.trim();
		}
	}
	return out;
}

describe("T09 the notes under the canvas", () => {
	it("T09 the line-break hint has a flex basis of its own, not 0", () => {
		const [grow, shrink, basis] = (declared("dje-break-hint").flex ?? "").split(/\s+/);
		expect(basis).toBe("auto");
		expect(Number(grow)).toBeGreaterThan(0);
		expect(Number(shrink)).toBeGreaterThan(0);
	});

	it("T09 the hint gives way more slowly than the font note", () => {
		const hint = Number((declared("dje-break-hint").flex ?? "").split(/\s+/)[1]);
		const warn = Number((declared("dje-font-warn").flex ?? "").split(/\s+/)[1]);
		expect(hint).toBeLessThan(warn);
	});
});
