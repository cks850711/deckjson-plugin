// @vitest-environment happy-dom
/* K51: a press on the gray around the slide takes the selection away and keeps what was typed. */
import { describe, expect, it } from "vitest";
import type { EditorInstance } from "../../src/editor/index";
import { cellEdit, cellOf, cleanUp, dblCell, editRoot, input, open, tick, typeAtCaret } from "./cell-edit-helpers";
import { caret, click, dbl } from "./format-helpers";
import { press, tab } from "./text-panel-helpers";

cleanUp();

type Part = "stage-scroll" | "stage-outer";

const part = (root: Element, which: Part): HTMLElement => root.querySelector<HTMLElement>(`.dje-${which}`) as HTMLElement;

function down(target: Element, init: PointerEventInit = {}): PointerEvent {
	const e = new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, clientX: 40, clientY: 40, pointerId: 1, ...init });
	target.dispatchEvent(e);
	return e;
}

async function selected(id = "t1") {
	const got = await open();
	got.ed.setSelection([id]);
	/* happy-dom lays nothing out: give the scroll area the size it has on screen. */
	const scroll = part(got.root, "stage-scroll");
	Object.defineProperty(scroll, "clientWidth", { value: 800 });
	Object.defineProperty(scroll, "clientHeight", { value: 500 });
	return got;
}

const state = (ed: EditorInstance) => ed.debugState();
const textOfBox = (ed: EditorInstance): string => {
	const el = ed.elements().find((e) => e.id === "t1") as unknown as { paras: { runs: { text: string }[] }[] };
	return el.paras.map((p) => p.runs.map((r) => r.text).join("")).join("\n");
};

describe("K51 a press on the gray around the slide", () => {
	it.each(["stage-scroll", "stage-outer"] as const)("K51 on the %s clears the selection, with no undo step", async (which) => {
		const { ed, root } = await selected();
		const e = down(part(root, which));
		await tick();
		expect(state(ed).selection).toEqual([]);
		expect(e.defaultPrevented).toBe(true);
		expect(ed.history.canUndo()).toBe(false);
		expect(root.querySelector('[data-role="handle"]')).toBeNull();
	});

	it("K51 clears the highlighted cells with the selection", async () => {
		const { ed, root } = await selected("tr");
		ed.cellSel = { id: "tr", r0: 0, c0: 0, r1: 0, c1: 1 };
		down(part(root, "stage-scroll"));
		expect(state(ed).cellSel).toBeNull();
		expect(state(ed).selection).toEqual([]);
	});

	it("K51 leaves the selection alone on either scrollbar", async () => {
		const { ed, root } = await selected();
		const bar = down(part(root, "stage-scroll"), { clientX: 805, clientY: 100 });
		down(part(root, "stage-scroll"), { clientX: 100, clientY: 505 });
		expect(state(ed).selection).toEqual(["t1"]);
		expect(bar.defaultPrevented).toBe(false);
	});

	it("K51 takes only the left button", async () => {
		const { ed, root } = await selected();
		down(part(root, "stage-scroll"), { button: 2 });
		down(part(root, "stage-scroll"), { button: 1 });
		expect(state(ed).selection).toEqual(["t1"]);
	});

	it("K51 is not the property panel, the bar under the canvas, or anything inside the slide", async () => {
		const { ed, root } = await selected();
		down(root.querySelector('[data-role="props"]') as HTMLElement);
		down(root.querySelector('[data-role="view-bar"]') as HTMLElement);
		down(root.querySelector('[data-role="handle"]') as HTMLElement);
		expect(state(ed).selection).toEqual(["t1"]);
	});

	it("K51 with Shift keeps the selection and with Cmd clears it, as a blank spot of the slide does", async () => {
		const { ed, root } = await selected();
		down(part(root, "stage-scroll"), { shiftKey: true });
		expect(state(ed).selection).toEqual(["t1"]);
		down(part(root, "stage-scroll"), { metaKey: true });
		expect(state(ed).selection).toEqual([]);
	});

	it("K51 while text is edited keeps what was typed and then clears the selection", async () => {
		const { ed, root } = await selected();
		const block = await dbl(root, "t1");
		caret(block, 0, 5);
		typeAtCaret("!");
		input(block);
		down(part(root, "stage-scroll"));
		await tick();
		expect(state(ed).editing).toBeNull();
		expect(state(ed).selection).toEqual([]);
		expect(textOfBox(ed)).toBe("Hello!");
		/* The typing is the only undo step. */
		ed.undo();
		expect(textOfBox(ed)).toBe("Hello");
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K51 while a cell is edited keeps what was typed and then clears the selection", async () => {
		const { ed, root } = await selected("tr");
		await dblCell(root, ed, "tr", 1, 1);
		typeAtCaret("x");
		input(editRoot(root) as HTMLElement);
		down(part(root, "stage-scroll"));
		await tick();
		expect(state(ed).editing).toBeNull();
		expect(cellEdit(ed)).toBeNull();
		expect(state(ed).selection).toEqual([]);
		expect(cellOf(ed, "tr", 1, 1).text).toBe("x");
	});

	it("K51 while an input method composes in a cell keeps the text it ends with", async () => {
		const { ed, root } = await selected("tr");
		await dblCell(root, ed, "tr", 1, 1);
		const block = editRoot(root) as HTMLElement;
		/* A browser ends the composition as the focus leaves the block. */
		block.addEventListener("blur", () => block.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "中" })));
		block.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
		typeAtCaret("中");
		down(part(root, "stage-scroll"));
		await tick();
		expect(cellOf(ed, "tr", 1, 1).text).toBe("中");
		expect(state(ed).selection).toEqual([]);
	});

	it("K51 ends crop mode and clears the selection, as a blank spot of the slide does", async () => {
		const got = await open();
		got.ed.elements().push({ id: "pic", type: "image", x: 40, y: 500, w: 100, h: 80, dataUrl: "data:image/png;base64,iVBORw0KGgo=" });
		await got.ed.render();
		got.ed.setSelection(["pic"]);
		await tab(got.root, "content");
		await press(got.root, "img-crop");
		await tick();
		expect(state(got.ed).cropping).toBe("pic");
		down(part(got.root, "stage-outer"));
		await tick();
		expect(state(got.ed).cropping).toBeNull();
		expect(state(got.ed).selection).toEqual([]);
	});

	it("K51 while the master is edited clears the selection and stays in the master", async () => {
		const { ed, root } = await selected();
		click(root.querySelector('[data-role="master-item"]'));
		await tick();
		ed.elements().push({ id: "m1", type: "shape", shape: "rect", x: 10, y: 10, w: 50, h: 50 });
		await ed.render();
		ed.setSelection(["m1"]);
		down(part(root, "stage-scroll"));
		expect(state(ed).selection).toEqual([]);
		expect(state(ed).masterEdit).toBe(true);
	});
});
