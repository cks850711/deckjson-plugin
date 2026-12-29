// @vitest-environment happy-dom
/* K89: the bar under the canvas names every note in a few words; the whole of it is in the tooltip and in the
 * panel. The test DOM computes no layout: which notes there is room for is measured in a browser, and here the
 * rules of the style sheet that decide it are read. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { EditorInstance } from "../../src/editor/index";
import { cleanUp, hintDeck, installFonts, open, tick, wait } from "./break-hint-helpers";
import { role } from "./format-helpers";

cleanUp();

const css = readFileSync("src/editor/editor.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const bodyOf = (selector: string): string => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => (m[1] ?? "").split(",").some((s) => s.trim() === selector)).map((m) => m[2] ?? "").join("\n");
const node = (root: Element, r: string) => role<HTMLElement>(root, r) as HTMLElement;
const isOpen = (root: Element) => node(root, "notes").classList.contains("dje-notes-open");
const short = (root: Element, note: string) => node(root, "notes-short").querySelector<HTMLButtonElement>(`[data-note="${note}"]`) as HTMLButtonElement;
const shown = (root: Element) => Array.from(node(root, "notes-short").children).filter((c) => !(c as HTMLElement).hidden).map((c) => c.textContent);

const risky = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `k${i}`, type: "shape", shape: "rect", x: 1, y: 1, w: 9, h: 9, link: { url: `ms-msdt:id=${i}` } }));
const deckWith = (links: number) => {
	const d = hintDeck();
	(d.pages[0]?.elements as unknown[]).push(...risky(links));
	return d;
};
/** Makes the text boxes of these elements higher than their frames, which the test DOM never finds itself. */
async function overflow(ed: EditorInstance, root: Element, ids: string[]): Promise<void> {
	const { markOverflow } = await import("../../src/editor/overflow");
	const { updateOverflowHint } = await import("../../src/editor/overflow-hint");
	for (const id of ids) {
		const txt = root.querySelector(`[data-role="slide"] [data-id="${id}"] .txt`) as HTMLElement;
		Object.defineProperty(txt, "scrollHeight", { configurable: true, get: () => 999 });
	}
	markOverflow(ed);
	updateOverflowHint(ed);
}

describe("K89 every note in a few words", () => {
	it("K89 the bar names all four, in the order of the panel, each with its number", async () => {
		const { ed, root } = await open(deckWith(2));
		await wait(400);
		await overflow(ed, root, ["a"]);
		expect(shown(root)).toEqual(["⚠ 連結 2", "⚠ 缺字型 2", "ℹ 可能拆行 3", "ℹ 文字超框 1"]);
		expect(node(root, "notes-count").textContent).toBe("4");
		const panel = Array.from(node(root, "notes").children).map((c) => (c as HTMLElement).dataset.role).filter((r) => r !== "link-list");
		expect(Array.from(node(root, "notes-short").children).map((c) => (c as HTMLElement).dataset.note)).toEqual(panel);
	});

	it("K89 English minds one and many", async () => {
		const many = await open(deckWith(2), "en");
		await wait(400);
		await overflow(many.ed, many.root, ["a", "b"]);
		expect(shown(many.root)).toEqual(["⚠ 2 links", "⚠ 2 missing fonts", "ℹ 3 possible splits", "ℹ 2 overflows"]);
		const d = deckWith(1);
		d.pages.pop();
		(d.pages[0]?.elements as unknown[]).splice(1, 1, { id: "b", type: "text", x: 50, y: 50, w: 300, h: 60, paras: [{ runs: [{ text: "Set 2 GHz" }] }] });
		installFonts(["Microsoft JhengHei", "PingFang TC"]);
		const one = await open({ ...d, fonts: { ea: "PingFang TC", latin: "Zz Missing", tableLatin: "Zz Missing" } }, "en");
		await wait(400);
		await overflow(one.ed, one.root, ["a"]);
		expect(shown(one.root)).toEqual(["⚠ 1 link", "⚠ 1 missing font", "ℹ 1 possible split", "ℹ 1 overflow"]);
	});

	it("K89 while the master is edited the overflow is the master's", async () => {
		for (const [lang, words] of [["zh", "ℹ 母版超框 1"], ["en", "ℹ 1 master overflow"]] as const) {
			const { ed, root } = await open({ ...hintDeck(), master: { on: true, flatten: false, elements: [{ id: "m", type: "text", x: 1, y: 1, w: 90, h: 20, paras: [{ runs: [{ text: "x" }] }] }] } }, lang);
			ed.setMasterEdit(true);
			await wait(400);
			await overflow(ed, root, ["m"]);
			expect(short(root, "overflow-hint").textContent).toBe(words);
		}
	});

	it("K89 the tooltip is the whole note and the advice that goes with it, and a screen reader is given the note", async () => {
		const { ed, root } = await open(deckWith(1));
		await wait(400);
		await overflow(ed, root, ["a"]);
		for (const [note, text] of [["link-bar", "link-bar-text"], ["font-warn", "font-warn"], ["break-hint", "break-hint"], ["overflow-hint", "overflow-hint"]] as const) {
			const full = node(root, text);
			expect(full.textContent, note).not.toBe("");
			expect(full.title, note).not.toBe("");
			expect(short(root, note).title, note).toBe(`${full.textContent}\n${full.title}`);
			expect(document.getElementById(short(root, note).getAttribute("aria-describedby") ?? ""), note).toBe(full);
		}
	});

	it("K89 the warning colour is on the sign alone", async () => {
		const { root } = await open(deckWith(1));
		await wait(400);
		expect(short(root, "link-bar").querySelector(".dje-warn-icon")?.textContent).toBe("⚠");
		expect(short(root, "font-warn").querySelector(".dje-warn-icon")?.textContent).toBe("⚠");
		expect(short(root, "break-hint").querySelector(".dje-warn-icon")).toBeNull();
	});

	it("K89 a note that is dismissed or fixed leaves the bar", async () => {
		const { root } = await open(deckWith(1));
		await wait(400);
		node(root, "link-bar-skip").click();
		expect(shown(root)).toEqual(["⚠ 缺字型 2", "ℹ 可能拆行 3"]);
	});
});

describe("K89 a press on the few words", () => {
	it("K89 on the splits goes to the next one with the panel closed, and says which one it is", async () => {
		const { ed, root } = await open(deckWith(1));
		await wait(400);
		short(root, "break-hint").click();
		await wait(50);
		expect(ed.selIds).toEqual(["b"]);
		expect(isOpen(root)).toBe(false);
		expect(short(root, "break-hint").textContent).toBe("ℹ 可能拆行 1／2");
		expect(short(root, "break-hint").title).toContain("第 1 頁");
		short(root, "break-hint").click();
		await wait(50);
		expect(ed.selIds).toEqual(["c"]);
		expect(short(root, "break-hint").textContent).toBe("ℹ 可能拆行 2／2");
	});

	it("K89 on the overflows selects the box, with the panel closed", async () => {
		const { ed, root } = await open(deckWith(1));
		await wait(400);
		await overflow(ed, root, ["a"]);
		short(root, "overflow-hint").click();
		await tick();
		expect(ed.selIds).toEqual(["a"]);
		expect(isOpen(root)).toBe(false);
	});

	it("K89 on the links opens the panel with the list; on the fonts opens the panel", async () => {
		const a = await open(deckWith(1));
		await wait(400);
		short(a.root, "link-bar").click();
		expect(isOpen(a.root)).toBe(true);
		expect(node(a.root, "link-list").hidden).toBe(false);
		expect(a.root.querySelectorAll('[data-role="link-row"]').length).toBe(1);
		const b = await open(deckWith(1));
		await wait(400);
		short(b.root, "font-warn").click();
		expect(isOpen(b.root)).toBe(true);
		expect(node(b.root, "link-list").hidden).toBe(true);
	});

	it("K89 from the keyboard, the focus goes on to the button when the panel takes the words away", async () => {
		const { root } = await open(deckWith(1));
		await wait(400);
		short(root, "font-warn").focus();
		short(root, "font-warn").click();
		expect(document.activeElement).toBe(node(root, "notes-toggle"));
	});
});

describe("K89 the room there is", () => {
	it("K89 one row high, with what does not fit on rows below it that are not seen; one alone is cut", () => {
		const row = bodyOf(".deckjson-editor .dje-notes-short");
		expect(row).toMatch(/flex-wrap: wrap;/);
		expect(row).toMatch(/[^-]height: 22px;/);
		expect(row).toMatch(/overflow: hidden;/);
		const one = bodyOf(".deckjson-editor .dje-note-short");
		expect(one).toMatch(/[^-]height: 22px;/);
		expect(one).toMatch(/max-width: 100%;/);
		expect(one).toMatch(/text-overflow: ellipsis;/);
	});

	it("K89 closed, the notes in full and their buttons are not in the bar; open, the few words are not", () => {
		expect(bodyOf(".deckjson-editor .dje-notes:not(.dje-notes-open)")).toMatch(/display: none;/);
		expect(bodyOf(".deckjson-editor .dje-notes.dje-notes-open + .dje-notes-short")).toMatch(/display: none;/);
	});

	it("K89 the row that the keyboard scrolled to is put back when the focus leaves", async () => {
		const { root } = await open(deckWith(1));
		await wait(400);
		const row = node(root, "notes-short");
		short(root, "break-hint").focus();
		row.scrollTop = 26;
		short(root, "break-hint").blur();
		expect(row.scrollTop).toBe(0);
	});
});
