// @vitest-environment happy-dom
/* K79: in crop mode the frame has a handle in the middle of each side; it crops that side only. */
import { describe, expect, it } from "vitest";
import type { EditorInstance } from "../../src/editor/index";
import { boxOf, cleanUpEditors, cropping, dbl, dragOn, el, key, open, ptr, role, slideOf, tick, type Rec } from "./crop-helpers";

cleanUpEditors();

const dirs = (root: Element): string[] => Array.from(root.querySelectorAll<HTMLElement>('[data-role="handle"]')).map((n) => String(n.dataset.dir)).sort();
const handle = (root: Element, dir: string): HTMLElement => root.querySelector(`[data-role="handle"][data-dir="${dir}"]`) as HTMLElement;
const CORNERS = ["ne", "nw", "se", "sw"];
const EIGHT = ["e", "n", "ne", "nw", "s", "se", "sw", "w"];
const frame = (ed: EditorInstance, id: string) => {
	const { x, y, w, h } = el(ed, id);
	return { x, y, w, h };
};

describe("K79 the handles in the middle of the sides", () => {
	it("K79 are there while cropping only; otherwise a picture keeps its four corners", async () => {
		const { ed, root } = await open();
		ed.setSelection(["a"]);
		expect(dirs(root)).toEqual(CORNERS);
		await dbl(root, "a");
		expect(dirs(root)).toEqual(EIGHT);
		key(ed, "Enter");
		await tick();
		expect(cropping(ed)).toBeNull();
		expect(dirs(root)).toEqual(CORNERS);
	});

	it("K79 each one crops its side, the opposite side stays, one undo step for the drag", async () => {
		const want: Record<string, { to: [number, number]; frame: Rec; edge: string; cut: number }> = {
			e: { to: [370, 230], frame: { x: 100, y: 100, w: 270, h: 240 }, edge: "r", cut: 0.25 },
			w: { to: [190, 210], frame: { x: 190, y: 100, w: 270, h: 240 }, edge: "l", cut: 0.25 },
			s: { to: [290, 280], frame: { x: 100, y: 100, w: 360, h: 180 }, edge: "b", cut: 0.25 },
			n: { to: [300, 160], frame: { x: 100, y: 160, w: 360, h: 180 }, edge: "t", cut: 0.25 },
		};
		const from: Record<string, [number, number]> = { e: [460, 220], w: [100, 220], s: [280, 340], n: [280, 100] };
		for (const [dir, w] of Object.entries(want)) {
			const { ed, root } = await open();
			await dbl(root, "a");
			const before = structuredClone(el(ed, "a"));
			dragOn(root, handle(root, dir), from[dir] as [number, number], w.to);
			await tick();
			expect(frame(ed, "a"), dir).toEqual(w.frame);
			expect(el(ed, "a").crop, dir).toEqual({ l: 0, t: 0, r: 0, b: 0, [w.edge]: w.cut });
			expect(cropping(ed)).toBe("a");
			ed.undo();
			await tick();
			expect(el(ed, "a"), dir).toEqual(before);
		}
	});

	it("K79 a picture cropped before keeps its other three edges exactly", async () => {
		const { ed, root } = await open();
		await dbl(root, "b"); // 300 x 280 shows 0.5 x 0.7: the whole picture is 600 x 400
		dragOn(root, handle(root, "w"), [600, 240], [540, 240]);
		await tick();
		expect(frame(ed, "b")).toEqual({ x: 540, y: 100, w: 360, h: 280 });
		expect(el(ed, "b").crop).toEqual({ l: 0.15, t: 0.1, r: 0.25, b: 0.2 });
	});

	it("K79 a round picture: the frame stops being square, as with a corner", async () => {
		const { ed, root } = await open();
		await dbl(root, "d");
		expect(dirs(root)).toEqual(EIGHT);
		dragOn(root, handle(root, "e"), [720, 510], [690, 510]);
		await tick();
		expect(el(ed, "d")).toMatchObject({ x: 600, y: 450, w: 90, h: 120, round: true, crop: { l: 0, t: 0, r: 0.25, b: 0 } });
	});

	it("K79 a flipped picture is cut on the side that is pulled, not on the mirrored one", async () => {
		const { ed, root } = await open();
		Object.assign(el(ed, "a"), { flipH: true });
		await dbl(root, "a");
		dragOn(root, handle(root, "e"), [460, 220], [370, 220]);
		await tick();
		expect(frame(ed, "a")).toEqual({ x: 100, y: 100, w: 270, h: 240 });
		expect(el(ed, "a").crop).toEqual({ l: 0.25, t: 0, r: 0, b: 0 });
		dragOn(root, handle(root, "sw"), [100, 340], [190, 280]);
		await tick();
		expect(frame(ed, "a")).toEqual({ x: 190, y: 100, w: 180, h: 180 });
		expect(el(ed, "a").crop).toEqual({ l: 0.25, t: 0, r: 0.25, b: 0.25 });
	});

	it("K79 a picture on its side follows the pointer: down on the slide is along the picture's width", async () => {
		const { ed, root } = await open();
		Object.assign(el(ed, "a"), { rot: 90 }); // middle (280, 220): on the slide x 160..400, y 40..400
		await dbl(root, "a");
		dragOn(root, handle(root, "e"), [280, 400], [280, 310]);
		await tick();
		expect(el(ed, "a").crop).toEqual({ l: 0, t: 0, r: 0.25, b: 0 });
		/* its middle is now (280, 175): the end at y 40 has not moved */
		expect(frame(ed, "a")).toEqual({ x: 145, y: 55, w: 270, h: 240 });
	});

	it("K79 the drawn picture is moved, not drawn again, on every step (K66)", async () => {
		const { ed, root } = await open();
		await dbl(root, "a");
		const box = boxOf(root, "a");
		const parts = () => ["crop-image", "crop-window"].map((r) => role(box, r));
		const first = parts();
		const img = () => (box.querySelector('[data-role="crop-window"] img') as HTMLElement).style.cssText;
		const seen = new Set([img()]);
		handle(root, "w").dispatchEvent(ptr("pointerdown", [100, 220]));
		for (const x of [120, 140, 160]) {
			slideOf(root).dispatchEvent(ptr("pointermove", [x, 220]));
			await tick();
			expect(boxOf(root, "a")).toBe(box);
			expect(parts()).toEqual(first);
			seen.add(img());
		}
		slideOf(root).dispatchEvent(ptr("pointerup", [160, 220]));
		expect(seen.size).toBe(4);
		expect(ed.history.canUndo()).toBe(true);
	});
});
