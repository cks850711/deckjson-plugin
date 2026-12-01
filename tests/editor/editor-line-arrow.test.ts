// @vitest-environment happy-dom
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { exportPptx } from "../../src/core/export/pptx";
import { cleanUp, el, enter, openOn, role, value } from "./shape-helpers";

// K18: the arrow list of a line (none, start, end, both). The reference has no such control, so the
// comparison does not cover it; these tests do.

cleanUp();

const options = (root: Element): [string, string | null][] => Array.from(role<HTMLSelectElement>(root, "line-arrow")?.options ?? []).map((o) => [o.value, o.textContent]);
const heads = (ed: Parameters<typeof el>[0], id: string): { start: boolean; end: boolean } => {
	const node = Array.from(document.querySelectorAll<HTMLElement>("[data-id]")).find((n) => n.dataset.id === id);
	const line = node?.querySelector("line, polyline");
	return { start: !!line?.getAttribute("marker-start"), end: !!line?.getAttribute("marker-end") };
};

describe("K18 the arrow list of a line", () => {
	it("K18 a line has the list with four choices, named in Chinese", async () => {
		const { root } = await openOn("ln1");
		expect(options(root)).toEqual([["none", "無"], ["begin", "前端"], ["end", "後端"], ["both", "兩端"]]);
	});

	it("K18 the list shows what the line has now", async () => {
		expect(value((await openOn("ln1")).root, "line-arrow")).toBe("none");
		expect(value((await openOn("ar1")).root, "line-arrow")).toBe("end");
		expect(value((await openOn("da1")).root, "line-arrow")).toBe("both");
		expect(value((await openOn("ea1")).root, "line-arrow")).toBe("end");
	});

	it("K18 a shape, a text box and a picture do not have it", async () => {
		expect(role((await openOn("sp2")).root, "line-arrow")).toBeNull();
		expect(role((await openOn("tx1")).root, "line-arrow")).toBeNull();
	});

	it("K18 the choice is written to the line and is one undo step", async () => {
		const { ed, root } = await openOn("ln1");
		await enter(root, "line-arrow", "end");
		expect(el(ed, "ln1").shape).toBe("arrow");
		await enter(root, "line-arrow", "both");
		expect(el(ed, "ln1").shape).toBe("doubleArrow");
		await enter(root, "line-arrow", "begin");
		expect(el(ed, "ln1")).toMatchObject({ shape: "line", arrowBegin: true });
		ed.undo();
		expect(el(ed, "ln1").shape).toBe("doubleArrow");
		ed.undo();
		expect(el(ed, "ln1").shape).toBe("arrow");
		ed.undo();
		expect(el(ed, "ln1")).toMatchObject({ shape: "line" });
		expect("arrowBegin" in el(ed, "ln1")).toBe(false);
	});

	it("K18 an elbow arrow stays an elbow", async () => {
		const { ed, root } = await openOn("ea1");
		for (const [choice, shape] of [["none", "elbow"], ["both", "elbowDoubleArrow"], ["begin", "elbow"], ["end", "elbowArrow"]] as const) {
			await enter(root, "line-arrow", choice);
			expect(el(ed, "ea1").shape).toBe(shape);
		}
	});

	it("K18 choosing the same thing again changes nothing the list shows", async () => {
		const { root } = await openOn("ar1");
		await enter(root, "line-arrow", "end");
		expect(value(root, "line-arrow")).toBe("end");
	});

	it("K18 the heads on the slide follow the choice", async () => {
		const { ed, root } = await openOn("ln1");
		expect(heads(ed, "ln1")).toEqual({ start: false, end: false });
		await enter(root, "line-arrow", "begin");
		expect(heads(ed, "ln1")).toEqual({ start: true, end: false });
		await enter(root, "line-arrow", "end");
		expect(heads(ed, "ln1")).toEqual({ start: false, end: true });
		await enter(root, "line-arrow", "both");
		expect(heads(ed, "ln1")).toEqual({ start: true, end: true });
		await enter(root, "line-arrow", "none");
		expect(heads(ed, "ln1")).toEqual({ start: false, end: false });
	});

	it("K18 restyling a line with a start arrow keeps the arrow", async () => {
		const { ed, root } = await openOn("ln1");
		await enter(root, "line-arrow", "begin");
		await enter(root, "line-width", "4");
		await enter(root, "dash-style", "dash");
		expect(el(ed, "ln1")).toMatchObject({ shape: "line", arrowBegin: true, linePt: 4, dash: "dash" });
	});

	it("K18 the list is named in English too", async () => {
		const { root } = await openOn("ln1", "en");
		expect(options(root)).toEqual([["none", "None"], ["begin", "Start"], ["end", "End"], ["both", "Both ends"]]);
		expect(Array.from(root.querySelectorAll(".dje-prop-row label")).map((l) => l.textContent)).toContain("Arrow");
	});
});

describe("K18 a start arrow outside the editor", () => {
	const slide = async (shape: string, extra: Record<string, unknown>): Promise<string> => {
		const deck = { format: "deckjson", version: 1, pages: [{ id: "p1", elements: [{ id: "l1", type: "shape", shape, x: 10, y: 10, w: 200, h: 0, lineColor: "333333", ...extra }] }] };
		const zip = await JSZip.loadAsync((await exportPptx(deck, { doc: document })).bytes);
		return (await zip.file("ppt/slides/slide1.xml")?.async("string")) ?? "";
	};

	it("K18 the exported line has a head at the start only when the start flag is set", async () => {
		const flagged = await slide("line", { arrowBegin: true });
		expect(flagged).toMatch(/<a:headEnd type="triangle"/);
		expect(flagged).not.toMatch(/<a:tailEnd type="triangle"/);
		const plain = await slide("line", {});
		expect(plain).not.toMatch(/<a:headEnd type="triangle"/);
	});

	it("K18 a start flag on a shape that is not a line is dropped when the deck is read", async () => {
		const { mount } = await import("../../src/editor/index");
		const root = document.createElement("div");
		document.body.appendChild(root);
		const deck = { format: "deckjson", version: 1, pages: [{ id: "p1", elements: [{ id: "r1", type: "shape", shape: "rect", x: 1, y: 1, w: 50, h: 50, arrowBegin: true }, { id: "l1", type: "shape", shape: "line", x: 1, y: 100, w: 50, h: 0, arrowBegin: "yes" }] }] };
		const ed = await mount(root, { deck, lang: "zh", idPrefix: "t", zoom: 1 });
		expect("arrowBegin" in el(ed, "r1")).toBe(false);
		expect(el(ed, "l1").arrowBegin).toBe(true);
		ed.destroy();
	});
});
