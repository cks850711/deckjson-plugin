// @vitest-environment happy-dom
/* P02: during a slide show the cursor goes away once the mouse has rested for three seconds, and comes back as soon as
 * it moves. happy-dom draws no cursor: what is checked is the mark the style sheet hides it by, and the rule itself. */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mount, present, type EditorInstance } from "../../src/editor/index";
import { installFakeCanvas } from "../core/render-dom";

installFakeCanvas();

const deck = () => ({
	format: "deckjson", version: 1, lang: "zh-TW", stage: { w: 1280, h: 720 },
	pages: [1, 2].map((n) => ({ id: `p${String(n)}`, elements: [{ id: `t${String(n)}`, type: "text", x: 100, y: 80, w: 300, h: 60, paras: [{ runs: [{ text: `Page ${String(n)}`, sizePt: 18, link: { slide: 2 } }] }] }] })),
});

const opened: EditorInstance[] = [];
afterEach(() => {
	for (const ed of opened.splice(0)) ed.destroy();
	document.body.replaceChildren();
	vi.useRealTimers();
});

const show = () => document.querySelector<HTMLElement>('[data-role="present"]') as HTMLElement;
const hidden = (area: HTMLElement = show()) => area.hasAttribute("data-idle");
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const key = (k: string) => (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
const mouse = (type: string, x: number, y: number, on: Element = show()) =>
	on.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, button: 0 }));
const move = (x: number, y: number, on?: Element) => mouse("pointermove", x, y, on);

async function start() {
	const root = document.body.appendChild(document.createElement("div"));
	const ed = await mount(root, { deck: deck(), lang: "zh", zoom: 1 });
	opened.push(ed);
	await ed.drawsDone();
	vi.useFakeTimers();
	present(ed);
	await pass(200);
	return ed;
}

describe("P02 the cursor of the slide show", () => {
	it("P02 it goes away three seconds after the show began, with a mouse nobody touched", async () => {
		await start();
		expect(hidden()).toBe(false);
		await pass(2700);
		expect(hidden()).toBe(false);
		await pass(200);
		expect(hidden()).toBe(true);
	});

	it("P02 a move brings it back, and it goes away again after three more seconds of rest", async () => {
		await start();
		move(10, 10);
		await pass(3100);
		expect(hidden()).toBe(true);
		move(11, 10);
		expect(hidden()).toBe(false);
		await pass(2900);
		expect(hidden()).toBe(false);
		await pass(200);
		expect(hidden()).toBe(true);
	});

	it("P02 every move starts the three seconds again", async () => {
		await start();
		for (let x = 0; x < 5; x++) {
			move(x, 0);
			await pass(2000);
			expect(hidden(), String(x)).toBe(false);
		}
	});

	it("P02 an event at the same place is no move: a page that turns under a resting mouse leaves the cursor hidden", async () => {
		await start();
		move(50, 60);
		await pass(3100);
		key("ArrowRight");
		await pass(100);
		move(50, 60);
		expect(hidden()).toBe(true);
		move(50, 61);
		expect(hidden()).toBe(false);
	});

	it("P02 the very first event of a show only tells where the mouse is", async () => {
		await start();
		await pass(3100);
		move(50, 60);
		expect(hidden()).toBe(true);
		move(52, 60);
		expect(hidden()).toBe(false);
	});

	it("P02 a press of a mouse button starts the three seconds again", async () => {
		await start();
		await pass(2000);
		mouse("pointerdown", 5, 5);
		await pass(2000);
		expect(hidden()).toBe(false);
		await pass(1200);
		expect(hidden()).toBe(true);
	});

	it("P02 a press does not bring a hidden cursor back, and the move of nothing that follows it does not either", async () => {
		await start();
		await pass(3100);
		mouse("pointerdown", 5, 5);
		move(5, 5);
		expect(hidden()).toBe(true);
	});

	it("P02 resting on a link and on the black page at the end it goes away too", async () => {
		await start();
		const link = Array.from(show().querySelectorAll("span")).find((n) => n.textContent === "Page 1") as Element;
		move(100, 100, link);
		await pass(3100);
		expect(hidden()).toBe(true);
		key("End");
		key("ArrowRight");
		move(101, 100);
		expect(hidden()).toBe(false);
		await pass(3100);
		expect(hidden()).toBe(true);
	});

	it.each([
		["Escape leaves the show", () => void key("Escape")],
		["the editor goes away", (ed: EditorInstance) => ed.destroy()],
	])("P02 nothing is left waiting when %s", async (_name, end) => {
		const ed = await start();
		const area = show();
		end(ed);
		await pass(5000);
		expect([area.isConnected, hidden(area)]).toEqual([false, false]);
	});

	it("P02 the style sheet hides the cursor of the marked show, of links too", () => {
		const css = readFileSync(resolve(__dirname, "../../src/editor/editor.css"), "utf8");
		expect(css).toContain(".deckjson-present[data-idle],\n.deckjson-present[data-idle] *,\n.deckjson-present[data-idle] .dje-present-frame .dje-present-page * {\n  cursor: none;\n}");
	});
});
