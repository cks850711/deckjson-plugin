// @vitest-environment happy-dom
// S09: the panel's link field carries a mark and one sentence when the link of the selected element is
// the address of a file on another computer or a protocol besides http, https, mailto and tel; a paste
// that brings such links says how many; a path on this computer is never mentioned.
import { describe, expect, it } from "vitest";
import { pasteIn, wrap } from "./clipboard-helpers";
import { enter, pick, tab } from "./layout-helpers";
import { FILE_HOST, NETWORK, UNUSUAL, cleanUp, linkDeck, open, plainDeck, role } from "./link-bar-helpers";

cleanUp();

const NET_ZH = "指向別台電腦上的檔案：Windows 開啟時可能自動送出登入資訊，換一台電腦也多半打不開。連結照原樣保留與匯出。";
const ODD_ZH = "使用特殊協定：點下去會交給系統裡對應的程式處理，只在裝了該程式的電腦上有用。連結照原樣保留與匯出。";
const NET_EN = "Points to a file on another computer: Windows may send sign-in details on its own when it is opened, and it will mostly not open on another machine. The link is kept and exported as it is.";
const ODD_EN = "Uses an unusual protocol: the system hands it to the program registered for it, so it only works where that program is installed. The link is kept and exported as it is.";

const flag = (root: Element) => role<HTMLElement>(root, "link-flag");
const mark = (root: Element) => role<HTMLElement>(root, "link-mark");

async function select(root: Element, id: string): Promise<void> {
	await pick(root, id);
	await tab(root, "effects");
}

describe("S09 the panel marks a link that deserves a look", () => {
	it("S09 a link to a file on another computer shows the mark beside the link field and a sentence", async () => {
		const { root } = await open(linkDeck());
		await select(root, "s1");
		expect(mark(root)?.textContent).toBe("⚠");
		expect(flag(root)?.textContent).toBe(NET_ZH);
		expect(mark(root)?.title).toBe(NET_ZH);
		expect(mark(root)?.closest(".dje-prop-row")?.contains(role(root, "object-link"))).toBe(true);
	});

	it("S09 a link with a protocol of its own says so", async () => {
		const deck = linkDeck();
		(deck.pages[0]?.elements[2] as { link: unknown }).link = { url: UNUSUAL };
		const { root } = await open(deck);
		await select(root, "s2");
		expect(flag(root)?.textContent).toBe(ODD_ZH);
	});

	it("S09 the sentences are in English too", async () => {
		const deck = linkDeck();
		(deck.pages[0]?.elements[2] as { link: unknown }).link = { url: UNUSUAL };
		const { root } = await open(deck, "en");
		await select(root, "s1");
		expect(flag(root)?.textContent).toBe(NET_EN);
		await select(root, "s2");
		expect(flag(root)?.textContent).toBe(ODD_EN);
	});

	it.each(["https://ok.example/x", "mailto:a@b.example", "tel:+886123", "資料/報告.pdf", "C:\\Files\\a.pdf", "../附件.xlsx", "#2"])("S09 the link %j has no mark and no sentence", async (url) => {
		const { root } = await open(plainDeck());
		await select(root, "a");
		await enter(root, "object-link", url);
		expect(mark(root)).toBeNull();
		expect(flag(root)).toBeNull();
	});

	it("S09 an element with no link has none", async () => {
		const { root } = await open(plainDeck());
		await select(root, "a");
		await enter(root, "object-link", "");
		expect(flag(root)).toBeNull();
	});

	it("S09 typing such an address into the field shows the mark at once, and typing a web address takes it away", async () => {
		const { ed, root } = await open(plainDeck());
		await select(root, "a");
		await enter(root, "object-link", NETWORK);
		expect(flag(root)?.textContent).toBe(NET_ZH);
		expect((ed.elements()[0] as unknown as { link: unknown }).link).toEqual({ url: NETWORK });
		await enter(root, "object-link", UNUSUAL);
		expect(flag(root)?.textContent).toBe(ODD_ZH);
		await enter(root, "object-link", "https://ok.example");
		expect(flag(root)).toBeNull();
	});

	it("S09 the field keeps what was typed: the mark is only a reminder, no notice comes from typing", async () => {
		const { root, notices } = await open(plainDeck());
		await select(root, "a");
		await enter(root, "object-link", FILE_HOST);
		expect((role(root, "object-link") as HTMLInputElement).value).toBe(FILE_HOST);
		expect(notices).toEqual([]);
	});
});

const shapeIn = (id: string, link: unknown) => ({ id, type: "shape", shape: "rect", x: 10, y: 10, w: 50, h: 30, link });

describe("S09 a paste that brings such links says so", () => {
	it("S09 a paste with links to another computer and unusual protocols says how many, and keeps them", async () => {
		const { root, ed, notices } = await open(plainDeck());
		const list = [shapeIn("n1", { url: NETWORK }), { id: "n2", type: "text", x: 10, y: 60, w: 100, h: 30, paras: [{ runs: [{ text: "a", link: { url: UNUSUAL } }, { text: "b", link: { url: "https://ok.example" } }] }] }];
		await pasteIn(root, wrap(list));
		expect(notices).toEqual(["貼上的內容帶有指向別台電腦的檔案或使用特殊協定的連結：2 個，已照原樣保留。"]);
		expect(JSON.stringify(ed.elements())).toContain(NETWORK.replace(/\\/g, "\\\\"));
	});

	it("S09 the notice is in English too", async () => {
		const { root, notices } = await open(plainDeck(), "en");
		await pasteIn(root, wrap([shapeIn("n1", { url: FILE_HOST })]));
		expect(notices).toEqual(["Pasted content carries links to a file on another computer or with an unusual protocol: 1. They were kept as they are."]);
	});

	it.each(["https://ok.example", "mailto:a@b.example", "tel:+1", "資料/報告.pdf", "C:\\Files\\a.pdf", "../x.xlsx"])("S09 a paste whose link is %j has no notice", async (url) => {
		const { root, notices } = await open(plainDeck());
		await pasteIn(root, wrap([shapeIn("n1", { url })]));
		expect(notices).toEqual([]);
	});

	it("S09 links that were already in the deck are not counted again by a paste of something without links", async () => {
		const { root, notices } = await open(linkDeck());
		await pasteIn(root, wrap([{ id: "n1", type: "shape", shape: "rect", x: 10, y: 10, w: 50, h: 30 }]));
		expect(notices).toEqual([]);
	});

	it("S09 a pasted link of a kind that is refused (a script) is not counted as a reminder", async () => {
		const { root, notices } = await open(plainDeck());
		await pasteIn(root, wrap([shapeIn("n1", { url: "javascript:alert(1)" })]));
		expect(notices).toEqual([]);
	});
});
