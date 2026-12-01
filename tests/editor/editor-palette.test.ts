// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";
import { click, role, tick } from "./format-helpers";
import { pick, tab } from "./layout-helpers";

// K29: every place that picks a colour opens the same palette (designer picks, Open Color, full
// range), and the colour picked is written to the field whose button opened it.

const deck = {
	format: "deckjson",
	version: 1,
	lang: "zh-TW",
	pages: [
		{
			id: "p1",
			elements: [
				{ id: "sp1", type: "shape", shape: "rect", x: 100, y: 80, w: 200, h: 120, fill: "4D9DE0" },
				{ id: "sp2", type: "shape", shape: "ellipse", x: 400, y: 80, w: 200, h: 120, fill: "E76F51", lineColor: "333333", linePt: 2 },
				{ id: "sg1", type: "shape", shape: "rect", x: 100, y: 260, w: 200, h: 120, grad: { type: "linear", angle: 90, stops: [{ pos: 0, color: "4D9DE0" }, { pos: 100, color: "FFFFFF" }] } },
				{ id: "ln1", type: "shape", shape: "line", x: 400, y: 300, w: 240, h: 0, lineColor: "333333", linePt: 2 },
				{ id: "ins1", type: "text", x: 100, y: 440, w: 300, h: 60, fill: "F5F7FA", paras: [{ align: "left", runs: [{ text: "Card", sizePt: 18 }] }] },
			],
		},
	],
};

const opened: EditorInstance[] = [];
afterEach(() => {
	for (const ed of opened.splice(0)) ed.destroy();
	document.body.replaceChildren();
});

async function openOn(id: string, tabName = "content", notify = vi.fn()): Promise<{ ed: EditorInstance; root: HTMLDivElement; notify: ReturnType<typeof vi.fn> }> {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const ed = await mount(root, { deck: structuredClone(deck), lang: "zh", idPrefix: "t", zoom: 1, services: { notify } });
	opened.push(ed);
	await pick(root, id);
	await tab(root, tabName);
	return { ed, root, notify };
}

type Rec = Record<string, unknown>;
const el = (ed: EditorInstance, id: string): Rec => ed.elements().find((e) => e.id === id) as unknown as Rec;
const press = async (root: Element, r: string, attr?: [string, string]): Promise<void> => {
	const node = role(root, r, attr);
	if (!node) throw new Error(`the panel has no ${r}`);
	click(node);
	await tick();
};
const swatch = (root: Element, hex: string) => press(root, "palette-swatch", ["data-color", hex]);
const ptab = (root: Element, t: string) => press(root, "palette-tab", ["data-tab", t]);
const codes = (root: Element): string[] => Array.from(root.querySelectorAll<HTMLElement>('[data-role="palette-swatch"]')).map((n) => n.dataset.color ?? "");
const open = (root: Element): boolean => role(root, "palette") !== null;
const typeHex = (root: Element, v: string): void => {
	const f = role<HTMLInputElement>(root, "palette-hex") as HTMLInputElement;
	f.value = v;
	f.dispatchEvent(new Event("input", { bubbles: true }));
	f.dispatchEvent(new Event("change", { bubbles: true }));
};
const hexOf = (root: Element): string | null => role<HTMLInputElement>(root, "palette-hex")?.value ?? null;
const down = (n: Element): void => void n.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, pointerId: 1 }));

describe("K29 the palette has three pages", () => {
	it("K29 the colour button of a shape fill opens the palette on the designer page: 40 swatches in 8 rows of 5, three tabs", async () => {
		const { root } = await openOn("sp1");
		expect(open(root)).toBe(false);
		await press(root, "fill-color");
		expect(open(root)).toBe(true);
		const tabs = Array.from(root.querySelectorAll<HTMLElement>('[data-role="palette-tab"]'));
		expect(tabs.map((t) => t.dataset.tab)).toEqual(["designer", "open", "full"]);
		expect(tabs.map((t) => t.dataset.active)).toEqual(["true", "false", "false"]);
		expect(codes(root)).toHaveLength(40);
		expect(codes(root).slice(0, 5)).toEqual(["1F3A5F", "3E6DA3", "C9A227", "F5F7FA", "1A1A1A"]);
		expect(root.querySelectorAll(".dje-pal-row")).toHaveLength(8);
	});

	it("K29 the Open Color page has 13 hues of 10 steps, codes in capitals", async () => {
		const { root } = await openOn("sp1");
		await press(root, "fill-color");
		await ptab(root, "open");
		const c = codes(root);
		expect(c).toHaveLength(130);
		expect(c.slice(0, 3)).toEqual(["F8F9FA", "F1F3F5", "E9ECEF"]);
		expect(c.slice(-1)).toEqual(["D9480F"]);
		expect(role(root, "palette-tab", ["data-tab", "open"])?.dataset.active).toBe("true");
		expect(role(root, "palette-tab", ["data-tab", "designer"])?.dataset.active).toBe("false");
	});

	it("K29 the full range page has no swatches, a colour picker, a code field showing the current colour and an apply button", async () => {
		const { root } = await openOn("sp1");
		await press(root, "fill-color");
		await ptab(root, "full");
		expect(codes(root)).toHaveLength(0);
		expect(hexOf(root)).toBe("4D9DE0");
		expect(role<HTMLInputElement>(root, "palette-color-input")?.value).toBe("#4d9de0");
		expect(role(root, "palette-apply")).not.toBeNull();
	});

	it("K29 a field without a colour starts the full range page at CCCCCC", async () => {
		const { root } = await openOn("sp1");
		await press(root, "fill-none");
		await press(root, "fill-color");
		await ptab(root, "full");
		expect(hexOf(root)).toBe("CCCCCC");
	});

	it("K29 the page chosen last time is the one shown when the next palette opens, for any field and any element", async () => {
		const { root } = await openOn("sp2");
		await press(root, "fill-color");
		await ptab(root, "open");
		await swatch(root, "FA5252");
		expect(open(root)).toBe(false);
		await press(root, "line-color");
		expect(role(root, "palette-tab", ["data-tab", "open"])?.dataset.active).toBe("true");
		expect(codes(root)).toHaveLength(130);
		await pick(root, "sp1");
		await tab(root, "content");
		await press(root, "line-color");
		expect(codes(root)).toHaveLength(130);
	});

	it("K29 the designer page can be chosen again", async () => {
		const { root } = await openOn("sp1");
		await press(root, "fill-color");
		await ptab(root, "open");
		await ptab(root, "designer");
		expect(codes(root)).toHaveLength(40);
	});
});

describe("K29 the colour goes to the field whose button opened the palette", () => {
	it("K29 the fill of a shape", async () => {
		const { ed, root } = await openOn("sp1");
		await press(root, "fill-color");
		await swatch(root, "1B4332");
		expect(el(ed, "sp1").fill).toBe("1B4332");
		expect(open(root)).toBe(false);
		expect(ed.history.canUndo()).toBe(true);
	});

	it("K29 the outline of a shape, and none takes it away", async () => {
		const { ed, root } = await openOn("sp2");
		await press(root, "line-color");
		await swatch(root, "C9A227");
		expect(el(ed, "sp2").lineColor).toBe("C9A227");
		await press(root, "line-none");
		expect(el(ed, "sp2").lineColor).toBeNull();
	});

	it("K29 the fill none button writes null and the swatch of a field without a colour is hatched", async () => {
		const { ed, root } = await openOn("sp1");
		await press(root, "fill-none");
		expect(el(ed, "sp1").fill).toBeNull();
		expect(role(root, "fill-color")?.classList.contains("dje-none")).toBe(true);
	});

	it("K29 the colour of a line (a line has the line colour only, no none button)", async () => {
		const { ed, root } = await openOn("ln1");
		expect(role(root, "line-none")).toBeNull();
		expect(role(root, "fill-color")).toBeNull();
		await press(root, "line-color");
		await swatch(root, "E63946");
		expect(el(ed, "ln1").lineColor).toBe("E63946");
	});

	it("K29 one colour stop of a gradient, the one whose button was pressed", async () => {
		const { ed, root } = await openOn("sg1");
		const stops = root.querySelectorAll<HTMLElement>('[data-role="grad-stop-color"]');
		expect(Array.from(stops).map((s) => s.dataset.index)).toEqual(["0", "1"]);
		await press(root, "grad-stop-color", ["data-index", "1"]);
		await swatch(root, "F4A261");
		const stopColors = (el(ed, "sg1").grad as { stops: { color: string }[] }).stops.map((s) => s.color);
		expect(stopColors).toEqual(["4D9DE0", "F4A261"]);
	});

	it("K29 the fill of a text box, and its text colour", async () => {
		const { ed, root } = await openOn("ins1");
		await press(root, "fill-color");
		await swatch(root, "F1FAEE");
		expect(el(ed, "ins1").fill).toBe("F1FAEE");
		await press(root, "text-color");
		await swatch(root, "2D6A4F");
		const run = (el(ed, "ins1").paras as { runs: Rec[] }[])[0]?.runs[0];
		expect(run?.color).toBe("2D6A4F");
	});

	it("K29 a colour from the Open Color page keeps its capitals", async () => {
		const { ed, root } = await openOn("sp1");
		await press(root, "fill-color");
		await ptab(root, "open");
		await swatch(root, "FA5252");
		expect(el(ed, "sp1").fill).toBe("FA5252");
	});
});

describe("K29 the full range page", () => {
	it("K29 a code typed in small letters is written in capitals, a hash sign is accepted", async () => {
		const { ed, root } = await openOn("sp1");
		await press(root, "fill-color");
		await ptab(root, "full");
		typeHex(root, "e63946");
		await press(root, "palette-apply");
		expect(el(ed, "sp1").fill).toBe("E63946");
		expect(open(root)).toBe(false);
		await press(root, "fill-color");
		typeHex(root, "#2d6a4f");
		await press(root, "palette-apply");
		expect(el(ed, "sp1").fill).toBe("2D6A4F");
	});

	it("K29 the colour picker puts its colour into the code field, and apply writes it", async () => {
		const { ed, root } = await openOn("sp1");
		await press(root, "fill-color");
		await ptab(root, "full");
		const pickerNode = role<HTMLInputElement>(root, "palette-color-input") as HTMLInputElement;
		pickerNode.value = "#8e9aaf";
		pickerNode.dispatchEvent(new Event("input", { bubbles: true }));
		pickerNode.dispatchEvent(new Event("change", { bubbles: true }));
		expect(hexOf(root)).toBe("8E9AAF");
		await press(root, "palette-apply");
		expect(el(ed, "sp1").fill).toBe("8E9AAF");
	});

	it("K29 apply without typing writes the colour shown: the current one, or CCCCCC for an empty field", async () => {
		const { ed, root } = await openOn("sp2");
		await press(root, "fill-color");
		await ptab(root, "full");
		await press(root, "palette-apply");
		expect(el(ed, "sp2").fill).toBe("E76F51");
		await press(root, "fill-none");
		await press(root, "fill-color");
		await press(root, "palette-apply");
		expect(el(ed, "sp2").fill).toBe("CCCCCC");
	});

	it("K29 an empty code field falls back to the colour of the picker", async () => {
		const { ed, root } = await openOn("sp1");
		await press(root, "fill-color");
		await ptab(root, "full");
		const picker = role<HTMLInputElement>(root, "palette-color-input") as HTMLInputElement;
		picker.value = "#8e9aaf";
		typeHex(root, "");
		await press(root, "palette-apply");
		expect(el(ed, "sp1").fill).toBe("8E9AAF");
	});

	it("K29 a code that is not six hex digits is refused with a message, the panel stays open and nothing is written; a good one after it is", async () => {
		const { ed, root, notify } = await openOn("sp1");
		await press(root, "fill-color");
		await ptab(root, "full");
		typeHex(root, "zzz");
		await press(root, "palette-apply");
		expect(notify).toHaveBeenCalledTimes(1);
		expect(open(root)).toBe(true);
		expect(hexOf(root)).toBe("zzz");
		expect(el(ed, "sp1").fill).toBe("4D9DE0");
		expect(ed.history.canUndo()).toBe(false);
		typeHex(root, "12345");
		await press(root, "palette-apply");
		expect(notify).toHaveBeenCalledTimes(2);
		typeHex(root, "ffb703");
		await press(root, "palette-apply");
		expect(el(ed, "sp1").fill).toBe("FFB703");
		expect(open(root)).toBe(false);
	});
});

describe("K29 one palette for every place", () => {
	it("K29 a press on another element closes the palette without writing", async () => {
		const { ed, root } = await openOn("sp1");
		await press(root, "fill-color");
		expect(open(root)).toBe(true);
		await pick(root, "sp2");
		expect(open(root)).toBe(false);
		expect(el(ed, "sp1").fill).toBe("4D9DE0");
		expect(el(ed, "sp2").fill).toBe("E76F51");
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K29 a press on the panel outside the palette closes it, a press inside it does not", async () => {
		const { root } = await openOn("sp1");
		await press(root, "fill-color");
		down(role(root, "palette-tab", ["data-tab", "open"]) as HTMLElement);
		down(role(root, "palette") as HTMLElement);
		expect(open(root)).toBe(true);
		down(role(root, "line-color") as HTMLElement);
		expect(open(root)).toBe(true);
		down(role(root, "prop-tab") as HTMLElement);
		expect(open(root)).toBe(false);
	});

	it("K29 pressing another colour button while the palette is open makes it write that field", async () => {
		const { ed, root } = await openOn("sp2");
		await press(root, "line-color");
		await press(root, "fill-color");
		await swatch(root, "9A8C98");
		expect(el(ed, "sp2").fill).toBe("9A8C98");
		expect(el(ed, "sp2").lineColor).toBe("333333");
	});

	it("K29 pressing the button that opened the palette closes it again", async () => {
		const { root } = await openOn("sp1");
		await press(root, "fill-color");
		await press(root, "fill-color");
		expect(open(root)).toBe(false);
	});

	it("K29 the palette stays inside the panel and does not push the rows below it down (it is drawn over them)", async () => {
		const { root } = await openOn("sp1");
		await press(root, "fill-color");
		expect(role(root, "palette")?.classList.contains("dje-palette")).toBe(true);
		expect(role(root, "props")?.contains(role(root, "palette"))).toBe(true);
	});

	it("K29 the tab bar of the panel keeps the palette closed when another tab is chosen", async () => {
		const { root } = await openOn("sp1");
		await press(root, "fill-color");
		await tab(root, "layout");
		expect(open(root)).toBe(false);
	});
});
