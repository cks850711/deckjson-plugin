// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";

/* K48: leaving a text box must not shrink its empty lines, neither on the slide nor in the thumbnail.
 * The height of a drawn line here is its inline line height, or its inline font size times the block's
 * line spacing (what the browser inherits while the paragraph is edited). */

const deck = {
	format: "deckjson",
	version: 1,
	lang: "zh-TW",
	pages: [
		{
			id: "p1",
			elements: [
				{ id: "t1", type: "text", x: 100, y: 80, w: 360, h: 160, paras: [28, 28, 28].map((sizePt, i) => ({ align: "left", runs: [{ text: ["one", "", "three"][i], sizePt }] })) },
				{ id: "t2", type: "text", x: 100, y: 300, w: 300, h: 60, paras: [{ align: "left", runs: [] }] },
			],
		},
	],
};

const opened: EditorInstance[] = [];
afterEach(() => {
	for (const ed of opened.splice(0)) ed.destroy();
	document.body.replaceChildren();
});

const tick = () => new Promise((r) => setTimeout(r, 0));
const px = (pt: number) => (pt * 96) / 72;

async function open() {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const ed = await mount(root, { deck, lang: "zh", idPrefix: "t", zoom: 1 });
	opened.push(ed);
	const box = (id: string) => root.querySelector<HTMLElement>(`.el[data-id="${id}"] .txt`) as HTMLElement;
	const edit = async (id: string) => {
		for (let i = 0; i < 2; i++) for (const type of ["pointerdown", "pointerup"]) box(id).dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: 150, clientY: 100, pointerId: 1 }));
		await tick();
		return root.querySelector<HTMLElement>('[contenteditable="true"]') as HTMLElement;
	};
	const leave = async (area: HTMLElement) => {
		area.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
		await tick();
	};
	return { ed, root, box, edit, leave };
}

const height = (block: HTMLElement, p: number) => {
	const d = block.querySelector<HTMLElement>(`[data-p="${String(p)}"]`) as HTMLElement;
	return d.style.lineHeight ? parseFloat(d.style.lineHeight) : parseFloat(d.style.fontSize || "NaN") * Number(block.style.lineHeight);
};

describe("K48 leaving a text box", () => {
	it("K48 the empty line between two lines is as tall after editing as during it", async () => {
		const { box, edit, leave } = await open();
		const area = await edit("t1");
		const during = height(area, 1);
		expect(during).toBeCloseTo(px(28) * 1.2, 3);
		await leave(area);
		expect(height(box("t1"), 1)).toBeCloseTo(during, 3);
	});

	it("K48 the thumbnail draws the same empty line", async () => {
		const { ed, root } = await open();
		await ed.thumbsSettled();
		const thumb = root.querySelector<HTMLElement>('[data-role="page-thumb"] .txt') as HTMLElement;
		expect(height(thumb, 1)).toBeCloseTo(px(28) * 1.2, 3);
	});

	it("K48 a box whose paragraph has no run at all is one 18 pt line, edited or not", async () => {
		const { box, edit, leave } = await open();
		expect(height(box("t2"), 0)).toBeCloseTo(px(18) * 1.2, 3);
		const area = await edit("t2");
		expect(height(area, 0)).toBeCloseTo(px(18) * 1.2, 3);
		await leave(area);
		expect(height(box("t2"), 0)).toBeCloseTo(px(18) * 1.2, 3);
	});
});
