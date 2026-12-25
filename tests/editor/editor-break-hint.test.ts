// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { cleanUp, fontNode, hintDeck, hintNode, hintText, installFonts, open, role, settle, tick, wait } from "./break-hint-helpers";

cleanUp();

const click = (n: Element) => n.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
const setText = (ed: { deck: { pages: { elements: unknown[] }[] } }, id: string, s: string) => {
	const el = ed.deck.pages.flatMap((p) => p.elements).find((e) => (e as { id: string }).id === id) as { paras: { runs: { text: string }[] }[] };
	el.paras[0]!.runs[0]!.text = s;
};

describe("K31 the status bar counts writings a line break can split", () => {
	it("K31 the hint sits in the bar under the canvas, next to the zoom controls", async () => {
		const { root } = await open();
		const bar = role(root, "view-bar") as HTMLElement;
		expect(bar.contains(hintNode(root))).toBe(true);
		expect(bar.contains(fontNode(root))).toBe(true);
		expect(bar.contains(role(root, "zoom-input"))).toBe(true);
	});
	it("K31 a deck with such writings says how many spots after a short pause", async () => {
		const { root } = await open();
		await settle();
		expect(hintText(root)).toBe("ℹ 3 處的數字和單位，自動換行時可能被拆到兩行");
		expect(hintNode(root).hidden).toBe(false);
	});
	it("K31 the count does not change at once when the text changes, only after the pause", async () => {
		const { ed, root } = await open();
		await settle();
		setText(ed, "b", "fine");
		await ed.render();
		expect(hintText(root)).toBe("ℹ 3 處的數字和單位，自動換行時可能被拆到兩行");
		await settle();
		expect(hintText(root)).toBe("ℹ 1 處的數字和單位，自動換行時可能被拆到兩行");
	});
	it("K31 a burst of changes counts once, after the last one", async () => {
		const { ed, root } = await open();
		await settle();
		setText(ed, "b", "fine");
		void ed.render();
		await wait(200);
		void ed.render();
		await wait(200);
		expect(hintText(root)).toBe("ℹ 3 處的數字和單位，自動換行時可能被拆到兩行");
		await settle();
		expect(hintText(root)).toBe("ℹ 1 處的數字和單位，自動換行時可能被拆到兩行");
	});
	it("K31 when nothing is left the hint is empty and hidden", async () => {
		const { ed, root } = await open();
		await settle();
		setText(ed, "b", "fine");
		setText(ed, "c", "fine");
		await ed.render();
		await settle();
		expect(hintText(root)).toBe("");
		expect(hintNode(root).hidden).toBe(true);
	});
	it("K31 a deck without any gets an empty hint", async () => {
		const { root } = await open({ format: "deckjson", version: 1, pages: [{ id: "p1", elements: [] }] });
		await settle();
		expect(hintText(root)).toBe("");
	});
	it("K31 the English interface says it in English", async () => {
		const { root } = await open(hintDeck(), "en");
		await settle();
		expect(hintText(root)).toBe("ℹ Numbers and units that automatic line wrapping may split: 3");
	});
	it("K31 hidden elements and notes are not counted", async () => {
		const deck = hintDeck();
		deck.pages[1]!.elements.push({ id: "h", type: "text", x: 0, y: 0, w: 10, h: 10, hidden: true, paras: [{ runs: [{ text: "9 mm" }] }] } as never);
		(deck.pages[0] as Record<string, unknown>).notes = "5 V";
		const { root } = await open(deck);
		await settle();
		expect(hintText(root)).toBe("ℹ 3 處的數字和單位，自動換行時可能被拆到兩行");
	});
	it("K31 the page does not move: the bar keeps its own children and the hint is a button that takes no focus", async () => {
		const { root } = await open();
		await settle();
		expect(hintNode(root).tagName).toBe("BUTTON");
		const down = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
		hintNode(root).dispatchEvent(down);
		expect(down.defaultPrevented).toBe(true);
	});
});

describe("K31 pressing the hint goes to the next element", () => {
	it("K31 the first press selects the first element with such writing, opens its page and lists the fragments", async () => {
		const { ed, root } = await open();
		await settle();
		click(hintNode(root));
		await tick();
		await settle();
		expect(ed.selIds).toEqual(["b"]);
		expect(ed.pageId).toBe("p1");
		expect(hintText(root)).toBe("ℹ 3 處的數字和單位，自動換行時可能被拆到兩行　▸ 第 1 頁／Set 2 GHz, F-42%：「2 GHz」「F-42%」　（1/2）");
	});
	it("K31 the next press moves on, across pages, and the last wraps to the first", async () => {
		const { ed, root } = await open();
		await settle();
		for (const [id, page] of [["b", "p1"], ["c", "p2"], ["b", "p1"]] as const) {
			click(hintNode(root));
			await tick();
			await settle();
			expect([ed.selIds[0], ed.pageId]).toEqual([id, page]);
		}
		expect(hintText(root)).toContain("（1/2）");
	});
	it("K31 more than three fragments are cut with a count", async () => {
		const many = hintDeck();
		many.pages[0]!.elements = [{ id: "z", type: "text", x: 0, y: 0, w: 10, h: 10, paras: [{ runs: [{ text: "1 mm 2 mm 3 mm 4 mm 5 mm" }] }] }];
		const { root } = await open(many);
		await settle();
		click(hintNode(root));
		await tick();
		await settle();
		expect(hintText(root)).toContain("「1 mm」「2 mm」「3 mm」…等 5 處");
	});
	it("K31 the English labels read in English", async () => {
		const { root } = await open(hintDeck(), "en");
		await settle();
		click(hintNode(root));
		await tick();
		await settle();
		expect(hintText(root)).toContain("▸ Slide 1 / Set 2 GHz, F-42%:");
	});
	it("K31 an element in the master is reached by entering master editing", async () => {
		const deck = hintDeck({ master: { on: true, flatten: false, elements: [{ id: "m1", type: "text", x: 0, y: 0, w: 200, h: 40, paras: [{ runs: [{ text: "Footer 5 V" }] }] }] } });
		const { ed, root } = await open(deck);
		await settle();
		expect(hintText(root)).toBe("ℹ 4 處的數字和單位，自動換行時可能被拆到兩行");
		click(hintNode(root));
		await tick();
		await settle();
		expect(ed.masterEdit).toBe(true);
		expect(ed.selIds).toEqual(["m1"]);
		expect(hintText(root)).toContain("▸ 母版／Footer 5 V：「5 V」");
		click(hintNode(root));
		await tick();
		await settle();
		expect(ed.masterEdit).toBe(false);
		expect(ed.selIds).toEqual(["b"]);
	});
	it("K31 fixing the element drops the pointer to it and keeps the count", async () => {
		const { ed, root } = await open();
		await settle();
		click(hintNode(root));
		await tick();
		await settle();
		setText(ed, "b", "fine");
		await ed.render();
		await settle();
		expect(hintText(root)).toBe("ℹ 1 處的數字和單位，自動換行時可能被拆到兩行");
	});
	it("K31 the press changes nothing in the deck and leaves no undo step", async () => {
		const { ed, root } = await open();
		await settle();
		const before = JSON.stringify(ed.deck);
		click(hintNode(root));
		await tick();
		await settle();
		expect(JSON.stringify(ed.deck)).toBe(before);
		ed.undo();
		await tick();
		expect(JSON.stringify(ed.deck)).toBe(before);
	});
});

describe("K31 the status bar warns about fonts the computer lacks", () => {
	it("K31 with none of the deck's fonts installed it names them and says the canvas uses a substitute", async () => {
		const { root } = await open();
		await settle();
		expect(fontNode(root).textContent).toBe("⚠ 本機未安裝 Noto Sans CJK TC、Arial：畫布以替代字體預覽（折行位置可能不同），匯出仍寫原字體名");
		expect(fontNode(root).title).toContain("全簡報設定");
	});
	it("K31 only the fonts that are missing are named, each once", async () => {
		installFonts(["Arial"]);
		const { root } = await open();
		await settle();
		expect(fontNode(root).textContent).toContain("本機未安裝 Noto Sans CJK TC：");
		expect(fontNode(root).textContent).not.toContain("Arial");
	});
	it("K31 with every font installed there is no warning and no tooltip", async () => {
		installFonts(["PingFang TC", "Arial"]);
		const { root } = await open();
		await settle();
		expect(fontNode(root).textContent).toBe("");
		expect(fontNode(root).title).toBe("");
		expect(fontNode(root).hidden).toBe(true);
	});
	it("K31 the deck's own fonts are the ones checked", async () => {
		installFonts(["Arial", "Noto Sans CJK TC"]);
		const { root } = await open(hintDeck({ fonts: { ea: "Zzz Mincho", latin: "Arial", tableLatin: "Arial" } }));
		await settle();
		expect(fontNode(root).textContent).toContain("本機未安裝 Zzz Mincho：");
	});
	it("K31 the English interface warns in English", async () => {
		const { root } = await open(hintDeck(), "en");
		await settle();
		expect(fontNode(root).textContent).toBe("⚠ Not installed on this computer: Noto Sans CJK TC, Arial. The canvas previews with a substitute font (line breaks may differ); the export still uses the original font name");
		expect(fontNode(root).title).toContain("Deck settings");
	});
	it("K31 the warning does not change the deck, which still names the original fonts", async () => {
		const { ed } = await open(hintDeck({ fonts: { ea: "Zzz Mincho", latin: "Arial", tableLatin: "Arial" } }));
		await settle();
		expect(ed.deck.fonts.ea).toBe("Zzz Mincho");
	});
});

describe("K31 two editors and shutting down", () => {
	it("K31 two editors keep their own hints", async () => {
		const a = await open();
		const b = await open({ format: "deckjson", version: 1, pages: [{ id: "p1", elements: [] }] });
		await settle();
		expect(hintText(a.root)).toBe("ℹ 3 處的數字和單位，自動換行時可能被拆到兩行");
		expect(hintText(b.root)).toBe("");
	});
	it("K31 closing an editor with a count still waiting does not fail", async () => {
		const { ed } = await open();
		const errors: unknown[] = [];
		const onError = (e: ErrorEvent) => errors.push(e.error);
		window.addEventListener("error", onError);
		await ed.render();
		ed.destroy();
		await settle();
		window.removeEventListener("error", onError);
		expect(errors).toEqual([]);
	});
});
