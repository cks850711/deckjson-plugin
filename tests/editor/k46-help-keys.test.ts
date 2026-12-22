// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { HELP_LANGS, helpContent } from "../../src/editor/help/content";

/* K46: the plugin takes Cmd on macOS and Ctrl elsewhere, and the help does not detect the platform, so
 * every key it names with a modifier is written as the pair "Cmd/Ctrl". */

describe("K46 help names both modifier keys", () => {
	it.each(HELP_LANGS)("K46 the %s manual never names Cmd or Ctrl (or their symbols) alone", (lang) => {
		const text = new DOMParser().parseFromString(helpContent(lang).html, "text/html").body.textContent ?? "";
		expect(text).toContain("Cmd/Ctrl+S");
		const alone = text.split("Cmd/Ctrl").join("").match(/.{0,20}(?:Cmd|Ctrl|Command[ -](?:key|click)|Control[ -](?:key|click)|⌘|⌃).{0,20}/g) ?? [];
		expect(alone).toEqual([]);
	});
});
