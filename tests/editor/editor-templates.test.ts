// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { choose, cleanUp, click, elIds, esc, ids, modal, modalOpen, open, openPage, options, pages, press, redo, role, undo } from "./merge-helpers";

cleanUp();

const FIVE = ["標題頁", "標題＋內文", "兩欄", "圖表頁", "章節分隔"];
const rec = (v: unknown) => v as Record<string, unknown>;

describe("K39 the template library", () => {
	it("K39 the page panel has a templates button and a merge button, the library is closed", async () => {
		const h = await open();
		expect(role(h.root, "template-open")).not.toBeNull();
		expect(role(h.root, "merge-deck")).not.toBeNull();
		expect(modalOpen(h)).toBe(false);
	});

	it("K39 the button opens the library with the five templates in order", async () => {
		const h = await open();
		await press(h, "template-open");
		expect(modalOpen(h)).toBe(true);
		expect(options(h)).toEqual(FIVE);
	});

	it("K39 a template goes in right after the current page, takes the template's name, becomes the current page and the library closes", async () => {
		const h = await open();
		await press(h, "template-open");
		await choose(h, "標題頁");
		expect(ids(h).slice(0, 1)).toEqual(["p1"]);
		expect(h.ed.deck.pages).toHaveLength(4);
		expect(h.ed.deck.pages[1]?.name).toBe("標題頁");
		expect(h.ed.pageId).toBe(h.ed.deck.pages[1]?.id);
		expect(ids(h)[2]).toBe("p2");
		expect(modalOpen(h)).toBe(false);
	});

	it("K39 the text of a template page carries roles", async () => {
		const h = await open();
		await press(h, "template-open");
		await choose(h, "標題＋內文");
		const roles = (h.ed.deck.pages[1]?.elements ?? []).map((e) => rec(e).role);
		expect(roles).toEqual(["title", "body"]);
	});

	it("K39 the chart page has a chart and the section divider is dark", async () => {
		const h = await open();
		await press(h, "template-open");
		await choose(h, "圖表頁");
		expect((h.ed.deck.pages[1]?.elements ?? []).map((e) => e.type)).toEqual(["text", "chart"]);
		await press(h, "template-open");
		await choose(h, "章節分隔");
		expect(h.ed.deck.pages[2]?.bg).toBe("2A3A4A");
		expect(h.ed.deck.pages[1]?.bg).toBe("FFFFFF");
	});

	it("K39 on the last page the template goes to the end, on a middle page right after it", async () => {
		const h = await open();
		await openPage(h, 2);
		await press(h, "template-open");
		await choose(h, "兩欄");
		expect(h.ed.deck.pages[3]?.name).toBe("兩欄");
		await openPage(h, 1);
		await press(h, "template-open");
		await choose(h, "標題頁");
		expect(h.ed.deck.pages[2]?.name).toBe("標題頁");
		expect(h.ed.deck.pages).toHaveLength(5);
	});

	it("K39 two templates in a row go one after the other, because the new page is the current one", async () => {
		const h = await open();
		await press(h, "template-open");
		await choose(h, "標題頁");
		await press(h, "template-open");
		await choose(h, "章節分隔");
		expect(h.ed.deck.pages.map((p) => p.name).slice(0, 4)).toEqual(["main", "標題頁", "章節分隔", "second"]);
	});

	it("K39 after a skipped page the new page is not skipped, after a section start it continues that section", async () => {
		const h = await open();
		await openPage(h, 2);
		await press(h, "template-open");
		await choose(h, "標題頁");
		expect(rec(pages(h)[3]).skip).toBeUndefined();
		await openPage(h, 1);
		await press(h, "template-open");
		await choose(h, "標題頁");
		expect(rec(pages(h)[2]).section).toBeUndefined();
		expect(rec(pages(h)[1]).section).toBe("Part B");
	});

	it("K39 one undo takes the new page away and the page that was open comes back, one redo brings it again", async () => {
		const h = await open();
		await openPage(h, 1);
		await press(h, "template-open");
		await choose(h, "兩欄");
		await undo(h);
		expect(h.ed.deck.pages).toHaveLength(3);
		expect(h.ed.pageId).toBe("p2");
		expect(h.ed.history.canUndo()).toBe(false);
		await redo(h);
		expect(h.ed.deck.pages[2]?.name).toBe("兩欄");
	});

	it("K39 choosing a template clears the selection", async () => {
		const h = await open();
		await press(h, "template-open");
		h.ed.setSelection(["t1"]);
		await choose(h, "兩欄");
		expect(h.ed.selIds).toEqual([]);
	});

	it("K39 the new page shows the master of the deck", async () => {
		const h = await open();
		await press(h, "template-open");
		await choose(h, "標題頁");
		expect(h.root.querySelectorAll(".mel").length).toBeGreaterThan(0);
	});

	it("K39 the close button, the cancel button, Escape and a press on the dark area close the library and insert nothing", async () => {
		const h = await open();
		for (const how of ["template-close", "template-cancel", "esc", "dark"]) {
			await press(h, "template-open");
			expect(modalOpen(h)).toBe(true);
			if (how === "esc") expect(esc(h)).toBe(true);
			else if (how === "dark") click(modal(h));
			else await press(h, how);
			expect(modalOpen(h)).toBe(false);
		}
		expect(h.ed.deck.pages).toHaveLength(3);
		expect(h.ed.history.canUndo()).toBe(false);
	});

	it("K39 a press inside the box does not close the library, and the library opens again after it was closed", async () => {
		const h = await open();
		await press(h, "template-open");
		click(h.root.querySelector(".dje-tpl-box"));
		expect(modalOpen(h)).toBe(true);
		await press(h, "template-close");
		await press(h, "template-open");
		expect(options(h)).toEqual(FIVE);
	});

	it("K39 while the library is open the slide's keys are not the slide's, and Escape does not clear the selection", async () => {
		const h = await open();
		await press(h, "template-open");
		h.ed.setSelection(["t1"]);
		esc(h);
		expect(modalOpen(h)).toBe(false);
		expect(h.ed.selIds).toEqual(["t1"]);
		h.ed.setSelection([]);
		await press(h, "template-open");
		h.ed.setSelection(["t1"]);
		expect(h.ed.handleKey(new KeyboardEvent("keydown", { key: "Delete", cancelable: true }))).toBe(false);
		expect(elIds(h, 0)).toEqual(["t1"]);
	});

	it("K39 in the English interface the templates have English names and the page gets that name", async () => {
		const h = await open({ lang: "en" });
		await press(h, "template-open");
		expect(options(h)).toEqual(["Title slide", "Title + body", "Two columns", "Chart slide", "Section divider"]);
		await choose(h, "Title slide");
		expect(h.ed.deck.pages[1]?.name).toBe("Title slide");
		expect(JSON.stringify(h.ed.deck.pages[1])).toContain("Presentation title");
	});
});
