// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { BIG, area, cleanUp, click, elementsOf, json, open, openPage, openPanel, pressRole, role, select, shown, text0, typeIn, undo, wait, type Harness } from "./json-helpers";

cleanUp();

const open0 = (h: Harness) => pressRole(h, "json-open");
const apply = (h: Harness) => pressRole(h, "json-apply");
const modalShown = (h: Harness): boolean => shown(h, "json-modal");
const viewText = (h: Harness): string => text0(h, "json-area");
const type = (h: Harness, v: string): void => typeIn(h, v, "json-area");
const esc = (h: Harness): boolean => h.ed.handleKey(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));

describe("K38 the whole-deck JSON dialog shows the deck", () => {
	it("K38 the toolbar's JSON button opens a dialog with the whole deck and every picture hidden", async () => {
		const h = await open();
		expect(role(h.root, "json-open")).not.toBeNull();
		expect(modalShown(h)).toBe(false);
		await open0(h);
		expect(modalShown(h)).toBe(true);
		const d = json(h, "json-area") as { pages: unknown[]; master: unknown; title: string };
		expect(d.pages).toHaveLength(3);
		expect(d.title).toBe("json panel");
		expect(viewText(h)).toContain("\n");
		expect(viewText(h)).not.toContain("QUJD");
		expect(viewText(h).match(/@asset:[0-9a-f]{16} \(2KB\)/g)).toHaveLength(2);
	});

	it("K38 it shows the deck as it is now, not as it was opened", async () => {
		const h = await open();
		h.ed.elements()[0]!.x = 777;
		await h.ed.render();
		await open0(h);
		expect(viewText(h)).toContain('"x": 777');
	});

	it("K38 the close button, Escape and a press on the dark area all close it, and Escape then does nothing else", async () => {
		const h = await open();
		await select(h, "t1");
		await open0(h);
		await pressRole(h, "json-close");
		expect(modalShown(h)).toBe(false);
		await open0(h);
		expect(esc(h)).toBe(true);
		expect(modalShown(h)).toBe(false);
		expect(h.ed.selIds).toEqual(["t1"]);
		await open0(h);
		role(h.root, "json-modal")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
		expect(modalShown(h)).toBe(false);
	});

	it("K38 a press inside the dialog does not close it", async () => {
		const h = await open();
		await open0(h);
		area(h, "json-area").dispatchEvent(new MouseEvent("click", { bubbles: true }));
		expect(modalShown(h)).toBe(true);
	});

	it("K38 while it is open the editor's keys (delete, arrows) leave the selection alone", async () => {
		const h = await open();
		await select(h, "t1");
		await open0(h);
		expect(h.ed.handleKey(new KeyboardEvent("keydown", { key: "Delete", bubbles: true, cancelable: true }))).toBe(false);
		expect(h.ed.elements()).toHaveLength(5);
	});

	it("K38 the refresh button throws away what was typed", async () => {
		const h = await open();
		await open0(h);
		type(h, "typed but not applied");
		await pressRole(h, "json-refresh");
		expect(JSON.parse(viewText(h))).toMatchObject({ title: "json panel" });
	});

	it("K38 the copy button copies the shown text, with the pictures hidden", async () => {
		const h = await open();
		await open0(h);
		await pressRole(h, "json-copy");
		expect(h.copied[0]).toBe(viewText(h));
		expect(h.copied[0]).not.toContain("QUJD");
	});
});

describe("K38 applying the whole-deck JSON loads the deck", () => {
	it("K38 a changed text loads the deck, goes to the first page, clears the selection, closes the dialog and one undo brings the old deck back", async () => {
		const h = await open();
		await openPage(h, 1);
		await select(h, "q1");
		await open0(h);
		type(h, viewText(h).replace("Second page", "Second changed").replace('"json panel"', '"renamed deck"'));
		await apply(h);
		expect(modalShown(h)).toBe(false);
		expect(h.ed.pageId).toBe("p1");
		expect(h.ed.selIds).toEqual([]);
		expect(h.ed.deck.title).toBe("renamed deck");
		expect(JSON.stringify(elementsOf(h, 1))).toContain("Second changed");
		await undo(h);
		expect(h.ed.deck.title).toBe("json panel");
		expect(h.ed.history.canUndo()).toBe(false);
	});

	it("K38 applying the text as it is keeps every picture", async () => {
		const h = await open();
		await open0(h);
		await apply(h);
		expect((elementsOf(h, 0)[3] as { dataUrl: string }).dataUrl).toBe(BIG);
		expect((h.ed.deck.master?.elements[0] as { id: string }).id).toBe("mt1");
	});

	it("K38 it ends editing the master, and the page JSON panel reads again", async () => {
		const h = await open();
		await openPanel(h);
		click(role(h.root, "master-item"));
		await wait();
		await open0(h);
		type(h, viewText(h).replace("Hello JSON", "Hello from the deck"));
		await apply(h);
		expect(h.ed.masterEdit).toBe(false);
		expect(text0(h)).toContain("Hello from the deck");
	});

	it("K38 text that stops in the middle is refused: the dialog stays, the deck is as it was, the reason is told", async () => {
		const h = await open();
		const before = JSON.stringify(h.ed.deck);
		await open0(h);
		type(h, '{"pages":[');
		await apply(h);
		expect(modalShown(h)).toBe(true);
		expect(viewText(h)).toBe('{"pages":[');
		expect(JSON.stringify(h.ed.deck)).toBe(before);
		expect(h.ed.history.canUndo()).toBe(false);
		expect(h.notices[0]).toMatch(/^JSON 解析失敗：/);
	});

	it("K38 a deck without pages is refused in the editor's words, in both languages", async () => {
		const h = await open();
		await open0(h);
		type(h, '{"title":"no pages"}');
		await apply(h);
		expect(h.notices[0]).toBe("JSON 解析失敗：不是有效的 DeckJSON（缺 pages）");
		const e = await open({ lang: "en" });
		await open0(e);
		type(e, "{}");
		await apply(e);
		expect(e.notices[0]).toBe("JSON parse error: Not a valid DeckJSON (missing pages)");
	});

	it("K38 an unknown picture placeholder is refused and a corrected text can be applied after", async () => {
		const h = await open();
		await open0(h);
		type(h, viewText(h).replace(/"@asset:[^"\s]+ \(2KB\)"/, '"@asset:zzzz (2KB)"'));
		await apply(h);
		expect(h.notices[0]).toBe("JSON 解析失敗：圖片佔位 @asset:zzzz 在目前簡報找不到來源位元組");
		type(h, '{"title":"small","pages":[{"id":"x1","elements":[]}]}');
		await apply(h);
		expect(h.ed.deck.pages.map((p) => p.id)).toEqual(["x1"]);
		expect(modalShown(h)).toBe(false);
	});

	it("K38 a deck with two pages of one id loads with different ids", async () => {
		const h = await open();
		await open0(h);
		type(h, '{"pages":[{"id":"a","elements":[]},{"id":"a","elements":[]},{"id":"a","elements":[]}]}');
		await apply(h);
		const ids = h.ed.deck.pages.map((p) => p.id);
		expect(new Set(ids).size).toBe(3);
		expect(ids[0]).toBe("a");
	});

	it("K38 links to scripts are taken off on every page and on the master", async () => {
		const h = await open();
		const run = (id: string) => ({ id, type: "text", x: 1, y: 1, w: 50, h: 20, paras: [{ runs: [{ text: "t", link: { url: "javascript:x" } }] }] });
		await open0(h);
		type(h, JSON.stringify({ master: { on: true, elements: [run("m")] }, pages: [{ id: "a", elements: [run("e1")] }, { id: "b", elements: [run("e2")] }] }));
		await apply(h);
		const links = JSON.stringify([h.ed.deck.master, h.ed.deck.pages]);
		expect(links).not.toContain("javascript:");
	});

	it("K38 text over the size limit or nested too deep is refused and the deck stays", async () => {
		const h = await open();
		const before = JSON.stringify(h.ed.deck);
		await open0(h);
		type(h, `{${" ".repeat(64_000_001)}}`);
		await apply(h);
		type(h, `{"pages":[{"id":"a","elements":[],"deep":${"[".repeat(60)}${"]".repeat(60)}}]}`);
		await apply(h);
		expect(h.notices).toHaveLength(2);
		expect(JSON.stringify(h.ed.deck)).toBe(before);
		expect(modalShown(h)).toBe(true);
	});
});
