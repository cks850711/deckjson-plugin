// @vitest-environment happy-dom
import JSZip from "jszip";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { exportPptx } from "../../src/core/export/pptx";
import { mount, type EditorInstance } from "../../src/editor/index";
import { installFakeCanvas } from "../core/render-dom";
import { all, chinese, seen } from "./i18n-helpers";
import { click, role, tick } from "./format-helpers";

installFakeCanvas();

/* K44: the page panel sets this page's transition (none, fade, push, wipe, Morph) and the Morph duration, with a
 * note on Morph. What it writes goes out in the pptx. The names are the reference implementation's, in both languages. */

const box = (id: string): Record<string, unknown> => ({ id, type: "shape", shape: "rect", x: 100, y: 100, w: 200, h: 100 });
const deck = (): Record<string, unknown> => ({
	format: "deckjson",
	version: 1,
	lang: "zh-TW",
	pages: [
		{ id: "t1", elements: [box("box")] },
		{ id: "t2", elements: [box("box")] },
		{ id: "t3", transition: { type: "morph", dur: 900 }, elements: [box("box")] },
		{ id: "t4", transition: { type: "push" }, elements: [box("box")] },
	],
});

const opened: EditorInstance[] = [];
afterEach(() => {
	for (const ed of opened.splice(0)) ed.destroy();
	document.body.replaceChildren();
});
beforeEach(() => document.body.replaceChildren());

interface H {
	ed: EditorInstance;
	root: HTMLDivElement;
}
async function open(lang = "zh"): Promise<H> {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const ed = await mount(root, { deck: deck(), lang, idPrefix: "t", zoom: 1 });
	opened.push(ed);
	return { ed, root };
}
const pageAt = (h: H, i: number): { transition: unknown } => h.ed.deck.pages[i] as unknown as { transition: unknown };
async function openPage(h: H, i: number): Promise<void> {
	click(h.root.querySelectorAll<HTMLElement>('[data-role="page-item"]')[i] ?? null);
	await tick();
}
async function choose(h: H, value: string): Promise<void> {
	const s = role<HTMLSelectElement>(h.root, "page-transition");
	if (!s) throw new Error("the page panel has no transition list");
	s.value = value;
	s.dispatchEvent(new Event("change", { bubbles: true }));
	await tick();
}
async function enterDur(h: H, text: string): Promise<void> {
	const f = role<HTMLInputElement>(h.root, "page-transition-dur");
	if (!f) throw new Error("the page panel has no duration box");
	f.value = text;
	f.dispatchEvent(new Event("change", { bubbles: true }));
	await tick();
}
const list = (h: H): string[] => Array.from(role<HTMLSelectElement>(h.root, "page-transition")?.options ?? []).map((o) => `${o.value}=${o.textContent ?? ""}`);
const shown = (h: H): string => role<HTMLSelectElement>(h.root, "page-transition")?.value ?? "(none)";
const durBox = (h: H): string | null => role<HTMLInputElement>(h.root, "page-transition-dur")?.value ?? null;
const note = (h: H): string | null => role(h.root, "page-transition-note")?.textContent ?? null;
const undo = async (h: H): Promise<void> => {
	h.ed.undo();
	await tick();
};
async function slideXml(ed: EditorInstance, n: number): Promise<string> {
	const r = await exportPptx(ed.deck, { doc: document, lang: "en" });
	const zip = await JSZip.loadAsync(r.bytes);
	return (await zip.file(`ppt/slides/slide${n}.xml`)?.async("string")) ?? "";
}
const transitionOf = (xml: string): string => (xml.split("</p:clrMapOvr>")[1] ?? "").split("</p:sld>")[0] ?? "";

describe("K44 the transition list and its box", () => {
	it("K44 with nothing selected the page panel has the transition list, with none, Morph, fade, push and wipe in that order", async () => {
		const h = await open();
		expect(list(h)).toEqual(["=無", "morph=平滑（Morph）", "fade=淡出", "push=推入", "wipe=擦去"]);
		expect(shown(h)).toBe("");
		expect(durBox(h)).toBeNull();
		expect(note(h)).toBeNull();
	});

	it("K44 choosing a transition writes it on this page alone: Morph with 600 ms, the others with their type only", async () => {
		const h = await open();
		await choose(h, "fade");
		expect(pageAt(h, 0).transition).toEqual({ type: "fade" });
		await choose(h, "morph");
		expect(pageAt(h, 0).transition).toEqual({ type: "morph", dur: 600 });
		await choose(h, "push");
		expect(pageAt(h, 0).transition).toEqual({ type: "push" });
		await choose(h, "wipe");
		expect(pageAt(h, 0).transition).toEqual({ type: "wipe" });
		expect(pageAt(h, 1).transition).toBeNull();
		expect(pageAt(h, 2).transition).toEqual({ type: "morph", dur: 900 });
	});

	it("K44 none clears the transition of a page that had one", async () => {
		const h = await open();
		await openPage(h, 3);
		expect(shown(h)).toBe("push");
		await choose(h, "");
		expect(pageAt(h, 3).transition).toBeNull();
		expect(shown(h)).toBe("");
	});

	it("K44 each page shows its own transition, and the list follows the page that is open", async () => {
		const h = await open();
		await choose(h, "fade");
		await openPage(h, 1);
		expect(shown(h)).toBe("");
		await choose(h, "wipe");
		await openPage(h, 0);
		expect(shown(h)).toBe("fade");
		await openPage(h, 2);
		expect(shown(h)).toBe("morph");
		expect(durBox(h)).toBe("900");
		await openPage(h, 3);
		expect(shown(h)).toBe("push");
	});

	it("K44 the list has no effect on the selected element: selecting one swaps the page panel for its own and back", async () => {
		const h = await open();
		h.ed.setSelection(["box"]);
		expect(role(h.root, "page-transition")).toBeNull();
		h.ed.setSelection([]);
		expect(role(h.root, "page-transition")).not.toBeNull();
	});

	it("K44 one choice is one undo step, and undo brings the earlier transition back", async () => {
		const h = await open();
		await choose(h, "fade");
		await choose(h, "push");
		await undo(h);
		expect(pageAt(h, 0).transition).toEqual({ type: "fade" });
		expect(shown(h)).toBe("fade");
		await undo(h);
		expect(pageAt(h, 0).transition).toBeNull();
		expect(shown(h)).toBe("");
		await openPage(h, 3);
		await choose(h, "");
		await undo(h);
		expect(pageAt(h, 3).transition).toEqual({ type: "push" });
		expect(shown(h)).toBe("push");
	});
});

describe("K44 the Morph duration and note", () => {
	it("K44 the duration box and the note are there only while the page is Morph", async () => {
		const h = await open();
		await choose(h, "fade");
		expect(durBox(h)).toBeNull();
		expect(note(h)).toBeNull();
		await choose(h, "morph");
		expect(durBox(h)).toBe("600");
		expect(note(h)).toContain("Morph");
		expect(note(h)).toContain("id");
		await choose(h, "wipe");
		expect(durBox(h)).toBeNull();
		expect(note(h)).toBeNull();
		await openPage(h, 2);
		expect(durBox(h)).toBe("900");
		expect(note(h)).not.toBeNull();
		await choose(h, "");
		expect(durBox(h)).toBeNull();
		expect(note(h)).toBeNull();
	});

	it("K44 the duration box takes a new duration as one undo step, and undo brings the old one back", async () => {
		const h = await open();
		await openPage(h, 2);
		await enterDur(h, "1200");
		expect(pageAt(h, 2).transition).toEqual({ type: "morph", dur: 1200 });
		expect(durBox(h)).toBe("1200");
		await undo(h);
		expect(pageAt(h, 2).transition).toEqual({ type: "morph", dur: 900 });
		expect(durBox(h)).toBe("900");
	});

	it("K44 the duration box lets go of the focus once it is entered, so Ctrl+Z reaches the deck", async () => {
		const h = await open();
		await openPage(h, 2);
		const f = role<HTMLInputElement>(h.root, "page-transition-dur") as HTMLInputElement;
		f.focus();
		expect(document.activeElement).toBe(f);
		await enterDur(h, "1200");
		expect(document.activeElement).not.toBe(f);
	});

	it("K44 a duration is rounded and kept between 100 and 10000, and a box that is not a number goes back to 600", async () => {
		const h = await open();
		await choose(h, "morph");
		for (const [typed, stored] of [["20", 100], ["50000", 10000], ["750.6", 751], ["0", 600], ["", 600], ["-40", 100]] as const) {
			await enterDur(h, typed);
			expect(pageAt(h, 0).transition, typed).toEqual({ type: "morph", dur: stored });
			expect(durBox(h), typed).toBe(String(stored));
		}
	});

	it("K44 the duration does not follow into another transition, and Morph chosen again starts at 600", async () => {
		const h = await open();
		await choose(h, "morph");
		await enterDur(h, "1500");
		await choose(h, "fade");
		expect(pageAt(h, 0).transition).toEqual({ type: "fade" });
		await choose(h, "morph");
		expect(pageAt(h, 0).transition).toEqual({ type: "morph", dur: 600 });
		expect(durBox(h)).toBe("600");
	});

	it("K44 a Morph option written in the JSON (by word, by character) stays when the duration changes", async () => {
		const h = await open();
		(h.ed.deck.pages[0] as unknown as { transition: unknown }).transition = { type: "morph", dur: 600, option: "byWord" };
		await h.ed.render();
		await enterDur(h, "800");
		expect(pageAt(h, 0).transition).toEqual({ type: "morph", dur: 800, option: "byWord" });
	});
});

describe("K44 the English interface", () => {
	it("K44 the English list is None, Morph, Fade, Push and Wipe, and the label is Transition", async () => {
		const h = await open("en");
		expect(list(h)).toEqual(["=None", "morph=Morph", "fade=Fade", "push=Push", "wipe=Wipe"]);
		expect(seen(h.root)).toContain("Transition");
		expect(chinese(role(h.root, "page-transition")?.parentElement as Element)).toEqual([]);
	});

	it("K44 the English Morph box has the Duration label, ms and the English note, and no Chinese", async () => {
		const h = await open("en");
		await choose(h, "morph");
		const row = role(h.root, "page-transition-dur")?.parentElement as HTMLElement;
		expect(row.textContent).toBe("Durationms");
		expect(note(h)).toBe("Morph matches elements with the same id on the previous slide, which is why “Duplicate this slide” keeps ids. PowerPoint versions too old for Morph fall back to a fade.");
		expect(chinese(h.root.querySelector(".dje-props") ?? h.root).filter((s) => /Morph|Duration|Transition|時長|轉場/.test(s))).toEqual([]);
	});

	it("K44 the Chinese list, label, duration label and note are Chinese", async () => {
		const h = await open("zh");
		await choose(h, "morph");
		expect(seen(h.root)).toContain("轉場");
		const row = role(h.root, "page-transition-dur")?.parentElement as HTMLElement;
		expect(row.textContent).toBe("時長ms");
		expect(note(h)).toBe("Morph 是看元素 id 去配對前一頁的同名元素，所以「複製此頁」會保留 id，就是為了讓它配得到。太舊的 PowerPoint 不支援 Morph，會自動退成淡出。");
	});

	it("K44 the language of the list does not change with the language of another editor on the page", async () => {
		const en = await open("en");
		const zh = await open("zh");
		expect(list(en)[1]).toBe("morph=Morph");
		expect(list(zh)[1]).toBe("morph=平滑（Morph）");
		expect(all(en.root, "page-transition")).toHaveLength(1);
	});
});

describe("K44 what the page panel writes goes out in the pptx", () => {
	it("K44 a page without a transition has no transition node; fade, push and wipe have theirs", async () => {
		const h = await open();
		expect(transitionOf(await slideXml(h.ed, 1))).toBe("");
		await choose(h, "fade");
		expect(transitionOf(await slideXml(h.ed, 1))).toBe('<p:transition spd="med"><p:fade/></p:transition>');
		await choose(h, "push");
		expect(transitionOf(await slideXml(h.ed, 1))).toBe('<p:transition spd="med"><p:push dir="u"/></p:transition>');
		await choose(h, "wipe");
		expect(transitionOf(await slideXml(h.ed, 1))).toBe('<p:transition spd="med"><p:wipe dir="l"/></p:transition>');
	});

	it("K44 Morph goes out with the duration of the box and a fade for a PowerPoint too old for it", async () => {
		const h = await open();
		await choose(h, "morph");
		await enterDur(h, "2500");
		const xml = transitionOf(await slideXml(h.ed, 1));
		expect(xml).toContain('p14:dur="2500"');
		expect(xml).toContain('<p159:morph option="byObject"/>');
		expect(xml).toContain("<p:fade/>");
	});

	it("K44 clearing the transition takes the node away, and the other pages keep theirs", async () => {
		const h = await open();
		await openPage(h, 3);
		expect(transitionOf(await slideXml(h.ed, 4))).toContain("<p:push");
		await choose(h, "");
		expect(transitionOf(await slideXml(h.ed, 4))).toBe("");
		expect(transitionOf(await slideXml(h.ed, 3))).toContain("<p159:morph");
	});
});
