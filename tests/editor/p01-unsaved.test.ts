// @vitest-environment happy-dom
/* P01: what is typed and not in the deck yet when a show is asked for. What can be written is written; where the deck
 * cannot take it (half an option, a word where a number goes) no show starts, the reason is told, and the text stays. */
import { afterEach, describe, expect, it } from "vitest";
import { endPresent, mount, present, type EditorInstance } from "../../src/editor/index";
import { openChart } from "../../src/editor/chart-modal";
import { installFakeCanvas } from "../core/render-dom";

installFakeCanvas();

const chart = { id: "c1", type: "chart", x: 100, y: 100, w: 300, h: 200, option: { animation: false, xAxis: { type: "category", data: ["a", "b"] }, yAxis: {}, series: [{ type: "bar", name: "S", data: [1, 2] }] } };
const shape = { id: "s1", type: "shape", shape: "rect", x: 500, y: 100, w: 100, h: 50 };
const deck = () => ({ format: "deckjson", version: 1, lang: "zh-TW", pages: [{ id: "p1", elements: [structuredClone(chart), structuredClone(shape)] }, { id: "p2", elements: [] }] });

const opened: EditorInstance[] = [];
afterEach(() => {
	for (const ed of opened.splice(0)) ed.destroy();
	document.body.replaceChildren();
});

async function open(lang = "zh") {
	const root = document.body.appendChild(document.createElement("div"));
	const said: string[] = [];
	const ed = await mount(root, { deck: deck(), lang, zoom: 1, services: { notify: (m) => void said.push(m) } });
	opened.push(ed);
	await ed.drawsDone();
	return { ed, root, said };
}
type Opened = Awaited<ReturnType<typeof open>>;

const show = () => document.querySelector<HTMLElement>('[data-role="present"]');
const one = <T extends HTMLElement = HTMLElement>(o: Opened, sel: string): T => o.root.querySelector<T>(sel) as T;
const press = (key: string) => show()?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
/** A press as a browser does it: what had the focus loses it, with a `change`, unless the press was kept from that. */
function pressButton(o: Opened): void {
	const button = one(o, '[data-role="present-open"]');
	const box = document.activeElement as HTMLInputElement | null;
	const was = box?.dataset.was;
	const moves = button.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0 }));
	if (moves && box && was !== undefined && box.isConnected) {
		if (box.value !== was) box.dispatchEvent(new Event("change", { bubbles: true }));
		box.blur();
	}
	button.click();
}
function type(box: HTMLInputElement | HTMLTextAreaElement, value: string): void {
	box.dataset.was = box.value;
	box.focus();
	box.value = value;
	box.dispatchEvent(new Event("input", { bubbles: true }));
}
/** The page of the chart window, by its tab. */
function chartPage(o: Opened, tab: "vis" | "data" | "json"): void {
	openChart(o.ed, { id: "c1" });
	one(o, `[data-role="chart-tab"][data-tab="${tab}"]`).click();
}
const option = (o: Opened): { title?: { text: string }; series: { data: number[] }[] } => (o.ed.deck.pages[0]?.elements[0] as unknown as { option: never }).option;
const windowOpen = (o: Opened): boolean => !one(o, '[data-role="chart-modal"]').hidden;

describe("P01 an option typed in the chart window and not applied", () => {
	const area = (o: Opened) => one<HTMLTextAreaElement>(o, '[data-role="chart-area"]');

	it("P01 is applied first, as one undo step, and is there after the show was left on another page", async () => {
		const o = await open();
		chartPage(o, "json");
		type(area(o), JSON.stringify({ ...chart.option, title: { text: "TYPED" } }));
		pressButton(o);
		expect(show()).not.toBeNull();
		press("ArrowRight");
		press("Escape");
		expect(o.ed.pageId).toBe("p2");
		expect(option(o).title?.text).toBe("TYPED");
		o.ed.undo();
		expect(option(o).title).toBeUndefined();
		expect(o.ed.history.canUndo()).toBe(false);
	});

	it.each([
		["zh", "沒有開始放映：圖表的 option JSON 還不能套用（"],
		["en", "The slide show did not start: the option JSON of the chart cannot be applied yet ("],
	])("P01 half typed it stays where it is, no show starts, and the reason is told (%s)", async (lang, start) => {
		const o = await open(lang);
		chartPage(o, "json");
		const half = `${area(o).value}HALF`;
		type(area(o), half);
		const was = JSON.stringify(o.ed.deck);
		pressButton(o);
		expect(show()).toBeNull();
		expect(o.said.length).toBe(1);
		expect(o.said[0]?.startsWith(start)).toBe(true);
		expect([windowOpen(o), area(o).value, JSON.stringify(o.ed.deck), o.ed.history.canUndo()]).toEqual([true, half, was, false]);
		/* Put right, the show starts. */
		type(area(o), half.replace("HALF", ""));
		expect(present(o.ed)).toBe(true);
	});

	it("P01 the same from the slide sorter, where the window is out of sight", async () => {
		const o = await open();
		chartPage(o, "json");
		const half = `${area(o).value}HALF`;
		type(area(o), half);
		one(o, '[data-role="sorter-toggle"]').click();
		expect(present(o.ed)).toBe(false);
		expect(o.said.length).toBe(1);
		one(o, '[data-role="sorter-toggle"]').click();
		expect([windowOpen(o), area(o).value]).toEqual([true, half]);
	});

	it("P01 a text nobody typed in is not written: an undo made while it was open stays", async () => {
		const o = await open();
		chartPage(o, "json");
		type(area(o), JSON.stringify({ ...chart.option, title: { text: "TYPED" } }));
		one(o, '[data-role="chart-apply"]').click();
		o.ed.undo();
		expect(present(o.ed)).toBe(true);
		endPresent(o.ed);
		expect(option(o).title).toBeUndefined();
	});
});

describe("P01 a field that holds what the deck cannot take", () => {
	it.each([["the button", pressButton], ["the command", (o: Opened) => void present(o.ed)]])("P01 a word in a number cell of the chart's data stays, and no show starts (%s)", async (_name, start) => {
		const o = await open();
		chartPage(o, "data");
		const cell = one<HTMLInputElement>(o, '[data-role="chart-cell"][data-r="1"][data-c="1"]');
		type(cell, "12a");
		start(o);
		expect(show()).toBeNull();
		expect(o.said).toEqual(["沒有開始放映：有一格輸入的內容不能用，請先改好"]);
		expect([cell.isConnected, cell.value, option(o).series[0]?.data]).toEqual([true, "12a", [1, 2]]);
		type(cell, "12");
		start(o);
		expect(show()).not.toBeNull();
		expect(option(o).series[0]?.data).toEqual([12, 2]);
	});

	it("P01 so does an address that is refused", async () => {
		const o = await open();
		o.ed.setSelection(["s1"]);
		await o.ed.render();
		const find = () => one<HTMLInputElement>(o, '[data-role="object-link"]');
		one(o, '[data-role="prop-tab"][data-tab="effects"]').click();
		await o.ed.drawsDone();
		type(find(), "javascript:alert(1)");
		pressButton(o);
		expect(show()).toBeNull();
		expect(find().value).toBe("javascript:alert(1)");
		expect(o.said.at(-1)).toBe("沒有開始放映：有一格輸入的內容不能用，請先改好");
	});

	it("P01 so does a lone minus in a number box, which has no value then", async () => {
		const o = await open();
		o.ed.setSelection(["s1"]);
		await o.ed.render();
		const box = one<HTMLInputElement>(o, '.dje-props input[type="number"]');
		/* What a browser says of it; happy-dom has no such text in a number box. */
		Object.defineProperty(box, "validity", { value: { badInput: true }, configurable: true });
		type(box, "");
		pressButton(o);
		expect([show(), box.isConnected, o.said]).toEqual([null, true, ["沒有開始放映：有一格輸入的內容不能用，請先改好"]]);
	});

	it("P01 an emptied number box holds nothing to lose: the show starts", async () => {
		const o = await open();
		o.ed.setSelection(["s1"]);
		await o.ed.render();
		const box = one<HTMLInputElement>(o, '.dje-props input[type="number"]');
		type(box, "");
		pressButton(o);
		expect(show()).not.toBeNull();
	});

	it("P01 what can be written is written: a cell, and the notes of the page", async () => {
		const o = await open();
		chartPage(o, "data");
		type(one<HTMLInputElement>(o, '[data-role="chart-cell"][data-r="1"][data-c="1"]'), "7");
		pressButton(o);
		press("ArrowRight");
		press("Escape");
		expect(option(o).series[0]?.data).toEqual([7, 2]);
		o.ed.openPage("p1");
		await o.ed.render();
		type(one<HTMLTextAreaElement>(o, '[data-role="page-notes"]'), "NOTE");
		pressButton(o);
		press("ArrowRight");
		press("Escape");
		expect(o.ed.deck.pages[0]?.notes).toBe("NOTE");
	});
});

describe("P01 the page's JSON typed and not applied", () => {
	it("P01 is there after the show was left on another page, still meant for its own", async () => {
		const o = await open();
		one(o, '[data-role="page-json-open"]').click();
		const area = one<HTMLTextAreaElement>(o, '[data-role="page-json-area"]');
		type(area, `${area.value}HALF`);
		pressButton(o);
		press("ArrowRight");
		press("Escape");
		await o.ed.drawsDone();
		expect([o.ed.pageId, one(o, '[data-role="page-json-panel"]').hidden, area.value.endsWith("HALF")]).toEqual(["p2", false, true]);
		expect(o.ed.jsonState.source).toEqual({ kind: "page", id: "p1" });
	});
});
