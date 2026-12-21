// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { DECK_MIME } from "../../src/core/io/container";
import { EditorTab } from "../../src/shell/editor-tab";
import { MIB, rawZip, storedEntry, zerosPacked } from "../core/zip-bomb";

// F04: the tab opens the file through the same reader as every other way in; a file that unpacks to
// too much leaves the message in the tab's place, and no editor is mounted.

const open: EditorTab[] = [];
afterEach(() => {
	for (const t of open.splice(0)) t.close();
	document.body.replaceChildren();
});

describe("F04 a .deck that unpacks to too much, opened in a tab", () => {
	it("F04 shows why it was not opened and mounts no editor", async () => {
		const bomb = rawZip([storedEntry("mimetype", new TextEncoder().encode(DECK_MIME)), { name: "deck.json", packed: zerosPacked(80), method: 8, declared: 80 * MIB }]);
		const root = document.createElement("div");
		document.body.appendChild(root);
		const buf = bomb.buffer.slice(bomb.byteOffset, bomb.byteOffset + bomb.byteLength) as ArrayBuffer;
		const t = new EditorTab(root, { lang: "zh-TW", idPrefix: "t", isActive: () => true, readFile: () => Promise.resolve(buf) });
		open.push(t);
		await t.open();
		expect(root.textContent).toContain("more than 64 MiB");
		expect(t.editor).toBeNull();
		expect(root.querySelector('[data-role="slide"]')).toBeNull();
	});
});
