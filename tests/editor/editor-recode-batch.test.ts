// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { dataUrlBytes, fmtBytes, savedPercent } from "../../src/core/model/recode";
import { click, clickTab, dump, open, pic, role, roles, tick, useFakeCodec, wait, type Shell } from "./recode-helpers";

useFakeCodec();

const image = (id: string, url: string, w: number, h: number, nat: [number, number]) => ({ id, type: "image", x: 10, y: 10, w, h, dataUrl: url, natW: nat[0], natH: nat[1] });
const text = (id: string) => ({ id, type: "text", x: 10, y: 400, w: 100, h: 30, paras: [{ runs: [{ text: "t" }] }] });
const jpeg = (w: number, h: number) => pic(w, h, "", "image/jpeg");

const deckOf = (pictures: boolean) => ({
	format: "deckjson",
	version: 1,
	lang: "zh-TW",
	master: { on: true, elements: pictures ? [image("m1", pic(1000, 625), 240, 150, [1000, 625]), text("m2")] : [text("m2")] },
	pages: pictures
		? [
			{ id: "p1", elements: [image("a1", jpeg(1200, 800), 360, 240, [1200, 800]), image("a2", pic(1000, 625), 320, 200, [1000, 625]), image("a3", pic(400, 200), 200, 100, [400, 200])], bgImage: jpeg(3000, 1688) },
			{ id: "p2", elements: [image("a4", pic(400, 300, "a"), 160, 120, [400, 300]), image("a5", jpeg(1200, 800), 480, 320, [1200, 800])] },
			{ id: "p3", elements: [text("b1")], bgImage: jpeg(2200, 1238) },
			{ id: "p4", elements: [text("b2")] },
		]
		: [{ id: "p1", elements: [text("b1")] }, { id: "p2", elements: [] }],
});

const deck = deckOf(true);
const groups = (s: Shell) => roles(s.root, "batch-group");
const group = (s: Shell, scope: string) => groups(s).find((g) => g.dataset.scope === scope);
const scopes = (s: Shell) => groups(s).map((g) => g.dataset.scope);
const tabs = (s: Shell) => roles(s.root, "prop-tab").map((t) => t.dataset.tab);
const data = (s: Shell): { pages: { bgImage?: string; elements: { id: string; dataUrl: string }[] }[]; master: { elements: { id: string; dataUrl?: string }[] } } => dump(s.ed) as never;
const openPage = async (s: Shell, i: number) => {
	click(s.root.querySelectorAll('[data-role="page-item"]')[i] ?? null);
	await tick();
};
const press = async (s: Shell, what: string, answer = true) => {
	s.answers.push(answer);
	const was = s.asked.length + s.told.length;
	click(role(s.root, "batch-recode", ["data-batch", what]));
	await wait(120);
	// A slow machine is still working the pictures out: wait for the question or the notice
	for (let i = 0; i < 500 && s.ed.services.confirm && s.asked.length + s.told.length === was; i++) await wait(10);
	await wait(20);
};
const sum = (urls: string[]) => urls.reduce((a, u) => a + dataUrlBytes(u), 0);

describe("K35 the page panel's two tabs", () => {
	it("K35 with nothing selected the panel has a page tab and a tools tab, and opens on the page tab", async () => {
		const s = await open(deck);
		expect(tabs(s)).toEqual(["layout", "content"]);
		expect(role(s.root, "prop-tab")?.dataset.tab).toBe("layout");
		expect(role(s.root, "page-skip")).toBeTruthy();
		expect(role(s.root, "page-bg-image")).toBeTruthy();
	});

	it("K35 the tools tab holds the page, whole-deck and whole-deck background groups; the page tab only this page's background", async () => {
		const s = await open(deck);
		expect(scopes(s)).toEqual(["pagebg"]);
		clickTab(s.root, "content");
		expect(scopes(s)).toEqual(["page", "deck", "deckbg"]);
		expect(role(s.root, "page-skip")).toBeNull();
	});

	it("K35 each group says how many pictures and how much they are, and has three buttons", async () => {
		const s = await open(deck);
		clickTab(s.root, "content");
		const d = data(s);
		const page = group(s, "page");
		expect([page?.dataset.count, page?.dataset.total]).toEqual(["3", fmtBytes(sum((d.pages[0] as { elements: { dataUrl: string }[] }).elements.map((e) => e.dataUrl)))]);
		const whole = group(s, "deck");
		expect(whole?.dataset.count).toBe("6");
		expect(group(s, "deckbg")?.dataset.count).toBe("2");
		for (const g of groups(s)) expect(Array.from(g.querySelectorAll('[data-role="batch-recode"]')).map((b) => (b as HTMLElement).dataset.batch)).toEqual(["web", "std", "print"].map((p) => `${g.dataset.scope}:${p}`));
	});

	it("K35 a page without a background has no background group; one with only a background has no picture group", async () => {
		const s = await open(deck);
		await openPage(s, 1);
		expect(scopes(s)).toEqual([]);
		clickTab(s.root, "content");
		expect(scopes(s)).toEqual(["page", "deck", "deckbg"]);
		await openPage(s, 2);
		expect(scopes(s)).toEqual(["deck", "deckbg"]);
		clickTab(s.root, "layout");
		expect(scopes(s)).toEqual(["pagebg"]);
	});

	it("K35 a page with nothing at all keeps only the whole-deck groups", async () => {
		const s = await open(deck);
		await openPage(s, 3);
		expect(scopes(s)).toEqual([]);
		clickTab(s.root, "content");
		expect(scopes(s)).toEqual(["deck", "deckbg"]);
	});

	it("K35 a deck with no pictures and no backgrounds has no tab bar and no groups", async () => {
		const s = await open(deckOf(false));
		expect(tabs(s)).toEqual([]);
		expect(groups(s)).toEqual([]);
		expect(role(s.root, "page-skip")).toBeTruthy();
	});

	it("K35 the tab chosen is kept from page to page and is not the tab of a selected element", async () => {
		const s = await open(deck);
		clickTab(s.root, "content");
		await openPage(s, 1);
		expect(scopes(s)).toEqual(["page", "deck", "deckbg"]);
		s.ed.setSelection(["a4"]);
		await tick();
		expect(role(s.root, "prop-tab", ["data-tab", "layout"])?.classList.contains("dje-on")).toBe(true);
		s.ed.setSelection([]);
		await tick();
		expect(scopes(s)).toEqual(["page", "deck", "deckbg"]);
	});

	it("K35 clearing the page's background takes its group away", async () => {
		const s = await open(deck);
		click(role(s.root, "page-bg-clear"));
		await tick();
		expect(scopes(s)).toEqual([]);
		clickTab(s.root, "content");
		expect(group(s, "deckbg")?.dataset.count).toBe("1");
	});

	it("K35 deleting a picture changes the page group's count", async () => {
		const s = await open(deck);
		clickTab(s.root, "content");
		s.ed.setSelection(["a1"]);
		await tick();
		s.ed.handleKey(new KeyboardEvent("keydown", { key: "Delete", bubbles: true, cancelable: true }));
		await tick();
		s.ed.setSelection([]);
		await tick();
		expect(group(s, "page")?.dataset.count).toBe("2");
	});
});

describe("K35 compressing a whole group", () => {
	it("K35 asking first, in these words, with the totals before and after", async () => {
		const s = await open(deck);
		clickTab(s.root, "content");
		const before = (data(s).pages[0] as { elements: { dataUrl: string }[] }).elements.map((e) => e.dataUrl);
		await press(s, "page:web");
		const after = (data(s).pages[0] as { elements: { dataUrl: string }[] }).elements.map((e) => e.dataUrl);
		expect(s.asked).toEqual([`本頁圖片：將壓縮 3 張圖片\n\n${fmtBytes(sum(before))} → ${fmtBytes(sum(after))}\u3000省 ${savedPercent(sum(before), sum(after))}%\n檔位：1.5× · 144 PPI · 投影用\n\n這個操作不可逆（但可以用 Undo 還原）。要繼續嗎？`]);
	});

	it("K35 an agreed press shrinks the pictures of this page only, as one undo step", async () => {
		const s = await open(deck);
		clickTab(s.root, "content");
		const before = data(s);
		const orig = dump(s.ed);
		await press(s, "page:web");
		const d = data(s);
		expect((d.pages[0]?.elements ?? []).map((e, i) => dataUrlBytes(e.dataUrl) < dataUrlBytes(before.pages[0]?.elements[i]?.dataUrl ?? ""))).toEqual([true, true, true]);
		expect(d.pages[1]).toEqual(before.pages[1]);
		expect(d.pages[0]?.bgImage).toBe(before.pages[0]?.bgImage);
		expect(d.master).toEqual(before.master);
		s.ed.undo();
		await tick();
		expect(dump(s.ed)).toEqual(orig);
	});

	it("K35 the group's total follows the new pictures", async () => {
		const s = await open(deck);
		clickTab(s.root, "content");
		const was = group(s, "page")?.dataset.total;
		await press(s, "page:web");
		expect(group(s, "page")?.dataset.total).not.toBe(was);
		expect(group(s, "page")?.dataset.total).toBe(fmtBytes(sum((data(s).pages[0]?.elements ?? []).map((e) => e.dataUrl))));
	});

	it("K35 a refusal changes nothing and takes no undo step", async () => {
		const s = await open(deck);
		clickTab(s.root, "content");
		const orig = dump(s.ed);
		await press(s, "page:web", false);
		expect(s.asked).toHaveLength(1);
		expect(dump(s.ed)).toEqual(orig);
		expect((group(s, "page")?.querySelector('[data-role="batch-recode"]') as HTMLButtonElement).disabled).toBe(false);
	});

	it("K35 the whole deck's pictures include the master's and leave every background alone", async () => {
		const s = await open(deck);
		clickTab(s.root, "content");
		const before = data(s);
		await press(s, "deck:web");
		const d = data(s);
		expect(dataUrlBytes(d.master.elements[0]?.dataUrl ?? "")).toBeLessThan(dataUrlBytes(before.master.elements[0]?.dataUrl ?? ""));
		expect(d.pages[1]?.elements.map((e) => e.dataUrl)).not.toEqual(before.pages[1]?.elements.map((e) => e.dataUrl));
		expect(d.pages.map((p) => p.bgImage)).toEqual(before.pages.map((p) => p.bgImage));
		s.ed.undo();
		await tick();
		expect(data(s)).toEqual(before);
	});

	it("K35 a picture that is already small enough stays, and the question says so", async () => {
		const s = await open(deck);
		clickTab(s.root, "content");
		await press(s, "page:std");
		expect(s.asked[0]?.split("\n")[0]).toBe("本頁圖片：將壓縮 2 張圖片（另 1 張已夠小，維持原狀）");
	});

	it("K35 a background is scaled to the whole slide and the question names it", async () => {
		const s = await open(deck);
		await press(s, "pagebg:web");
		expect(s.asked[0]?.split("\n")[0]).toBe("本頁背景圖：將壓縮 1 張圖片");
		const bg = data(s).pages[0]?.bgImage ?? "";
		expect(atob(bg.slice(bg.indexOf(",") + 1)).startsWith("1920x1080")).toBe(true);
	});

	it("K35 the whole-deck backgrounds: those too small for the size stay", async () => {
		const s = await open(deck);
		clickTab(s.root, "content");
		const before = data(s);
		await press(s, "deckbg:std");
		expect(s.asked[0]?.split("\n")[0]).toBe("整份簡報背景圖：將壓縮 1 張圖片（另 1 張已夠小，維持原狀）");
		const d = data(s);
		expect(d.pages[0]?.bgImage).not.toBe(before.pages[0]?.bgImage);
		expect(d.pages[2]?.bgImage).toBe(before.pages[2]?.bgImage);
	});

	it("K35 when nothing can be made smaller the person is told and not asked", async () => {
		const s = await open(deck);
		await openPage(s, 1);
		clickTab(s.root, "content");
		const orig = dump(s.ed);
		await press(s, "page:print");
		expect(s.asked).toEqual([]);
		expect(s.told).toEqual(["本頁圖片的 2 張圖都已經小於「3×（288 PPI）」這個檔位，沒有壓縮空間。"]);
		expect(dump(s.ed)).toEqual(orig);
	});

	it("K35 pressing the same size again finds nothing left", async () => {
		const s = await open(deck);
		clickTab(s.root, "content");
		await press(s, "page:web");
		await press(s, "page:web");
		expect(s.asked).toHaveLength(1);
		expect(s.told).toEqual(["本頁圖片的 3 張圖都已經小於「1.5×（144 PPI）」這個檔位，沒有壓縮空間。"]);
	});

	it("K35 pictures first and then backgrounds, each by its own group", async () => {
		const s = await open(deck);
		clickTab(s.root, "content");
		await press(s, "deck:web");
		await press(s, "deckbg:web");
		expect(s.asked.map((m) => m.split("：")[0])).toEqual(["整份簡報圖片", "整份簡報背景圖"]);
		const d = data(s);
		expect(atob((d.pages[2]?.bgImage ?? "").split(",")[1] ?? "").startsWith("1920x1080")).toBe(true);
	});

	it("K35 the English question says the same in English", async () => {
		const s = await open(deck, { lang: "en" });
		clickTab(s.root, "content");
		await press(s, "page:std");
		expect(s.asked[0]).toContain("This slide: 2 image(s) will be compressed (1 more already small enough, left as they are)");
		expect(s.asked[0]).toContain("Level: 2× · 192 PPI · Standard");
		expect(s.asked[0]).toContain("Continue?");
	});

	it("K35 without a shell that can ask, nothing is compressed", async () => {
		const s = await open(deck, { confirm: false });
		clickTab(s.root, "content");
		const orig = dump(s.ed);
		click(role(s.root, "batch-recode", ["data-batch", "page:web"]));
		await wait(120);
		expect(dump(s.ed)).toEqual(orig);
	});
});
