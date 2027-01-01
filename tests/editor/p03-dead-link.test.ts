// @vitest-environment happy-dom
/* P03: a press on a link the slide show cannot open says why in a line over the bottom of the screen, which goes away by
 * itself. No page turns and the show goes on. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { mount, present, type EditorInstance, type MountOptions } from "../../src/editor/index";
import { installFakeCanvas } from "../core/render-dom";

installFakeCanvas();

type Json = Record<string, unknown>;
/** Page 1 has one word for each link, w0, w1 and so on; there are two pages. */
const deck = (links: Json[]): Json => ({
	format: "deckjson", version: 1, lang: "zh-TW", stage: { w: 1280, h: 720 },
	pages: [
		{ id: "p1", elements: links.map((link, i) => ({ id: `t${String(i)}`, type: "text", x: 100, y: 80 * i, w: 300, h: 60, paras: [{ runs: [{ text: `w${String(i)}`, sizePt: 18, link }] }] })) },
		{ id: "p2", elements: [] },
	],
});

const opened: EditorInstance[] = [];
afterEach(() => {
	for (const ed of opened.splice(0)) ed.destroy();
	document.body.replaceChildren();
	vi.useRealTimers();
});

const show = () => document.querySelector<HTMLElement>('[data-role="present"]');
const notes = () => Array.from(document.querySelectorAll<HTMLElement>('[data-role="present-note"]'));
const said = () => notes().map((n) => n.textContent).join("|");
const pages = () => Array.from(show()?.querySelectorAll<HTMLElement>('[data-role="present-page"]') ?? []);
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const key = (k: string) => (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
const click = (n: Element) => n.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }));
const word = (i = 0) => Array.from(show()?.querySelectorAll("span") ?? []).find((n) => n.textContent === `w${String(i)}`) as HTMLElement;

async function start(links: Json[], options: Partial<MountOptions> = {}) {
	const root = document.body.appendChild(document.createElement("div"));
	const openLink = vi.fn<(url: string) => void>();
	const ed = await mount(root, { deck: deck(links), lang: "zh", zoom: 1, services: { openLink }, ...options });
	opened.push(ed);
	await ed.drawsDone();
	vi.useFakeTimers();
	present(ed);
	await pass(200);
	return { ed, openLink };
}

const FILE = "放映時不會打開電腦上的檔案或資料夾：";
const PROGRAM = "放映時不會開啟其他程式：";

describe("P03 why a link does not open", () => {
	it.each([
		[{ url: "file:///etc/hosts" }, `${FILE}file:///etc/hosts`],
		[{ url: "C:\\Users\\a.pdf" }, `${FILE}C:\\Users\\a.pdf`],
		[{ url: "\\\\server\\share" }, `${FILE}\\\\server\\share`],
		[{ url: "../docs/a.pdf" }, `${FILE}../docs/a.pdf`],
		[{ url: "obsidian://open?vault=x" }, `${PROGRAM}obsidian://open?vault=x`],
		[{ url: "zoommtg://zoom.us/join" }, `${PROGRAM}zoommtg://zoom.us/join`],
		[{ url: "www.example.com" }, "網址開頭少了 https://，打不開：www.example.com"],
		[{ slide: 9 }, "簡報裡沒有第 9 頁，這個連結打不開"],
	])("P03 %o", async (link, line) => {
		const { openLink } = await start([link]);
		click(word());
		await pass(100);
		expect(said()).toBe(line);
		expect([openLink.mock.calls.length, pages().length, word() !== undefined]).toEqual([0, 1, true]);
	});

	it("P03 the line is English in an English editor", async () => {
		await start([{ url: "file:///a" }, { url: "obsidian://open" }, { slide: 7 }, { url: "www.example.com" }], { lang: "en" });
		const lines = ["The slide show doesn't open files or folders on this computer: file:///a", "The slide show doesn't open other programs: obsidian://open",
			"This link can't be opened: the deck has no slide 7", "This address can't be opened without https:// at the start: www.example.com"];
		for (const [i, line] of lines.entries()) {
			click(word(i));
			expect(said()).toBe(line);
		}
	});

	it("P03 it is a status line of the show, under no other layer, and goes away after four seconds", async () => {
		await start([{ url: "file:///a" }]);
		click(word());
		const note = notes()[0] as HTMLElement;
		expect([note.getAttribute("role"), note.parentElement]).toEqual(["status", show()]);
		await pass(3900);
		expect(said()).toBe(`${FILE}file:///a`);
		await pass(200);
		expect(said()).toBe("");
		expect(show()).not.toBeNull();
	});

	it("P03 pressed again and again there is one line, and it stays four seconds from the last press", async () => {
		await start([{ url: "file:///a" }, { slide: 5 }]);
		click(word());
		await pass(3000);
		click(word());
		click(word(1));
		expect([notes().length, said()]).toEqual([1, "簡報裡沒有第 5 頁，這個連結打不開"]);
		await pass(3900);
		expect(said()).toBe("簡報裡沒有第 5 頁，這個連結打不開");
		await pass(200);
		expect(said()).toBe("");
	});

	it.each([["ArrowRight"], ["End"]])("P03 it is gone at once when %s turns the page", async (k) => {
		await start([{ url: "file:///a" }]);
		click(word());
		key(k);
		expect(said()).toBe("");
	});

	it("P03 it is gone on the black page, and does not come back with the last page", async () => {
		await start([{ url: "file:///a" }]);
		key("End");
		key("ArrowLeft");
		await pass(100);
		click(word());
		expect(said()).not.toBe("");
		key("End");
		key("ArrowRight");
		expect(said()).toBe("");
	});

	it("P03 leaving the show takes it along, with nothing left waiting", async () => {
		await start([{ url: "file:///a" }]);
		const set = vi.spyOn(window, "setTimeout");
		const clear = vi.spyOn(window, "clearTimeout");
		click(word());
		const note = notes()[0] as HTMLElement;
		const waiting = set.mock.results[set.mock.calls.findIndex((c) => c[1] === 4000)]?.value as unknown;
		expect(waiting).toBeDefined();
		key("Escape");
		expect([notes(), note.isConnected, note.textContent]).toEqual([[], false, ""]);
		expect(clear.mock.calls.map((c) => c[0] as unknown)).toContain(waiting);
	});

	it("P03 a long address is cut in the middle, and markup in it stays text", async () => {
		const url = `file:///<img src=x onerror=alert(1)>/${"a".repeat(300)}/end.pdf`;
		await start([{ url }]);
		click(word());
		const line = said();
		expect(line.startsWith(`${FILE}file:///<img src=x`)).toBe(true);
		expect(line.endsWith("/end.pdf")).toBe(true);
		expect(line).toContain("…");
		expect(line.length).toBeLessThanOrEqual(FILE.length + 60);
		expect(notes()[0]?.children.length).toBe(0);
	});

	it("P03 a link on an object says it too", async () => {
		const root = document.body.appendChild(document.createElement("div"));
		const shape = { id: "s", type: "shape", shape: "rect", x: 0, y: 0, w: 50, h: 50, link: { url: "file:///a" } };
		const ed = await mount(root, { deck: { ...deck([]), pages: [{ id: "p1", elements: [shape] }] }, lang: "zh", zoom: 1 });
		opened.push(ed);
		await ed.drawsDone();
		vi.useFakeTimers();
		present(ed);
		await pass(200);
		click(show()?.querySelector('[data-id="s"]') as Element);
		expect(said()).toBe(`${FILE}file:///a`);
	});

	it.each([
		["the program around the editor opens none", {}],
		["opening it fails", { openLink: () => { throw new SyntaxError("invalid URL"); } }],
	])("P03 a web address says so when %s", async (_name, services) => {
		await start([{ url: "https://example.com/" }], { services });
		click(word());
		expect(said()).toBe("打不開這個網址：https://example.com/");
		expect(show()).not.toBeNull();
	});

	it("P03 a web address that is opened says nothing, and takes away what was said before", async () => {
		const { openLink } = await start([{ url: "https://example.com/" }, { url: "file:///a" }]);
		click(word());
		expect([openLink.mock.calls, said()]).toEqual([[["https://example.com/"]], ""]);
		click(word(1));
		click(word());
		expect([openLink.mock.calls.length, said()]).toEqual([2, ""]);
	});
});
