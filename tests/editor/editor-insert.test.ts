// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";
import { installFakeCanvas } from "../core/render-dom";

installFakeCanvas();

const deck = {
	format: "deckjson",
	version: 1,
	lang: "zh-TW",
	pages: [
		{ id: "p1", elements: [{ id: "t1", type: "text", x: 100, y: 80, w: 300, h: 60, paras: [{ runs: [{ text: "A" }] }] }] },
		{ id: "p2", name: "Second", elements: [] },
	],
};

const opened: EditorInstance[] = [];
afterEach(() => {
	for (const ed of opened.splice(0)) ed.destroy();
	document.body.replaceChildren();
});

async function open(lang = "zh"): Promise<{ ed: EditorInstance; root: HTMLDivElement }> {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const ed = await mount(root, { deck, lang, idPrefix: "t", zoom: 1 });
	opened.push(ed);
	return { ed, root };
}

const role = (root: Element, r: string) => root.querySelector<HTMLElement>(`[data-role="${r}"]`) as HTMLElement;
const roles = (root: Element, r: string) => Array.from(root.querySelectorAll<HTMLElement>(`[data-role="${r}"]`));
const click = (n: HTMLElement) => n.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
const tick = () => new Promise((r) => setTimeout(r, 0));
const last = (ed: EditorInstance) => ed.elements().at(-1) as unknown as Record<string, unknown>;
const press = (key: string, mods: KeyboardEventInit = {}) => new KeyboardEvent("keydown", { key, cancelable: true, ...mods });

describe("toolbar insert buttons", () => {
	it("K11 the toolbar has the four insert buttons", async () => {
		const { root } = await open();
		for (const r of ["add-text", "add-table", "add-chart", "add-shape"]) {
			const b = role(root, r);
			expect(b, r).toBeTruthy();
			expect(b.tagName).toBe("BUTTON");
			expect(role(root, "toolbar").contains(b)).toBe(true);
			expect(b.title.length).toBeGreaterThan(0);
		}
	});

	it("K11 the buttons are named in the interface language", async () => {
		expect(role((await open("zh")).root, "add-text").title).toBe("插入文字");
		expect(role((await open("en")).root, "add-text").title).toBe("Insert text");
		expect(role((await open("en")).root, "add-chart").title).toBe("Insert chart");
	});

	it("K11 the text box button adds a text box to the current page, selects it, and draws it", async () => {
		const { ed, root } = await open();
		click(role(root, "add-text"));
		await tick();
		expect(last(ed)).toMatchObject({ type: "text", x: 120, y: 120, w: 420, h: 60 });
		expect(ed.debugState().selection).toEqual([last(ed).id]);
		expect(ed.elements()).toHaveLength(2);
		expect(root.querySelector(`.el[data-id="${String(last(ed).id)}"]`)).not.toBeNull();
		expect(role(root, "selection-box")).toBeTruthy();
	});

	it("K11 the placeholder texts follow the interface language", async () => {
		const { ed, root } = await open("en");
		click(role(root, "add-text"));
		click(role(root, "add-table"));
		click(role(root, "add-chart"));
		const [, txt, tbl, chart] = ed.elements() as unknown as Record<string, unknown>[];
		expect(JSON.stringify(txt)).toContain("Double-click to edit text");
		expect(JSON.stringify(tbl)).toContain("Field 1");
		expect(JSON.stringify(chart)).toContain("Jan");
	});

	it("K11 the table and chart buttons add a table and a chart", async () => {
		const { ed, root } = await open();
		click(role(root, "add-table"));
		expect(last(ed)).toMatchObject({ type: "table", x: 120, y: 200 });
		click(role(root, "add-chart"));
		await tick();
		expect(last(ed)).toMatchObject({ type: "chart", x: 640, y: 180, w: 480, h: 320 });
		expect(ed.debugState().selection).toEqual([last(ed).id]);
		expect(ed.elements()).toHaveLength(3);
	});

	it("K11 inserting replaces the selection, is one undo step, and every insert gets its own id", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t1"]);
		click(role(root, "add-text"));
		expect(ed.debugState().selection).toEqual([last(ed).id]);
		click(role(root, "add-text"));
		expect(new Set(ed.elements().map((e) => e.id)).size).toBe(3);
		expect(ed.handleKey(press("z", { metaKey: true }))).toBe(true);
		expect(ed.elements()).toHaveLength(2);
		expect(ed.debugState().selection).toEqual([last(ed).id]);
	});

	it("K11 inserting on another page adds to that page and a click on a page item opens it", async () => {
		const { ed, root } = await open();
		const items = roles(root, "page-item");
		expect(items.map((i) => i.dataset.pageId)).toEqual(["p1", "p2"]);
		expect(items.map((i) => i.dataset.active)).toEqual(["true", "false"]);
		ed.setSelection(["t1"]);
		click(items[1] as HTMLElement);
		await tick();
		expect(ed.pageId).toBe("p2");
		expect(ed.debugState().selection).toEqual([]);
		expect(roles(root, "page-item").map((i) => i.dataset.active)).toEqual(["false", "true"]);
		click(role(root, "add-chart"));
		expect(ed.deck.pages[1]?.elements).toHaveLength(1);
		expect(ed.deck.pages[0]?.elements).toHaveLength(1);
	});
});

describe("shape gallery", () => {
	it("K11 the gallery is closed until the button is pressed, then lists 6 line kinds, 176 shapes and the custom geometry", async () => {
		const { root } = await open();
		expect(roles(root, "shape-option")).toHaveLength(0);
		click(role(root, "add-shape"));
		const opts = roles(root, "shape-option");
		expect(opts).toHaveLength(183);
		expect(opts.every((o) => o.tagName === "BUTTON" && (o.dataset.shape ?? "").length > 0 && o.title.length > 0 && o.querySelector("svg"))).toBe(true);
		expect(opts[0]?.dataset.shape).toBe("line");
		expect(opts[6]?.dataset.shape).toBe("rect");
		expect(new Set(opts.map((o) => o.dataset.shape)).size).toBe(183);
	});

	it("K11 shapes have their names as titles in the interface language", async () => {
		const zh = await open("zh");
		click(role(zh.root, "add-shape"));
		expect(roles(zh.root, "shape-option").find((o) => o.dataset.shape === "roundRect")?.title).toContain("圓角矩形");
		const en = await open("en");
		click(role(en.root, "add-shape"));
		expect(roles(en.root, "shape-option").find((o) => o.dataset.shape === "roundRect")?.title).toContain("Rounded Rectangle");
	});

	it("K11 choosing a shape inserts it, selects it and closes the gallery", async () => {
		const { ed, root } = await open();
		click(role(root, "add-shape"));
		click(roles(root, "shape-option").find((o) => o.dataset.shape === "heart") as HTMLElement);
		await tick();
		expect(last(ed)).toMatchObject({ type: "shape", shape: "heart", x: 220, y: 240, w: 150, h: 140, fill: "4D9DE0" });
		expect(ed.debugState().selection).toEqual([last(ed).id]);
		expect(roles(root, "shape-option")).toHaveLength(0);
		click(role(root, "add-shape"));
		click(roles(root, "shape-option").find((o) => o.dataset.shape === "elbowArrow") as HTMLElement);
		expect(last(ed)).toMatchObject({ shape: "elbowArrow", x: 220, y: 300, w: 260, h: 120 });
	});

	it("K11 every shape of the gallery can be inserted, the custom geometry included", async () => {
		const { ed, root } = await open();
		click(role(root, "add-shape"));
		const keys = roles(root, "shape-option").map((o) => o.dataset.shape as string);
		click(role(root, "add-shape"));
		for (const k of keys) {
			click(role(root, "add-shape"));
			click(roles(root, "shape-option").find((o) => o.dataset.shape === k) as HTMLElement);
			// Without a turn in between nothing of the galleries is freed: 2.4 GB at the end instead of 60 MB
			await new Promise((r) => setTimeout(r, 0));
		}
		expect(ed.elements()).toHaveLength(1 + 183);
		expect(ed.elements().slice(1).map((e) => (e as unknown as { shape: string }).shape)).toEqual(keys);
	});

	it("K11 the close button and Escape close the gallery without inserting", async () => {
		const { ed, root } = await open();
		click(role(root, "add-shape"));
		click(role(root, "shape-close"));
		expect(roles(root, "shape-option")).toHaveLength(0);
		click(role(root, "add-shape"));
		const e = press("Escape");
		ed.setSelection(["t1"]);
		expect(ed.handleKey(e)).toBe(true);
		expect(roles(root, "shape-option")).toHaveLength(0);
		expect(ed.debugState().selection).toEqual(["t1"]);
		expect(ed.elements()).toHaveLength(1);
	});

	it("K11 pressing the shape button again closes the gallery", async () => {
		const { root } = await open();
		click(role(root, "add-shape"));
		click(role(root, "add-shape"));
		expect(roles(root, "shape-option")).toHaveLength(0);
	});
});
