// @vitest-environment happy-dom
/* Tests added after the stage 4 mutation run (W17): the link reminder bar (S09), the panel's link
 * field (S06, S09) and the deck the shell saves while text is being typed (W05). */
import { describe, expect, it } from "vitest";
import { mount } from "../../src/editor/index";
import { EFFECT_CHANGES } from "../../src/editor/props-effects";
import { cleanUpEditors, caret, dbl, deck as textDeck } from "./format-helpers";
import { input, typeAtCaret } from "./cell-edit-helpers";
import { enter, pick, tab } from "./layout-helpers";
import { NETWORK, barNode, barText, cleanUp, open, press, role, rows, tick } from "./link-bar-helpers";

cleanUp();
cleanUpEditors();

const shape = (id: string, y: number, link?: unknown) => ({ id, type: "shape", shape: "rect", x: 10, y, w: 50, h: 30, fill: "E63946", ...(link ? { link } : {}) });
const SCRIPT = "javascript:alert(1)";

/** The master drops a script link, page 1 drops one, page 2 keeps a network link. */
const spread = () => ({
	format: "deckjson",
	version: 1,
	lang: "zh-TW",
	master: { on: true, elements: [shape("m1", 300, { url: SCRIPT })] },
	pages: [
		{ id: "p1", elements: [shape("a", 60, { url: "javascript:x" })] },
		{ id: "p2", elements: [shape("b", 60, { url: NETWORK })] },
	],
});

const list = (root: Element) => role<HTMLElement>(root, "link-list") as HTMLElement;

describe("W17 the list under the bar", () => {
	it("W17 each row names its page (the master, the page number of a kept link and of a dropped one) and shows the address", async () => {
		const { root } = await open(spread());
		press(role(root, "link-bar-view"));
		expect(list(root).hidden).toBe(false);
		const found = rows(root).map((r) => Array.from(r.children).map((c) => c.textContent));
		expect(found).toEqual([
			["第 2 頁 矩形", NETWORK, "移除"],
			["母版 矩形", SCRIPT, "已移除"],
			["第 1 頁 矩形", "javascript:x", "已移除"],
		]);
	});

	it("W17 the list is in English too, and a kept link on the master is the master", async () => {
		const { root } = await open({ ...spread(), master: { on: true, elements: [shape("m1", 300, { url: NETWORK })] } }, "en");
		press(role(root, "link-bar-view"));
		expect(rows(root).map((r) => r.children[0]?.textContent)).toEqual(["Master Rectangle", "Slide 2 Rectangle", "Slide 1 Rectangle"]);
	});

	it("W17 the parts of a row carry their classes, the address its own title, the buttons are plain buttons that name their place", async () => {
		const { root } = await open(spread());
		press(role(root, "link-bar-view"));
		const [kept, gone] = rows(root);
		expect(kept?.className).toBe("dje-link-row");
		expect(kept?.children[0]?.className).toBe("dje-link-page");
		expect(kept?.children[1]?.className).toBe("dje-link-url");
		expect(kept?.children[1]?.getAttribute("title")).toBe(NETWORK);
		const remove = kept?.children[2] as HTMLElement;
		expect(remove.className).toBe("dje-link-remove");
		expect(remove.getAttribute("type")).toBe("button");
		expect(remove.dataset.role).toBe("link-row-remove");
		expect(remove.dataset.i).toBe("0");
		expect(gone?.children[2]?.className).toBe("dje-link-gone");
		expect(gone?.children[2]?.getAttribute("data-role")).toBe("link-row-gone");
		expect(root.querySelectorAll('[data-role="link-row-gone"]').length).toBe(2);
	});

	it("W17 taking links off shows the new count at once, not after the redraw", async () => {
		const { root, ed } = await open(spread());
		press(role(root, "link-bar-view"));
		press(role(root, "link-bar-remove-all"));
		// Nothing awaited since the press: the draw of the page has not finished.
		expect(barText(root)).toBe("⚠ 有連結要留意：打開時已移除（不安全）2 個");
		expect(role(root, "link-bar-remove-all")?.hidden).toBe(true);
		expect(rows(root).length).toBe(2);
		await tick();
		expect(ed.currentDeck().pages[1]?.elements[0]).not.toHaveProperty("link");
	});

	it("W17 a bar with nothing left to say is hidden and hides its list", async () => {
		const deck = spread();
		deck.master = { on: true, elements: [] };
		deck.pages[0] = { id: "p1", elements: [] };
		const { root } = await open(deck);
		press(role(root, "link-bar-view"));
		press(role(root, "link-bar-remove-all"));
		await tick();
		expect(barNode(root).hidden).toBe(true);
		expect(list(root).hidden).toBe(true);
	});
});

describe("W17 the panel's link field", () => {
	const plain = () => ({ format: "deckjson", version: 1, lang: "zh-TW", pages: [{ id: "p1", elements: [shape("a", 0, { url: "https://a.example", tooltip: "tip" }), { id: "t1", type: "text", x: 0, y: 100, w: 200, h: 40, paras: [{ runs: [{ text: "hi" }] }] }, { id: "tb", type: "table", x: 0, y: 200, colW: [60], rowH: [24], cells: [[{ runs: [{ text: "c" }] }]] }] }] });

	it("W17 an address that is refused says so in the person's language and the field goes back to what it was", async () => {
		const { ed, root, notices } = await open(plain());
		await pick(root, "a");
		await tab(root, "effects");
		await enter(root, "object-link", SCRIPT);
		expect(notices).toEqual(["這個連結位址不能用：javascript:、vbscript:、data: 開頭的位址會被拒絕。已維持原樣。"]);
		expect(role<HTMLInputElement>(root, "object-link")?.value).toBe("https://a.example");
		expect((ed.elements()[0] as unknown as { link: unknown }).link).toEqual({ url: "https://a.example", tooltip: "tip" });
	});

	it("W17 a refused address with no notice service is still refused, quietly", async () => {
		const root = document.createElement("div");
		document.body.appendChild(root);
		const ed = await mount(root, { deck: plain(), lang: "zh", idPrefix: "t", zoom: 1 });
		await pick(root, "a");
		await tab(root, "effects");
		await enter(root, "object-link", "vbscript:x");
		expect((ed.elements()[0] as unknown as { link: unknown }).link).toEqual({ url: "https://a.example", tooltip: "tip" });
		ed.destroy();
	});

	it("W17 the mark and the sentence for a link that deserves a look carry their classes", async () => {
		const deck = plain();
		(deck.pages[0]?.elements[0] as { link: unknown }).link = { url: NETWORK };
		const { root } = await open(deck);
		await pick(root, "a");
		await tab(root, "effects");
		expect(role(root, "link-mark")?.className).toBe("dje-link-mark");
		expect(role(root, "link-flag")?.className).toBe("dje-prop-unit dje-link-flag");
	});

	it("W17 the tooltip is kept without the spaces around it", async () => {
		const { ed, root } = await open(plain());
		await pick(root, "a");
		await tab(root, "effects");
		await enter(root, "object-link-tip", "  hello  ");
		expect((ed.elements()[0] as unknown as { link: { tooltip?: string } }).link.tooltip).toBe("hello");
	});

	it("W17 a tooltip typed where there is no link makes no link", async () => {
		const { ed, root } = await open(plain());
		await pick(root, "a");
		await tab(root, "effects");
		await enter(root, "object-link", "");
		expect(ed.elements()[0]).not.toHaveProperty("link");
		const change = EFFECT_CHANGES.get("object-link-tip");
		const node = document.createElement("input");
		node.value = "tip";
		change?.(ed, node);
		expect(ed.elements()[0]).not.toHaveProperty("link");
	});

	it("W17 the effects page of a text box has no link rows, and of a line no shadow rows, and nothing stray", async () => {
		const deck = plain();
		deck.pages[0]?.elements.push({ id: "ln", type: "shape", shape: "line", x: 0, y: 300, w: 100, h: 0, lineColor: "333333", linePt: 2 } as never);
		const { root } = await open(deck);
		await pick(root, "t1");
		await tab(root, "effects");
		expect(role(root, "object-link")).toBeNull();
		expect(role(root, "shadow-toggle")).not.toBeNull();
		expect(root.textContent).not.toContain("Stryker");
		await pick(root, "ln");
		await tab(root, "effects");
		expect(role(root, "object-link")).not.toBeNull();
		expect(role(root, "shadow-toggle")).toBeNull();
		expect(root.textContent).not.toContain("Stryker");
	});
});

describe("W17 the deck while text is being typed", () => {
	async function typeEquation(ed: Awaited<ReturnType<typeof mount>>, root: HTMLElement, id: string): Promise<void> {
		const block = await dbl(root, id);
		caret(block, 0, 0, 0, block.textContent?.length ?? 0);
		typeAtCaret("$$x^2$$");
		input(block);
	}
	const mathOf = (d: { pages: { elements: unknown[] }[]; master?: { elements: unknown[] } }, where: "page" | "master", id: string): unknown => {
		const els = (where === "master" ? d.master?.elements : d.pages[0]?.elements) as { id: string; paras?: { math?: unknown }[] }[];
		return els.find((e) => e.id === id)?.paras?.[0]?.math;
	};

	it("W17 an equation being typed on the page is folded in the copy only, and only in the element being edited", async () => {
		const root = document.createElement("div");
		document.body.appendChild(root);
		const ed = await mount(root, { deck: structuredClone(textDeck), lang: "zh", idPrefix: "t", zoom: 1 });
		await typeEquation(ed, root, "t1");
		expect(mathOf(ed.deck as never, "page", "t1")).toBeUndefined();
		expect(mathOf(ed.currentDeck() as never, "page", "t1")).toBeTruthy();
		expect(mathOf(ed.currentDeck() as never, "page", "t2")).toBeUndefined();
		ed.destroy();
	});

	it("W17 the same on a master element while the master is edited, and a page of the same element id is left alone", async () => {
		const withMaster = structuredClone(textDeck) as unknown as Record<string, unknown>;
		withMaster.master = { on: true, elements: [{ id: "t1", type: "text", x: 100, y: 80, w: 300, h: 60, paras: [{ runs: [{ text: "Master" }] }] }] };
		const root = document.createElement("div");
		document.body.appendChild(root);
		const ed = await mount(root, { deck: withMaster, lang: "zh", idPrefix: "t", zoom: 1 });
		ed.setMasterEdit(true);
		await tick();
		await typeEquation(ed, root, "t1");
		const copy = ed.currentDeck() as never;
		expect(mathOf(copy, "master", "t1")).toBeTruthy();
		expect(mathOf(copy, "page", "t1")).toBeUndefined();
		ed.destroy();
	});

	it("W17 the equation is folded on the page that is open, not on the first page", async () => {
		const two = structuredClone(textDeck) as unknown as { pages: { id: string; elements: unknown[] }[] };
		const second = two.pages[1];
		if (second) second.elements = [{ id: "u1", type: "text", x: 100, y: 80, w: 300, h: 60, paras: [{ runs: [{ text: "Second page" }] }] }];
		const first = two.pages[0];
		first?.elements.push({ id: "u1", type: "text", x: 100, y: 500, w: 300, h: 60, paras: [{ runs: [{ text: "First page" }] }] });
		const root = document.createElement("div");
		document.body.appendChild(root);
		const ed = await mount(root, { deck: two, lang: "zh", idPrefix: "t", zoom: 1 });
		ed.openPage("p2");
		await tick();
		await typeEquation(ed, root, "u1");
		const copy = ed.currentDeck();
		const math = (page: number): unknown => (copy.pages[page]?.elements.find((e) => e.id === "u1") as unknown as { paras: { math?: unknown }[] }).paras[0]?.math;
		expect(math(1)).toBeTruthy();
		expect(math(0)).toBeUndefined();
		ed.destroy();
	});

	it("W17 with no text being edited the copy is the deck as it is", async () => {
		const root = document.createElement("div");
		document.body.appendChild(root);
		const ed = await mount(root, { deck: structuredClone(textDeck), lang: "zh", idPrefix: "t", zoom: 1 });
		expect(ed.currentDeck()).toEqual(ed.deck);
		ed.destroy();
	});
});
