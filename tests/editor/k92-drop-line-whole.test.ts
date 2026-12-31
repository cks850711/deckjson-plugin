// @vitest-environment happy-dom
/* K92: the drop line is 3 px high (editor.css). While the list scrolls by itself all of it stays in sight: with only its
 * upper edge inside, the end of the list cut off up to 3 px. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";
import { installFakeCanvas } from "../core/render-dom";

installFakeCanvas();

const [PAGES, SLOT, ROW, TOP, HEIGHT, LINE] = [30, 100, 80, 100, 400, 3];
const opened: EditorInstance[] = [];
afterEach(() => {
	for (const ed of opened.splice(0)) ed.destroy();
	document.body.replaceChildren();
});

const box = (top: number, height: number) => ({ top, bottom: top + height, left: 0, right: 140, width: 140, height, x: 0, y: top }) as DOMRect;
const ev = (type: string, y: number) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: 20, clientY: y, pointerId: 1, button: 0 });

/** Drags page 1 to `y` in a list that is scrolled to `at` and shows it from 100 to 500 in the window; where the upper
 *  edge of the line is in the list, and where the page lands. */
async function dragTo(at: number, y: number): Promise<{ line: number; index: number }> {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const pages = Array.from({ length: PAGES }, (_, i) => ({ id: `p${String(i + 1)}`, elements: [] }));
	const ed = await mount(root, { deck: { format: "deckjson", version: 1, pages }, lang: "zh", zoom: 1 });
	opened.push(ed);
	const list = root.querySelector<HTMLElement>('[data-role="page-panel"]') as HTMLElement;
	Object.defineProperty(list, "clientHeight", { value: HEIGHT });
	Object.defineProperty(list, "scrollHeight", { value: PAGES * SLOT });
	Object.defineProperty(list, "scrollTop", { get: () => at, set: () => undefined });
	list.getBoundingClientRect = () => box(TOP, HEIGHT);
	const items = Array.from(root.querySelectorAll<HTMLElement>('[data-role="page-item"]'));
	items.forEach((n, i) => (n.getBoundingClientRect = () => box(TOP + i * SLOT - at, ROW)));
	items[0]?.dispatchEvent(ev("pointerdown", TOP + 40));
	list.dispatchEvent(ev("pointermove", TOP + HEIGHT / 2));
	list.dispatchEvent(ev("pointermove", y));
	const line = Number.parseFloat(root.querySelector<HTMLElement>('[data-role="page-drop-line"]')?.style.top ?? "") - at;
	list.dispatchEvent(ev("pointerup", y));
	return { line, index: ed.deck.pages.findIndex((p) => p.id === "p1") };
}

describe("K92 all of the drop line stays in sight", () => {
	it("K92 the height counted with is the one in the styles", () => {
		const css = readFileSync(join(process.cwd(), "src/editor/editor.css"), "utf8");
		expect(/\.dje-drop-line \{[^}]*\bheight: (\d+)px/.exec(css)?.[1]).toBe(String(LINE));
	});

	// The line before a row is 4 px above it: scrolled to 1000 + n, the line before p15 is n + 4 px above the end
	it.each([[1000, 396, 13], [999, 397, 13], [998, 298, 12], [997, 299, 12], [996, 300, 12], [995, 301, 12]])("K92 scrolled to %d the line is at %d and the page lands there", async (at, line, index) => {
		const got = await dragTo(at, TOP + HEIGHT + 20);
		expect(got).toEqual({ line, index });
		expect(got.line + LINE).toBeLessThanOrEqual(HEIGHT);
	});

	it("K92 at the upper end the line may touch the edge", async () => {
		expect(await dragTo(996, TOP - 20)).toEqual({ line: 0, index: 9 });
		expect((await dragTo(997, TOP - 20)).line).toBe(99);
	});
});
