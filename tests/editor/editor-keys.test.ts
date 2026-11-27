// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";

const deck = {
	format: "deckjson",
	version: 1,
	lang: "zh-TW",
	pages: [{ id: "p1", elements: [{ id: "s1", type: "shape", shape: "rect", x: 560, y: 90, w: 200, h: 120 }] }],
};

const opened: EditorInstance[] = [];
afterEach(() => {
	for (const ed of opened.splice(0)) ed.destroy();
	document.body.replaceChildren();
});

async function selected(): Promise<EditorInstance> {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const ed = await mount(root, { deck, lang: "zh", idPrefix: "t", zoom: 1 });
	opened.push(ed);
	ed.setSelection(["s1"]);
	return ed;
}

const pos = (ed: EditorInstance) => {
	const el = ed.elements().find((e) => e.id === "s1");
	return { x: Number(el?.x), y: Number(el?.y) };
};
const press = (key: string, mods: KeyboardEventInit = {}) => new KeyboardEvent("keydown", { key, cancelable: true, ...mods });

describe("arrow keys with modifier keys", () => {
	for (const mod of ["metaKey", "altKey", "ctrlKey"] as const) {
		it(`K02 ${mod} plus an arrow key does not move the selection and is not consumed`, async () => {
			const ed = await selected();
			for (const key of ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]) {
				const e = press(key, { [mod]: true });
				expect(ed.handleKey(e)).toBe(false);
				expect(e.defaultPrevented).toBe(false);
			}
			expect(pos(ed)).toEqual({ x: 560, y: 90 });
		});

		it(`K02 ${mod} together with Shift and an arrow key does not move the selection either`, async () => {
			const ed = await selected();
			const e = press("ArrowRight", { [mod]: true, shiftKey: true });
			expect(ed.handleKey(e)).toBe(false);
			expect(e.defaultPrevented).toBe(false);
			expect(pos(ed)).toEqual({ x: 560, y: 90 });
		});
	}

	it("K02 an arrow key alone moves the selection by 1 px and is consumed", async () => {
		const ed = await selected();
		const e = press("ArrowRight");
		expect(ed.handleKey(e)).toBe(true);
		expect(e.defaultPrevented).toBe(true);
		expect(pos(ed)).toEqual({ x: 561, y: 90 });
		ed.handleKey(press("ArrowUp"));
		expect(pos(ed)).toEqual({ x: 561, y: 89 });
	});

	it("K02 Shift plus an arrow key moves the selection by 10 px", async () => {
		const ed = await selected();
		expect(ed.handleKey(press("ArrowDown", { shiftKey: true }))).toBe(true);
		expect(ed.handleKey(press("ArrowLeft", { shiftKey: true }))).toBe(true);
		expect(pos(ed)).toEqual({ x: 550, y: 100 });
	});

	it("K02 a modifier that is released again leaves later arrow keys working", async () => {
		const ed = await selected();
		ed.handleKey(press("ArrowRight", { metaKey: true }));
		ed.handleKey(press("ArrowRight"));
		expect(pos(ed)).toEqual({ x: 561, y: 90 });
	});
});
