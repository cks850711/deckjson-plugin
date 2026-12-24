// @vitest-environment happy-dom
// S09: opening a deck that has links to a file on another computer, links with a protocol besides
// http, https, mailto and tel, or links S06 dropped, puts a bar in the row under the canvas (where the
// missing-font note is) that says how many of each. It does not go away by itself. It can list them
// (page and address, each with its own remove button), remove them all, or be dismissed.
import { describe, expect, it } from "vitest";
import { FILE_HOST, NETWORK, UNUSUAL, barNode, barText, cleanUp, linkDeck, linkOf, open, plainDeck, press, role, rowText, rows, settle, wait } from "./link-bar-helpers";

cleanUp();

const ZH = "⚠ 有連結要留意：指向別台電腦的檔案 2 個；使用特殊協定 1 個；打開時已移除（不安全）1 個";
const EN = "⚠ Links to check: 2 to a file on another computer; 1 with an unusual protocol; 1 removed on opening as unsafe";

describe("S09 the bar appears when a deck is opened", () => {
	it("S09 it says how many of each kind, in Chinese", async () => {
		const { root } = await open();
		expect(barNode(root).hidden).toBe(false);
		expect(barText(root)).toBe(ZH);
	});

	it("S09 it says the same in English", async () => {
		const { root } = await open(linkDeck(), "en");
		expect(barText(root)).toBe(EN);
		expect(["link-bar-view", "link-bar-remove-all", "link-bar-skip"].map((r) => role(root, r)?.textContent)).toEqual(["View", "Remove these 3", "Dismiss"]);
	});

	it("S09 the buttons are named in Chinese", async () => {
		const { root } = await open();
		expect(["link-bar-view", "link-bar-remove-all", "link-bar-skip"].map((r) => role(root, r)?.textContent)).toEqual(["查看", "移除這 3 個", "略過"]);
	});

	it("S09 it sits in the same row as the missing-font note and the line-break note, under the canvas", async () => {
		const { root } = await open();
		const bar = role(root, "view-bar") as HTMLElement;
		expect(bar.contains(barNode(root))).toBe(true);
		expect(bar.contains(role(root, "font-warn"))).toBe(true);
		expect(bar.contains(role(root, "break-hint"))).toBe(true);
	});

	it("S09 it does not go away by itself", async () => {
		const { root } = await open();
		await settle();
		await wait(700);
		expect(barNode(root).hidden).toBe(false);
		expect(barText(root)).toBe(ZH);
	});

	it("S09 a deck whose links are web addresses, mail, phone, page jumps and paths on this computer gets no bar", async () => {
		const { root } = await open(plainDeck());
		await settle();
		expect(barNode(root).hidden).toBe(true);
		expect(barText(root)).toBe("");
	});

	it("S09 a deck with no links gets no bar", async () => {
		const { root } = await open({ format: "deckjson", version: 1, pages: [{ id: "p1", elements: [] }] });
		expect(barNode(root).hidden).toBe(true);
	});

	it("S09 a deck with only dropped links shows the bar with the dropped count, without Remove all", async () => {
		const deck = { format: "deckjson", version: 1, pages: [{ id: "p1", elements: [{ id: "a", type: "shape", shape: "rect", x: 1, y: 1, w: 9, h: 9, link: { url: "data:text/html,x" } }] }] };
		const { root } = await open(deck);
		expect(barText(root)).toBe("⚠ 有連結要留意：打開時已移除（不安全）1 個");
		expect(role<HTMLElement>(root, "link-bar-remove-all")?.hidden).toBe(true);
		expect(role<HTMLElement>(root, "link-bar-view")?.hidden).toBe(false);
	});

	it("S09 a deck with a link of one kind only names that kind only", async () => {
		const deck = { format: "deckjson", version: 1, pages: [{ id: "p1", elements: [{ id: "a", type: "shape", shape: "rect", x: 1, y: 1, w: 9, h: 9, link: { url: "ms-msdt:id=x" } }] }] };
		const { root } = await open(deck);
		expect(barText(root)).toBe("⚠ 有連結要留意：使用特殊協定 1 個");
	});
});

describe("S09 the bar's View button", () => {
	it("S09 View opens a list with the page and the address of each link, the master as the master", async () => {
		const { root } = await open();
		expect(role<HTMLElement>(root, "link-list")?.hidden).toBe(true);
		press(role(root, "link-bar-view"));
		expect(role<HTMLElement>(root, "link-list")?.hidden).toBe(false);
		expect(rows(root).map(rowText)).toEqual([
			`母版 矩形 ${NETWORK} 移除`,
			`第 1 頁 「hello」 ${UNUSUAL} 移除`,
			`第 1 頁 矩形 ${FILE_HOST} 移除`,
			"第 2 頁 矩形 javascript:alert(1) 已移除",
		]);
	});

	it("S09 the list is in English too", async () => {
		const { root } = await open(linkDeck(), "en");
		press(role(root, "link-bar-view"));
		expect(rows(root).map(rowText)).toEqual([`Master Rectangle ${NETWORK} Remove`, `Slide 1 “hello” ${UNUSUAL} Remove`, `Slide 1 Rectangle ${FILE_HOST} Remove`, "Slide 2 Rectangle javascript:alert(1) Removed"]);
	});

	it("S09 pressing View again closes the list", async () => {
		const { root } = await open();
		press(role(root, "link-bar-view"));
		press(role(root, "link-bar-view"));
		expect(role<HTMLElement>(root, "link-list")?.hidden).toBe(true);
	});

	it("S09 the remove button of a row removes that one link: the shape keeps its place, the others stay, undo brings it back", async () => {
		const { ed, root } = await open();
		press(role(root, "link-bar-view"));
		press(rows(root)[2]?.querySelector('[data-role="link-row-remove"]') ?? null);
		await wait(20);
		expect(linkOf(ed, "s1")).toBeUndefined();
		expect(linkOf(ed, "m1")).toEqual({ url: NETWORK });
		expect(JSON.stringify(ed.deck)).toContain(UNUSUAL);
		expect(barText(root)).toBe("⚠ 有連結要留意：指向別台電腦的檔案 1 個；使用特殊協定 1 個；打開時已移除（不安全）1 個");
		expect(rows(root)).toHaveLength(3);
		expect(role<HTMLElement>(root, "link-list")?.hidden).toBe(false);
		ed.undo();
		await settle();
		expect(linkOf(ed, "s1")).toEqual({ url: FILE_HOST });
		expect(barText(root)).toBe(ZH);
	});

	it("S09 a link in a text run is removed without touching the words", async () => {
		const { ed, root } = await open();
		press(role(root, "link-bar-view"));
		press(rows(root)[1]?.querySelector('[data-role="link-row-remove"]') ?? null);
		await wait(20);
		const t1 = ed.deck.pages[0]?.elements.find((e) => e.id === "t1");
		expect(JSON.stringify(t1)).toContain("hello");
		expect(JSON.stringify(t1)).not.toContain(UNUSUAL);
	});

	it("S09 removing the last one of a kind drops it from the text; removing every link of the bar but the dropped one leaves the dropped count", async () => {
		const { root } = await open();
		press(role(root, "link-bar-view"));
		for (let i = 0; i < 3; i++) {
			press(rows(root)[0]?.querySelector('[data-role="link-row-remove"]') ?? null);
			await wait(20);
		}
		expect(barText(root)).toBe("⚠ 有連結要留意：打開時已移除（不安全）1 個");
		expect(role<HTMLElement>(root, "link-bar-remove-all")?.hidden).toBe(true);
		expect(rows(root).map(rowText)).toEqual(["第 2 頁 矩形 javascript:alert(1) 已移除"]);
	});
});

describe("S09 the bar's Remove all and Dismiss buttons", () => {
	it("S09 Remove all takes off every network and protocol link of the deck, and nothing else", async () => {
		const { ed, root } = await open();
		press(role(root, "link-bar-remove-all"));
		await wait(20);
		for (const id of ["m1", "s1"]) expect(linkOf(ed, id)).toBeUndefined();
		expect(JSON.stringify(ed.deck)).not.toContain(UNUSUAL);
		expect(linkOf(ed, "s2")).toEqual({ url: "https://ok.example/x" });
		expect(linkOf(ed, "s4")).toEqual({ url: "資料/報告.pdf" });
		expect(barText(root)).toBe("⚠ 有連結要留意：打開時已移除（不安全）1 個");
	});

	it("S09 Remove all is one step of undo", async () => {
		const { ed, root } = await open();
		press(role(root, "link-bar-remove-all"));
		await wait(20);
		ed.undo();
		await settle();
		expect(linkOf(ed, "m1")).toEqual({ url: NETWORK });
		expect(linkOf(ed, "s1")).toEqual({ url: FILE_HOST });
		expect(barText(root)).toBe(ZH);
	});

	it("S09 Dismiss hides the bar and the list, and the bar stays away after the deck changes", async () => {
		const { ed, root } = await open();
		press(role(root, "link-bar-view"));
		press(role(root, "link-bar-skip"));
		expect(barNode(root).hidden).toBe(true);
		expect(role<HTMLElement>(root, "link-list")?.hidden).toBe(true);
		await ed.render();
		await settle();
		expect(barNode(root).hidden).toBe(true);
		expect(JSON.stringify(ed.deck)).toContain(UNUSUAL);
	});

	it("S09 each editor has its own bar: dismissing in one leaves the other", async () => {
		const a = await open();
		const b = await open();
		press(role(a.root, "link-bar-skip"));
		expect(barNode(a.root).hidden).toBe(true);
		expect(barNode(b.root).hidden).toBe(false);
	});

	it("S09 after a link is typed into the panel the bar counts it", async () => {
		const { ed, root } = await open(plainDeck());
		expect(barNode(root).hidden).toBe(true);
		const el = ed.deck.pages[0]?.elements[0] as unknown as { link: unknown };
		el.link = { url: NETWORK };
		await ed.render();
		await settle();
		expect(barText(root)).toBe("⚠ 有連結要留意：指向別台電腦的檔案 1 個");
	});
});
