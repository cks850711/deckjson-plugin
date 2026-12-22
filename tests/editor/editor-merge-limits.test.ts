// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { DECK_MIME } from "../../src/core/io/container";
import { MIB, rawZip, storedEntry, zerosPacked } from "../core/zip-bomb";
import { cleanUp, ids, merge, open, wait, type Harness } from "./merge-helpers";

cleanUp();

const bomb = (): File => new File([rawZip([storedEntry("mimetype", new TextEncoder().encode(DECK_MIME)), { name: "deck.json", packed: zerosPacked(80), method: 8, declared: 80 * MIB }]) as BlobPart], "bomb.deck");

/* The refusal comes after the file has been unpacked up to the ceiling, which on a busy machine takes longer
   than the fixed wait after a press: wait for the notice itself, for at most this long. */
const LIMIT_MS = 15_000;
async function told(h: Harness): Promise<void> {
	for (const end = Date.now() + LIMIT_MS; h.notices.length === 0 && Date.now() < end; ) await wait(10);
}

describe("F04 a merged .deck that unpacks to too much", () => {
	it("F04 is refused in the language of the editor, and the deck, its history and the pages stay", { timeout: LIMIT_MS + 5000 }, async () => {
		const h = await open();
		await merge(h, bomb());
		await told(h);
		expect(h.notices).toEqual(["合併失敗：這個檔案解開後超過 64 MiB，沒有開啟"]);
		expect(ids(h)).toEqual(["p1", "p2", "p3"]);
		expect(h.ed.history.canUndo()).toBe(false);
	});

	it("F04 says the same in English", { timeout: LIMIT_MS + 5000 }, async () => {
		const h = await open({ lang: "en" });
		await merge(h, bomb());
		await told(h);
		expect(h.notices).toEqual(["Merge failed: This file unpacks to more than 64 MiB, so it was not opened"]);
	});
});
