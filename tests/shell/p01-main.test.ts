/* P01: the plugin's entry connects the three things the slide show needs from Obsidian: the command, the keys and the
 * opening of addresses. Read as text: the entry only runs inside Obsidian, and nothing else would notice one missing. */
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it.each([
	["the keys go to the show", "holdKeys: keyHolder(this.app, Scope),"],
	["addresses are opened", "openLink: (url) => void window.open(url),"],
	["the command is there", "registerPresentCommand(this, { FileView, kit }, VIEW_TYPE_DECK);"],
])("P01 main.ts: %s", (_name, part) => {
	/* Not one that is commented out. */
	const lines = readFileSync("src/shell/main.ts", "utf8").split("\n").map((line) => line.trim());
	expect(lines).toContain(part);
});
