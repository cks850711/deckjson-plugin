// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { DECK_MIME } from "../../src/core/io/container";
import { docUi } from "../../src/shell/doc-ui";
import { createKit } from "../../src/shell/kit";
import { deckOf, text, V1, V2, video } from "../core/v01-helpers";
import { rawZip, storedEntry } from "../core/zip-bomb";
import { FakeModal, FakeNotice, resetFakes } from "./dialog-fakes";
import { Plugin } from "./v01-rig";

// V01: what the person is told about videos that are not there, cannot be read, or are damaged.

afterEach(resetFakes);
const enc = (s: string): Uint8Array => new TextEncoder().encode(s);

describe("V01 what is told about videos", () => {
	it("V01 a damaged one is told as damaged, once, with its name; one that is just not there as not found", async () => {
		const plugin = new Plugin();
		const json = enc(JSON.stringify(deckOf([video("bad", V1), video("gone", V2), text("t")])));
		plugin.file("a.deck", rawZip([storedEntry("mimetype", enc(DECK_MIME)), storedEntry("deck.json", json), { name: `assets/${V1}`, packed: new Uint8Array([255, 255, 255, 1]), method: 8, declared: 900 }]));
		const tab = await plugin.open("a.deck");
		await tab.type("x");
		expect(await tab.doc.save()).toBe("saved");
		await tab.doc.idle();
		expect(tab.ui.damaged).toEqual([["bad.mp4"]]);
		expect(tab.ui.missing).toEqual([1]);
		expect(tab.ui.unread).toEqual([]);
		expect([...plugin.folder.files.keys()]).toEqual([]);
	});

	it.each(["zh-TW", "en"])("V01 the notices name the videos, at most five, in %s", (lang) => {
		const kit = createKit({ Modal: FakeModal as never, Notice: FakeNotice as never, app: {} as never, getLanguage: () => lang, vault: {} as never });
		const ui = docUi(kit, () => "a.deck", () => ({ doc: document }));
		const names = ["1.mp4", "2.mp4", "3.mp4", "4.mp4", "5.mp4", "6.mp4"];
		ui.videosMissing?.(6, names);
		ui.videosUnread?.(names, false);
		ui.videosUnread?.(names, true);
		ui.videosDamaged?.([`${"x".repeat(300)}.mp4`]);
		const said = FakeNotice.made.map((n) => String(n.message));
		expect(new Set(said).size).toBe(4);
		for (const m of said.slice(0, 3)) {
			expect(m).toContain("5.mp4");
			expect(m).not.toContain("6.mp4");
		}
		expect(said[3]?.length).toBeLessThan(300);
		expect(said.every((m) => /[㐀-鿿]/.test(m) === (lang === "zh-TW"))).toBe(true);
	});
});
