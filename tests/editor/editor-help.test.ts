// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { HELP_LANGS, helpContent, splitTabs } from "../../src/editor/help/content";
import { browserParser } from "./help-helpers";
import { cleanUp, click, esc, open, role, wait, type Harness } from "./snapshot-helpers";

/* K41 in the editor: the toolbar's help button opens the panel, which shows the manual of the
 * editor's own language as tabs, each tab with its pictures drawn by the slide renderer. */
cleanUp();
browserParser();

const CHINESE = /[㐀-鿿]/;
const panel = (h: Harness) => role(h.root, "help-modal");
const isOpen = (h: Harness) => !!panel(h) && !panel(h)?.hidden;
const tabButtons = (h: Harness) => Array.from(h.root.querySelectorAll<HTMLElement>('[data-role="help-tab"]'));
const panes = (h: Harness) => Array.from(h.root.querySelectorAll<HTMLElement>('[data-role="help-pane"]'));
const visible = (h: Harness) => panes(h).map((p, i) => (p.hidden ? -1 : i)).filter((i) => i >= 0);
const figsIn = (p: Element) => Array.from(p.querySelectorAll<HTMLElement>('[data-role="help-fig"]'));
async function openHelp(lang: string): Promise<Harness> {
	const h = await open({ lang });
	click(role(h.root, "help-open"));
	await wait();
	return h;
}

describe("K41 help panel: opening and closing", () => {
	it("K41 the toolbar has a help button; the panel is closed until it is pressed", async () => {
		const h = await open();
		expect(role(h.root, "help-open")).not.toBeNull();
		expect(isOpen(h)).toBe(false);
		click(role(h.root, "help-open"));
		await wait();
		expect(isOpen(h)).toBe(true);
	});

	it("K41 the close button, the cancel button, a press on the dark area and Escape close it", async () => {
		for (const how of ["help-close", "help-ok", "backdrop", "esc"]) {
			const h = await openHelp("zh");
			if (how === "esc") expect(esc(h)).toBe(true);
			else if (how === "backdrop") click(panel(h));
			else click(role(h.root, how));
			expect(isOpen(h), how).toBe(false);
		}
	});

	it("K41 opening it again keeps one set of tabs and the tab the reader was on", async () => {
		const h = await openHelp("zh");
		click(tabButtons(h)[3] ?? null);
		click(role(h.root, "help-close"));
		click(role(h.root, "help-open"));
		await wait();
		expect(tabButtons(h)).toHaveLength(17);
		expect(visible(h)).toEqual([3]);
	});

	it("K41 while the panel is open the slide's keys are not the slide's", async () => {
		const h = await openHelp("zh");
		h.ed.setSelection(["t1"]);
		const e = new KeyboardEvent("keydown", { key: "Delete", cancelable: true });
		expect(h.ed.handleKey(e)).toBe(false);
		expect(h.ed.elements().some((x) => x.id === "t1")).toBe(true);
	});
});

describe.each(HELP_LANGS)("K41 help panel in %s", (lang) => {
	it("K41 the tab buttons are the manual's tab names, in order", async () => {
		const h = await openHelp(lang);
		const want = splitTabs(document, helpContent(lang).html).map((t) => t.name);
		expect(tabButtons(h).map((b) => b.textContent)).toEqual(want);
		expect(want.some((n) => CHINESE.test(n))).toBe(lang === "zh");
	});

	it("K41 one pane shows at a time, the one of the tab pressed", async () => {
		const h = await openHelp(lang);
		expect(visible(h)).toEqual([0]);
		expect(tabButtons(h)[0]?.classList.contains("on")).toBe(true);
		for (const i of [5, 16, 0, 9]) {
			click(tabButtons(h)[i] ?? null);
			expect(visible(h)).toEqual([i]);
			expect(tabButtons(h).map((b) => b.classList.contains("on"))).toEqual(tabButtons(h).map((_, j) => j === i));
		}
	});

	it("K41 each pane holds the pictures its tab is meant to have, drawn with their elements", async () => {
		const h = await openHelp(lang);
		const want = splitTabs(document, helpContent(lang).html).map((t) => t.figs);
		expect(panes(h)).toHaveLength(17);
		panes(h).forEach((p, i) => expect(figsIn(p).map((f) => f.dataset.fig), `tab ${String(i)}`).toEqual(want[i]));
		for (const f of figsIn(h.root)) {
			const spec = helpContent(lang).figs[f.dataset.fig ?? ""];
			expect(f.querySelectorAll(".el").length, f.dataset.fig).toBe(spec?.els.length);
			expect(f.textContent?.length, f.dataset.fig).toBeGreaterThan(0);
		}
	});

	it("K41 a picture's caption is in the panel's language and its elements carry no editor ids", async () => {
		const h = await openHelp(lang);
		const caps = Array.from(h.root.querySelectorAll<HTMLElement>('[data-role="help-cap"]'));
		expect(caps).toHaveLength(21);
		for (const c of caps) expect(CHINESE.test(c.textContent ?? "")).toBe(lang === "zh");
		expect(role(h.root, "help-modal")?.querySelectorAll("[data-id]").length).toBe(0);
	});

	it("K41 the text of a pane is the text of its tab, and no markup that runs is left in it", async () => {
		const h = await openHelp(lang);
		const tabs = splitTabs(document, helpContent(lang).html);
		const items = (nodes: readonly Node[]) => nodes.reduce((n, x) => n + ((x as Element).querySelectorAll?.("li").length ?? 0), 0);
		panes(h).forEach((p, i) => {
			const tab = tabs[i];
			expect(p.querySelector("h4")?.textContent, `tab ${String(i)}`).toBe(tab?.nodes.map((n) => (n as Element).tagName === "H4" ? n.textContent : "").find(Boolean));
			expect(p.querySelectorAll("li").length, `tab ${String(i)}`).toBe(items(tab?.nodes ?? []));
			expect((p.textContent ?? "").includes((tab?.text ?? "?").trim().slice(-25)), `tab ${String(i)}`).toBe(true);
		});
		expect(panel(h)?.querySelectorAll("script, iframe, [onclick]").length).toBe(0);
	});
});

describe("K41 help panel: two editors", () => {
	it("K41 a Chinese editor and an English editor each show their own manual, and tabs do not affect each other", async () => {
		const zh = await openHelp("zh");
		const en = await openHelp("en");
		click(tabButtons(zh)[7] ?? null);
		expect(visible(zh)).toEqual([7]);
		expect(visible(en)).toEqual([0]);
		expect(tabButtons(zh)[0]?.textContent).toBe(splitTabs(document, helpContent("zh").html)[0]?.name);
		expect(tabButtons(en)[0]?.textContent).toBe(splitTabs(document, helpContent("en").html)[0]?.name);
		click(role(zh.root, "help-close"));
		expect(isOpen(zh)).toBe(false);
		expect(isOpen(en)).toBe(true);
	});

	it("K41 the toolbar button and its title read in the editor's language", async () => {
		const zh = await open({ lang: "zh" });
		const en = await open({ lang: "en" });
		expect(role(zh.root, "help-open")?.textContent).toBe("說明");
		expect(role(en.root, "help-open")?.textContent).toBe("Help");
	});
});
