// @vitest-environment happy-dom
// K61: the words of reminders and explanations. The link bar says how many links its button takes off and each
// row says which object or which words carry the link; the line-break note is plain; the two "中" of the
// alignment rows are told apart by a label; the help places things where the panel has them.
import { describe, expect, it } from "vitest";
import { helpContent } from "../../src/editor/help/content";
import { dialogStringsFor } from "../../src/shell/dialog-i18n";
import { hintDeck, hintText, open as openHint, role as hintRole, settle as hintSettle, cleanUp as cleanHint } from "./break-hint-helpers";
import { cleanUp as cleanLinks, linkDeck, linkOf, open as openLinks, press, role, rows, wait } from "./link-bar-helpers";
import { cleanUp as cleanPanels, open as openPanel, pick, tab } from "./layout-helpers";

cleanLinks();
cleanPanels();
cleanHint();

const button = (root: Element) => role<HTMLButtonElement>(root, "link-bar-remove-all") as HTMLButtonElement;
const NONE = { charts: 0, equations: 0, videos: 0, unknown: 0 };

describe("K61 the link bar's remove button says how many and takes off only those", () => {
	it.each([["zh", "移除這 3 個", "移除這 1 個"], ["en", "Remove these 3", "Remove this one"]])("K61 (%s) names the number of links", async (lang, many, one) => {
		const { root } = await openLinks(linkDeck(), lang);
		expect(button(root).textContent).toBe(many);
		press(role(root, "link-bar-view"));
		for (let i = 0; i < 2; i++) {
			press(rows(root)[0]?.querySelector('[data-role="link-row-remove"]') ?? null);
			await wait(20);
		}
		expect(button(root).textContent).toBe(one);
	});

	it("K61 leaves web links on an object, on words and in a table cell alone", async () => {
		const web = { url: "https://ok.example/w" };
		const bad = { url: "ftp://files.example/x" };
		const deck = { format: "deckjson", version: 1, pages: [{ id: "p1", elements: [
			{ id: "t", type: "text", x: 10, y: 10, w: 200, h: 40, paras: [{ runs: [{ text: "a", link: web }, { text: "b", link: bad }] }] },
			{ id: "tb", type: "table", x: 10, y: 100, colW: [100, 100], rowH: [30], cells: [[{ runs: [{ text: "c", link: web }] }, { runs: [{ text: "d", link: bad }] }]] },
			{ id: "s", type: "shape", shape: "rect", x: 10, y: 200, w: 40, h: 40, link: web },
		] }] };
		const { ed, root } = await openLinks(deck);
		expect(button(root).textContent).toBe("移除這 2 個");
		press(button(root));
		await wait(20);
		const left = JSON.stringify(ed.deck);
		expect(left.match(/ok\.example/g)).toHaveLength(3);
		expect(left).not.toContain("ftp:");
		expect(linkOf(ed, "s")).toEqual(web);
	});
});

describe("K61 each row of the link list says what carries the link", () => {
	const what = (root: Element) => rows(root).map((r) => r.querySelector('[data-role="link-row-what"]')?.textContent);

	it("K61 the words where there are words, else the kind of object; removed ones too", async () => {
		const { root } = await openLinks();
		press(role(root, "link-bar-view"));
		expect(what(root)).toEqual(["矩形", "「hello」", "矩形", "矩形"]);
	});

	it("K61 long words are cut after the first fourteen, and a table is a table", async () => {
		const link = { url: "ftp://files.example/x" };
		const deck = { format: "deckjson", version: 1, pages: [{ id: "p1", elements: [
			{ id: "t", type: "text", x: 10, y: 10, w: 200, h: 40, link, paras: [{ runs: [{ text: "一二三四五六七八九十甲乙丙丁戊己" }] }] },
			{ id: "tb", type: "table", x: 10, y: 100, colW: [100], rowH: [30], link, cells: [[{ text: "c" }]] },
			{ id: "tc", type: "table", x: 10, y: 200, colW: [100], rowH: [30], cells: [[{ runs: [{ text: "cell words", link }] }]] },
		] }] };
		const { root } = await openLinks(deck);
		press(role(root, "link-bar-view"));
		expect(what(root)).toEqual(["「一二三四五六七八九十甲乙丙丁…」", "表格", "「cell words」"]);
	});
});

describe("K61 the line-break note is in plain words", () => {
	it("K61 (zh) says numbers and units may be split", async () => {
		const { root } = await openHint(hintDeck());
		await hintSettle();
		expect(hintText(root)).toBe("ℹ 3 處的數字和單位，自動換行時可能被拆到兩行");
		const tip = hintRole<HTMLElement>(root, "break-hint")?.title ?? "";
		expect(tip).toContain("Cmd/Ctrl+Shift+空白");
		expect(tip).toContain("Cmd/Ctrl+Shift+連字號");
		expect(tip).not.toMatch(/dash|不斷行|元素/);
		expect(tip.length).toBeLessThan(120);
	});

	it("K61 (en) says the same", async () => {
		const { root } = await openHint(hintDeck(), "en");
		await hintSettle();
		expect(hintText(root)).toBe("ℹ Numbers and units that automatic line wrapping may split: 3");
		const tip = hintRole<HTMLElement>(root, "break-hint")?.title ?? "";
		expect(tip).toContain("Cmd/Ctrl+Shift+Space");
		expect(tip).not.toMatch(/no-break|element/i);
	});
});

describe("K61 the export notice says where the file is", () => {
	it("K61 says the top level of the vault when the file is not in a folder, and shows the folder otherwise", () => {
		expect(dialogStringsFor("zh-TW").exported("talk.pptx", NONE)).toBe("已匯出到「talk.pptx」（庫的最上層）");
		expect(dialogStringsFor("en").exported("talk.pptx", NONE)).toBe("Exported to talk.pptx (top level of the vault)");
		expect(dialogStringsFor("zh-TW").exported("A/B/talk.pptx", NONE)).toBe("已匯出到「A/B/talk.pptx」");
		expect(dialogStringsFor("en").exported("A/talk.pptx", NONE)).toBe("Exported to A/talk.pptx");
	});
});

describe("K61 the two 中 of the alignment buttons are told apart", () => {
	const labels = (root: Element, roles: string[]) => roles.map((r) => role(root, r)?.closest(".dje-prop-row")?.querySelector(":scope > label")?.textContent);

	it.each([["zh", "水平", "垂直"], ["en", "Horiz.", "Vert."]])("K61 (%s) in a text box, a shape with text and table cells", async (lang, h, v) => {
		const { root } = await openPanel(lang);
		for (const [id, name] of [["t1", "content"], ["s2", "content"], ["tb1", "cells"]] as const) {
			await pick(root, id);
			await tab(root, name);
			expect(labels(root, ["text-align", "text-valign"]), id).toEqual([h, v]);
		}
	});

	it("K61 in the panel of several objects too", async () => {
		const { ed, root } = await openPanel();
		ed.selIds = ["t1", "s1"];
		await ed.render();
		expect(labels(root, ["align-h", "align-v"])).toEqual(["水平", "垂直"]);
	});
});

describe("K61 the help puts things where the panel has them", () => {
	const text = (lang: "zh" | "en") => new DOMParser().parseFromString(helpContent(lang).html, "text/html").body.textContent ?? "";

	it("K61 merging is written under the tab that holds the Merge section on screen", async () => {
		const { root } = await openPanel();
		await pick(root, "tb1");
		const holds: string[] = [];
		for (const name of ["layout", "structure", "cells"]) {
			await tab(root, name);
			const shown = Array.from(root.querySelectorAll(".dje-prop-sub")).some((n) => n.textContent === "合併");
			if (shown) holds.push(root.querySelector(`[data-role="prop-tab"][data-tab="${name}"]`)?.textContent ?? "");
		}
		expect(holds).toEqual(["儲存格"]);
		expect(text("zh")).toContain("右欄「儲存格」分頁的「合併」段");
		expect(text("zh")).toContain("表格管欄列結構，儲存格管格子裡的樣式、框線與合併");
		expect(text("en")).toContain("The “Merge” section of the right panel's “Cells” tab");
		expect(text("en")).toContain("Table handles the column/row structure, Cells handles the style, borders and merging");
	});

	it("K61 names the two tabs the slide's own panel has with pictures, and no link control that is not there", () => {
		expect(text("zh")).toContain("有圖片時分「頁面」「工具」兩頁");
		expect(text("en")).toContain("with pictures it has two tabs, Slide and Tools");
		expect(text("zh")).not.toContain("文字樣式 → 超連結");
		expect(text("en")).not.toContain("Text style → Hyperlink");
	});

	it("K61 quotes the line-break note and the restore button as they are on screen", () => {
		expect(text("zh")).toContain("ℹ N 處的數字和單位，自動換行時可能被拆到兩行");
		expect(text("en")).toContain("ℹ Numbers and units that automatic line wrapping may split: N");
		expect(text("zh")).toContain("不還原");
		expect(text("en")).toContain("Don't restore");
	});
});

describe("K70 the zoom buttons and the line-break note say what they mean", () => {
	it.each([
		["zh", ["整頁：整張投影片都看得到，最大 100%", "適寬：投影片寬度填滿畫布，上下可能要捲動", "適高：投影片高度填滿畫布，左右可能要捲動"], /自動換行時可能被拆到兩行/],
		["en", ["Fit page", "Fit width", "Fit height"], /automatic line wrapping may split/],
	])("K70 (%s) each of the three buttons says what is in view and the note says who splits", async (lang, titles, note) => {
		const { root } = await openHint(hintDeck(), lang);
		await hintSettle();
		const said = ["fit-page", "fit-width", "fit-height"].map((r) => (role(root, r) as HTMLElement).title);
		titles.forEach((t, i) => expect(said[i]).toContain(t));
		expect(new Set(said).size).toBe(3);
		expect(hintText(root)).toMatch(note);
	});
});
