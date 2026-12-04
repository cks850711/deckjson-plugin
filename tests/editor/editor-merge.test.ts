// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { mergeDeck } from "../../src/editor/merge";
import { dbl } from "./format-helpers";
import { cleanUp, click, deck, deckFile, elIds, ids, jsonFile, merge, open, openPage, other, pages, redo, role, text, undo, wait } from "./merge-helpers";

cleanUp();

const rec = (v: unknown) => v as Record<string, unknown>;
const TOLD = "已於本頁後附加 2 頁";

describe("K39 merging another deck", () => {
	it("K39 the pages go right after the current page with new page ids, the first of them opens and the person is told", async () => {
		const h = await open();
		await merge(h, jsonFile(other()));
		const list = ids(h);
		expect(list).toHaveLength(5);
		expect(list[0]).toBe("p1");
		expect(list[3]).toBe("p2");
		expect(list[4]).toBe("p3");
		expect(new Set(list).size).toBe(5);
		expect(h.ed.pageId).toBe(list[1]);
		expect(h.notices).toEqual([TOLD]);
	});

	it("K39 the file picker is asked for .deck and .json files", async () => {
		const h = await open();
		await merge(h, null);
		expect(h.asked).toEqual([".deck,.json"]);
	});

	it("K39 on the last page they go to the end, on a middle page right after it", async () => {
		const h = await open();
		await openPage(h, 2);
		await merge(h, jsonFile(other()));
		expect(pages(h).map((p) => p.name)).toEqual(["main", "second", "third", "in-one", "in-two"]);
		const g = await open();
		await openPage(g, 1);
		await merge(g, jsonFile(other()));
		expect(pages(g).map((p) => p.name)).toEqual(["main", "second", "in-one", "in-two", "third"]);
	});

	it("K39 the merged pages keep colour, notes, section, skip, no-master and transition", async () => {
		const h = await open();
		await merge(h, jsonFile(other()));
		const [one, two] = [rec(pages(h)[1]), rec(pages(h)[2])];
		expect(one).toMatchObject({ bg: "E7F5FF", notes: "remember", section: "Merged A" });
		expect(two).toMatchObject({ bg: "FFF3BF", skip: true, noMaster: true });
		expect(rec(two.transition).type).toBe("push");
	});

	it("K39 an element id of another page stays, an id used twice on one page is new for the second, the master of the other deck is not merged", async () => {
		const h = await open();
		await merge(h, jsonFile(other()));
		const first = elIds(h, 1);
		expect(first[0]).toBe("t1");
		expect(first[1]).toBe("dup");
		expect(first[2]).not.toBe("dup");
		expect(elIds(h, 2)).toEqual(["t1"]);
		expect(h.ed.deck.master?.elements.map((e) => e.id)).toEqual(["m1"]);
		expect(h.ed.deck.title).toBe("mine");
	});

	it("K39 an element id that a master element of this deck has is new on the merged page, the others stay", async () => {
		const h = await open();
		const incoming = other({ pages: [{ id: "x", elements: [text("m1"), text("keep")] }] });
		await merge(h, jsonFile(incoming));
		const [clash, keep] = elIds(h, 1);
		expect(keep).toBe("keep");
		expect(clash).not.toBe("m1");
		expect(elIds(h, 0)).toEqual(["t1"]);
	});

	it("K39 a section name this deck has gets the suffix and the page that had it keeps the name", async () => {
		const h = await open();
		const incoming = other({ pages: [{ id: "x", section: "Part B", elements: [] }] });
		await merge(h, jsonFile(incoming));
		expect(pages(h).map((p) => p.section)).toEqual([undefined, "Part B (2)", "Part B", undefined]);
		await merge(h, jsonFile(incoming));
		expect(new Set(pages(h).map((p) => p.section).filter(Boolean)).size).toBe(3);
	});

	it("K39 a .deck container with the pictures in its assets folder and the same deck as plain JSON bring the same pages", async () => {
		const png = `data:image/png;base64,${"QUJD".repeat(40)}`;
		const withPicture = other({ pages: [{ id: "b1", elements: [{ id: "bi1", type: "image", x: 1, y: 1, w: 50, h: 50, natW: 4, natH: 4, dataUrl: png }] }] });
		const a = await open();
		await merge(a, await deckFile(withPicture));
		const b = await open();
		await merge(b, jsonFile(withPicture));
		expect(rec(a.ed.deck.pages[1]?.elements[0]).dataUrl).toBe(png);
		expect(JSON.stringify(a.ed.deck.pages.slice(1, 2).map((p) => p.elements))).toBe(JSON.stringify(b.ed.deck.pages.slice(1, 2).map((p) => p.elements)));
		expect(a.notices).toEqual(["已於本頁後附加 1 頁"]);
	});

	it("K39 merging two decks in a row puts the second after the first merged page, the same deck twice gives different page ids", async () => {
		const h = await open();
		await merge(h, jsonFile(other()));
		await merge(h, jsonFile(other()));
		expect(new Set(ids(h)).size).toBe(7);
		expect(pages(h).map((p) => p.name)).toEqual(["main", "in-one", "in-one", "in-two", "in-two", "second", "third"]);
		expect(h.ed.pageId).toBe(ids(h)[2]);
	});

	it("K39 one undo takes all merged pages away and brings the old page back, one redo brings them again", async () => {
		const h = await open();
		await openPage(h, 1);
		await merge(h, jsonFile(other()));
		await undo(h);
		expect(ids(h)).toEqual(["p1", "p2", "p3"]);
		expect(h.ed.pageId).toBe("p2");
		expect(h.ed.history.canUndo()).toBe(false);
		await redo(h);
		expect(ids(h)).toHaveLength(5);
	});

	it("K39 the selection is cleared when the merged pages open", async () => {
		const h = await open();
		h.files.push(jsonFile(other()));
		click(role(h.root, "merge-deck"));
		h.ed.setSelection(["t1"]);
		await wait();
		expect(ids(h)).toHaveLength(5);
		expect(h.ed.selIds).toEqual([]);
	});

	it("K39 cancelling the file picker changes nothing and tells nothing", async () => {
		const h = await open();
		await merge(h, null);
		expect(ids(h)).toEqual(["p1", "p2", "p3"]);
		expect(h.notices).toEqual([]);
		expect(h.ed.history.canUndo()).toBe(false);
	});

	it("K39 a file that is not complete JSON is refused with the reason, the deck stays and no undo step is left", async () => {
		const h = await open();
		await merge(h, jsonFile('{"pages": [{"id"'));
		expect(h.notices).toHaveLength(1);
		expect(h.notices[0]).toMatch(/^合併失敗：Unexpected|^合併失敗：/);
		expect(ids(h)).toEqual(["p1", "p2", "p3"]);
		expect(h.ed.history.canUndo()).toBe(false);
	});

	it("K39 a file without pages is refused in the words of the editor", async () => {
		const h = await open();
		await merge(h, jsonFile({ format: "deckjson", version: 1 }));
		expect(h.notices).toEqual(["合併失敗：不是有效的 DeckJSON（缺 pages）"]);
		expect(ids(h)).toEqual(["p1", "p2", "p3"]);
	});

	it("K39 after a refused file the next good file can still be merged", async () => {
		const h = await open();
		await merge(h, jsonFile("{"));
		await merge(h, jsonFile(other()));
		expect(ids(h)).toHaveLength(5);
		expect(h.notices).toHaveLength(2);
		expect(h.notices[1]).toBe(TOLD);
	});

	it("K39 a refusal in the English interface is told in English and the success counts the slides", async () => {
		const h = await open({ lang: "en" });
		await merge(h, jsonFile({ format: "deckjson" }));
		expect(h.notices).toEqual(["Merge failed: Not a valid DeckJSON (missing pages)"]);
		await merge(h, jsonFile(other()));
		expect(h.notices[1]).toBe("Appended 2 slide(s) after this one");
	});

	it("K39 the .deck file of another tool is refused with the reason", async () => {
		const h = await open();
		await merge(h, new File([Uint8Array.from([0x50, 0x4b, 0x03, 0x04])], "x.deck"));
		expect(h.notices).toHaveLength(1);
		expect(h.notices[0]?.startsWith("合併失敗：")).toBe(true);
		expect(ids(h)).toEqual(["p1", "p2", "p3"]);
	});

	it("K39 a text that is being edited is ended before the merge and the merge is its own undo step", async () => {
		const h = await open();
		await openPage(h, 0);
		const block = await dbl(h.root, "t1");
		block.textContent = "typed before the merge";
		block.dispatchEvent(new Event("input", { bubbles: true }));
		h.files.push(jsonFile(deck()));
		await mergeDeck(h.ed);
		await wait();
		expect(h.ed.editing).toBeNull();
		expect(JSON.stringify(h.ed.deck.pages[0])).toContain("typed before the merge");
		expect(ids(h)).toHaveLength(6);
		await undo(h);
		expect(ids(h)).toHaveLength(3);
	});
});
