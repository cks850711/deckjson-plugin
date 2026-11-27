// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";

const deck = {
	format: "deckjson",
	version: 1,
	lang: "zh-TW",
	zones: [{ name: "footer", x: 0, y: 660, w: 1280, h: 60 }],
	pages: [
		{
			id: "p1",
			elements: [
				{ id: "t1", type: "text", x: 100, y: 80, w: 300, h: 60, paras: [{ runs: [{ text: "A" }] }] },
				{ id: "s1", type: "shape", shape: "rect", x: 560, y: 90, w: 200, h: 120 },
				{ id: "g1", type: "shape", shape: "rect", x: 100, y: 300, w: 80, h: 40, groupId: "G" },
				{ id: "g2", type: "shape", shape: "rect", x: 200, y: 320, w: 80, h: 40, groupId: "G" },
			],
		},
	],
};

const opened: EditorInstance[] = [];
afterEach(() => {
	for (const ed of opened.splice(0)) ed.destroy();
	document.body.replaceChildren();
});

async function open(zoom = 1): Promise<{ ed: EditorInstance; root: HTMLDivElement }> {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const ed = await mount(root, { deck, lang: "zh", idPrefix: "t", zoom });
	opened.push(ed);
	return { ed, root };
}

const boxOf = (root: Element, id: string) => Array.from(root.querySelectorAll<HTMLElement>(".el[data-id]")).find((n) => n.dataset.id === id) as HTMLElement;
const slideOf = (root: Element) => root.querySelector('[data-role="slide"]') as HTMLElement;
const pos = (ed: EditorInstance, id: string) => {
	const el = ed.elements().find((e) => e.id === id);
	return { x: Number(el?.x), y: Number(el?.y) };
};
const ev = (type: string, [x, y]: [number, number], pointerId = 1) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId });
const tick = () => new Promise((r) => setTimeout(r, 0));

describe("dragging elements", () => {
	it("K07 dragging an element far from every guide moves it by the drag distance", async () => {
		const { ed, root } = await open();
		const t1 = boxOf(root, "t1");
		t1.dispatchEvent(ev("pointerdown", [150, 100]));
		t1.dispatchEvent(ev("pointermove", [187, 123]));
		expect(pos(ed, "t1")).toEqual({ x: 137, y: 103 });
		expect(ed.debugState().selection).toEqual(["t1"]);
		t1.dispatchEvent(ev("pointerup", [187, 123]));
		await tick();
		expect(pos(ed, "t1")).toEqual({ x: 137, y: 103 });
	});

	it("K07 while dragging the drawn box and the selection box follow without redrawing the page", async () => {
		const { ed, root } = await open();
		const t1 = boxOf(root, "t1");
		t1.dispatchEvent(ev("pointerdown", [150, 100]));
		t1.dispatchEvent(ev("pointermove", [187, 123]));
		expect(boxOf(root, "t1")).toBe(t1);
		expect(t1.style.left).toBe("137px");
		expect(t1.style.top).toBe("103px");
		const sel = root.querySelector<HTMLElement>('[data-role="selection-box"]');
		expect(sel?.style.left).toBe("137px");
		expect(ed.drag).not.toBeNull();
	});

	it("K07 releasing the drag ends it and draws the page again", async () => {
		const { ed, root } = await open();
		const t1 = boxOf(root, "t1");
		t1.dispatchEvent(ev("pointerdown", [150, 100]));
		t1.dispatchEvent(ev("pointermove", [160, 100]));
		t1.dispatchEvent(ev("pointerup", [160, 100]));
		expect(ed.drag).toBeNull();
		await tick();
		expect(boxOf(root, "t1")).not.toBe(t1);
		expect(boxOf(root, "t1").style.left).toBe("110px");
	});

	it("K07 pressing and releasing without moving leaves the element where it was", async () => {
		const { ed, root } = await open();
		const t1 = boxOf(root, "t1");
		t1.dispatchEvent(ev("pointerdown", [150, 100]));
		t1.dispatchEvent(ev("pointerup", [150, 100]));
		await tick();
		expect(pos(ed, "t1")).toEqual({ x: 100, y: 80 });
		expect(ed.debugState().selection).toEqual(["t1"]);
	});

	it("K07 near the slide's vertical centre line the element snaps to centre", async () => {
		const { ed, root } = await open();
		const s1 = boxOf(root, "s1");
		s1.dispatchEvent(ev("pointerdown", [600, 100]));
		s1.dispatchEvent(ev("pointermove", [583, 100]));
		expect(pos(ed, "s1").x).toBe(540);
	});

	it("K07 the drag distance is divided by the zoom, and so is the snap range", async () => {
		const { ed, root } = await open(0.5);
		const t1 = boxOf(root, "t1");
		t1.dispatchEvent(ev("pointerdown", [75, 50]));
		t1.dispatchEvent(ev("pointermove", [93, 62]));
		expect(pos(ed, "t1")).toEqual({ x: 136, y: 104 });
		// 12 slide pixels of range at 50 percent: 12 away from the left edge stays, 10 away snaps to 0
		t1.dispatchEvent(ev("pointermove", [75 - 44, 50]));
		expect(pos(ed, "t1").x).toBe(12);
		t1.dispatchEvent(ev("pointermove", [75 - 45, 50]));
		expect(pos(ed, "t1").x).toBe(0);
	});

	it("K07 a group member drags the whole group and snaps by the group's bounding box", async () => {
		const { ed, root } = await open();
		const g1 = boxOf(root, "g1");
		g1.dispatchEvent(ev("pointerdown", [120, 310]));
		expect(new Set(ed.debugState().selection)).toEqual(new Set(["g1", "g2"]));
		g1.dispatchEvent(ev("pointermove", [120 - 97, 310]));
		expect(pos(ed, "g1").x).toBe(0);
		expect(pos(ed, "g2").x).toBe(100);
	});

	it("K07 moves of another pointer are ignored and a cancelled drag keeps its last position", async () => {
		const { ed, root } = await open();
		const t1 = boxOf(root, "t1");
		t1.dispatchEvent(ev("pointerdown", [150, 100], 1));
		t1.dispatchEvent(ev("pointermove", [190, 100], 2));
		expect(pos(ed, "t1").x).toBe(100);
		t1.dispatchEvent(ev("pointermove", [190, 100], 1));
		t1.dispatchEvent(new PointerEvent("pointercancel", { bubbles: true, clientX: 190, clientY: 100, pointerId: 1 }));
		expect(ed.drag).toBeNull();
		expect(pos(ed, "t1").x).toBe(140);
	});

	it("K07 shift, cmd or ctrl pressed on an element toggles the selection and does not start a drag", async () => {
		const { ed, root } = await open();
		const t1 = boxOf(root, "t1");
		t1.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, clientX: 150, clientY: 100, pointerId: 1, shiftKey: true }));
		expect(ed.drag).toBeNull();
		t1.dispatchEvent(ev("pointermove", [190, 100]));
		expect(pos(ed, "t1").x).toBe(100);
	});

	it("K07 a drag that starts on blank space still draws a marquee and moves nothing", async () => {
		const { ed, root } = await open();
		slideOf(root).dispatchEvent(ev("pointerdown", [1000, 500]));
		slideOf(root).dispatchEvent(ev("pointermove", [1100, 560]));
		expect(root.querySelector(".dje-marquee")).not.toBeNull();
		expect(pos(ed, "t1")).toEqual({ x: 100, y: 80 });
	});
});

describe("arrow keys", () => {
	it("K07 arrow keys nudge by 1 px and Shift plus an arrow by 10 px, without snapping", async () => {
		const { ed, root } = await open();
		boxOf(root, "t1").dispatchEvent(ev("pointerdown", [150, 100]));
		boxOf(root, "t1").dispatchEvent(ev("pointerup", [150, 100]));
		ed.handleKey(new KeyboardEvent("keydown", { key: "ArrowLeft", shiftKey: true }));
		expect(pos(ed, "t1").x).toBe(90);
		for (let i = 0; i < 3; i++) ed.handleKey(new KeyboardEvent("keydown", { key: "ArrowLeft" }));
		expect(pos(ed, "t1").x).toBe(87);
		ed.handleKey(new KeyboardEvent("keydown", { key: "ArrowDown" }));
		expect(pos(ed, "t1").y).toBe(81);
	});
});
