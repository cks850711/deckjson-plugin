// @vitest-environment happy-dom
// K54: with "inherit from master" the exported file takes its fonts from whatever master it is on, so on its
// own it does not look like the canvas. The note under the choice says so, in both languages.
import { describe, expect, it } from "vitest";
import { cleanUp, enter, open, openDialog, role } from "./deck-helpers";

cleanUp();

const note = (root: Element): string => role(root, "deck-font-mode")?.closest(".dje-ds-sec")?.textContent ?? "";

describe("K54 the note of the inherit mode", () => {
	it.each([
		["zh", "單獨打開時字體會和畫布不同", "貼到別的母版時，這些都由那個母版接手"],
		["en", "Opened on its own, the exported file has fonts that differ from the canvas", "the master takes them over"],
	])("K54 (%s) says the fonts differ when the file is opened on its own, and only for that mode", async (lang, warning, kept) => {
		const h = await open({ lang });
		await openDialog(h);
		expect(note(h.root)).not.toContain(warning);
		await enter(h, "deck-font-mode", "inherit");
		expect(note(h.root)).toContain(warning);
		expect(note(h.root)).toContain(kept);
		await enter(h, "deck-font-mode", "locked");
		expect(note(h.root)).not.toContain(warning);
	});
});
