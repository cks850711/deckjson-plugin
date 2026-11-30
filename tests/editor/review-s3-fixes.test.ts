// @vitest-environment happy-dom
/* Stage 3 review fixes: B1 (K14, colour swatch must not reach CSS unchecked) and S1 (K13, drop while editing). */
import { afterEach, describe, expect, it } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";
import { role, tick } from "./format-helpers";

const EVIL = "000000 url(http://evil.invalid/color.png)";
const mk = (color: string) => ({
	format: "deckjson",
	version: 1,
	lang: "zh-TW",
	pages: [
		{
			id: "p1",
			elements: [
				{ id: "t1", type: "text", x: 100, y: 80, w: 300, h: 60, paras: [{ align: "left", runs: [{ text: "Hello world", sizePt: 18, color }] }] },
				{ id: "s1", type: "shape", shape: "rect", x: 560, y: 90, w: 200, h: 120, paras: [{ align: "center", runs: [{ text: "abc", sizePt: 14, color }] }] },
			],
		},
	],
});

const opened: EditorInstance[] = [];
afterEach(() => {
	for (const ed of opened.splice(0)) ed.destroy();
	document.body.replaceChildren();
});
async function open(color = "112233"): Promise<{ ed: EditorInstance; root: HTMLDivElement }> {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const ed = await mount(root, { deck: mk(color), lang: "zh", idPrefix: "t", zoom: 1 });
	opened.push(ed);
	return { ed, root };
}

describe("review stage 3 fixes", () => {
	it("K14 B1 a run colour that is not a six-digit hex code never reaches the swatch style", async () => {
		for (const id of ["t1", "s1"]) {
			const { ed, root } = await open(EVIL);
			ed.setSelection([id]);
			const sw = role(root, "text-color") as HTMLElement;
			expect(sw).not.toBeNull();
			const css = sw.getAttribute("style") ?? "";
			expect(css).not.toContain("url(");
			expect(css).not.toContain("evil");
			expect(sw.style.background).not.toContain("url(");
			expect(sw.style.background).not.toContain("evil");
			ed.destroy();
			opened.pop();
			document.body.replaceChildren();
		}
	});

	it("K14 B1 a valid colour code is still shown on the swatch", async () => {
		const { ed, root } = await open("1A2b3C");
		ed.setSelection(["t1"]);
		const sw = role(root, "text-color") as HTMLElement;
		expect(sw.style.background.toLowerCase()).toMatch(/#1a2b3c|rgb\(26, 43, 60\)/);
	});

	it("K13 S1 a drop while editing is stopped and only its plain text is inserted, like a paste", async () => {
		const { ed, root } = await open();
		const box = root.querySelector('.el[data-id="t1"]') as HTMLElement;
		const txt = box.querySelector(".txt") as HTMLElement;
		for (let i = 0; i < 2; i++)
			for (const type of ["pointerdown", "pointerup"]) txt.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: 150, clientY: 100, pointerId: 1 }));
		await tick();
		const r = root.querySelector<HTMLElement>('[contenteditable="true"]') as HTMLElement;
		expect(r).toBeTruthy();
		const dt = new DataTransfer();
		dt.setData("text/html", '<img src="http://evil.invalid/drop.png"><b>BOLD</b>');
		dt.setData("text/plain", "PLAIN");
		const over = new Event("dragover", { bubbles: true, cancelable: true }) as Event & { dataTransfer: DataTransfer };
		Object.defineProperty(over, "dataTransfer", { value: dt });
		r.dispatchEvent(over);
		expect(over.defaultPrevented).toBe(true);
		const drop = new Event("drop", { bubbles: true, cancelable: true }) as Event & { dataTransfer: DataTransfer };
		Object.defineProperty(drop, "dataTransfer", { value: dt });
		r.dispatchEvent(drop);
		expect(drop.defaultPrevented).toBe(true);
		await tick();
		const after = root.querySelector<HTMLElement>('[contenteditable="true"]') as HTMLElement;
		expect(after.querySelector("img")).toBeNull();
		expect(after.querySelector("b")).toBeNull();
		const paras = (ed.elements().find((e) => e.id === "t1") as unknown as { paras: { runs: { text: string }[] }[] }).paras;
		expect(paras.map((p) => p.runs.map((x) => x.text).join(""))).toEqual(["PLAIN"]);
	});
});
