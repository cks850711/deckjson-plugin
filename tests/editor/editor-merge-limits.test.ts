// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { DECK_MIME } from "../../src/core/io/container";
import { MIB, rawZip, storedEntry, zerosPacked } from "../core/zip-bomb";
import { cleanUp, ids, merge, open } from "./merge-helpers";

cleanUp();

const bomb = (): File => new File([rawZip([storedEntry("mimetype", new TextEncoder().encode(DECK_MIME)), { name: "deck.json", packed: zerosPacked(80), method: 8, declared: 80 * MIB }]) as BlobPart], "bomb.deck");

describe("F04 a merged .deck that unpacks to too much", () => {
	it("F04 is refused in the language of the editor, and the deck, its history and the pages stay", async () => {
		const h = await open();
		await merge(h, bomb());
		expect(h.notices).toEqual(["合併失敗：這個檔案解開後超過 64 MiB，沒有開啟"]);
		expect(ids(h)).toEqual(["p1", "p2", "p3"]);
		expect(h.ed.history.canUndo()).toBe(false);
	});

	it("F04 says the same in English", async () => {
		const h = await open({ lang: "en" });
		await merge(h, bomb());
		expect(h.notices).toEqual(["Merge failed: This file unpacks to more than 64 MiB, so it was not opened"]);
	});
});
