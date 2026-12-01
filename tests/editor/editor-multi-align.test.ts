// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { cleanUp, dbl, el, open, pick, pos, press, role, tick } from "./multi-helpers";

cleanUp();

const three = ["a1", "a2", "a3"];
const al = (root: Element, r: "align-h" | "align-v", which: string): Promise<void> => press(root, r, ["data-align", which]);

describe("K17 aligning and distributing from the panel", () => {
	it("K17 left, centre and right put the elements on the left, middle or right of the box", async () => {
		const { ed, root } = await open();
		ed.setSelection(three);
		await al(root, "align-h", "left");
		expect(pos(ed, ...three)).toEqual({ a1: [100, 100], a2: [100, 220], a3: [100, 140] });
		ed.undo();
		await al(root, "align-h", "center");
		expect(pos(ed, ...three)).toEqual({ a1: [350, 100], a2: [320, 220], a3: [360, 140] });
		ed.undo();
		await al(root, "align-h", "right");
		expect(pos(ed, ...three)).toEqual({ a1: [600, 100], a2: [540, 220], a3: [620, 140] });
	});

	it("K17 top, middle and bottom do the same on the vertical axis", async () => {
		const { ed, root } = await open();
		ed.setSelection(three);
		await al(root, "align-v", "top");
		expect(pos(ed, ...three)).toEqual({ a1: [100, 100], a2: [300, 100], a3: [620, 100] });
		ed.undo();
		await al(root, "align-v", "middle");
		expect(pos(ed, ...three)).toEqual({ a1: [100, 175], a2: [300, 160], a3: [620, 145] });
		ed.undo();
		await al(root, "align-v", "bottom");
		expect(pos(ed, ...three)).toEqual({ a1: [100, 250], a2: [300, 220], a3: [620, 190] });
	});

	it("K17 each alignment is one undo step, and the selection stays", async () => {
		const { ed, root } = await open();
		ed.setSelection(three);
		await al(root, "align-h", "left");
		await al(root, "align-v", "bottom");
		expect(ed.selIds).toEqual(three);
		ed.undo();
		expect(pos(ed, "a2").a2).toEqual([100, 220]);
		ed.undo();
		expect(pos(ed, "a2").a2).toEqual([300, 220]);
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K17 a centre on half a pixel lands on a whole pixel", async () => {
		const { ed, root } = await open();
		ed.setSelection(["a6", "a4"]);
		await al(root, "align-h", "center");
		// box 510..1020 (510 wide): a6 (101 wide) -> 510 + 204.5 = 714.5 -> 715
		expect(pos(ed, "a6", "a4")).toEqual({ a6: [715, 380], a4: [705, 260] });
	});

	it("K17 horizontal distribution keeps the outer two and spreads the middle one; the order picked does not matter", async () => {
		const { ed, root } = await open();
		ed.setSelection(["a4", "a3", "a1"]);
		await press(root, "distribute-h");
		expect(pos(ed, "a1", "a3", "a4")).toEqual({ a1: [100, 100], a3: [510, 140], a4: [900, 260] });
	});

	it("K17 vertical distribution spreads by height", async () => {
		const { ed, root } = await open();
		ed.setSelection(["a1", "a2", "a6"]);
		await press(root, "distribute-v");
		// total heights 60 + 90 + 61 = 211, span 100..441 = 341, gap 65
		expect(pos(ed, "a1", "a2", "a6")).toEqual({ a1: [100, 100], a2: [300, 225], a6: [510, 380] });
	});

	it("K17 with only two elements the distribution does nothing and leaves no undo step", async () => {
		const { ed, root } = await open();
		ed.setSelection(["a1", "a4"]);
		await press(root, "distribute-h");
		await press(root, "distribute-v");
		expect(pos(ed, "a1", "a4")).toEqual({ a1: [100, 100], a4: [900, 260] });
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K17 alignment works on a text box, a table and a shape together", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t1", "tb1", "a6"]);
		await al(root, "align-h", "left");
		expect(pos(ed, "t1", "tb1", "a6")).toEqual({ t1: [150, 380], tb1: [150, 420], a6: [150, 380] });
	});

	it("K17 members of a selected group can be aligned as single elements", async () => {
		const { ed, root } = await open();
		await pick(root, "gm2");
		await al(root, "align-h", "right");
		expect(pos(ed, "gm1", "gm2", "gm3")).toEqual({ gm1: [450, 560], gm2: [500, 560], gm3: [450, 560] });
	});
});

describe("K17 centring on the slide", () => {
	it("K17 the centre buttons put one element in the middle of the slide, each press one undo step", async () => {
		const { ed, root } = await open();
		await pick(root, "a1");
		await press(root, "align-page-h");
		expect(pos(ed, "a1").a1).toEqual([590, 100]);
		await press(root, "align-page-v");
		expect(pos(ed, "a1").a1).toEqual([590, 330]);
		ed.undo();
		expect(pos(ed, "a1").a1).toEqual([590, 100]);
		ed.undo();
		expect(pos(ed, "a1").a1).toEqual([100, 100]);
	});

	it("K17 an odd size is centred on a whole pixel, rounding half up", async () => {
		const { ed, root } = await open();
		await pick(root, "a6");
		await press(root, "align-page-h");
		await press(root, "align-page-v");
		expect(pos(ed, "a6").a6).toEqual([590, 330]);
	});

	it("K17 a rotated shape is centred by its unrotated box", async () => {
		const { ed, root } = await open();
		await pick(root, "s2");
		await press(root, "align-page-h");
		await press(root, "align-page-v");
		expect(pos(ed, "s2").s2).toEqual([530, 305]);
	});

	it("K17 the buttons are on the layout tab of a clicked element, without choosing a tab", async () => {
		const { root } = await open();
		await pick(root, "t1");
		expect(role(root, "align-page-h")).not.toBeNull();
		expect(role(root, "align-page-v")).not.toBeNull();
	});

	it("K17 on a selection the centre buttons move the whole box, keeping the distances", async () => {
		const { ed, root } = await open();
		ed.setSelection(three);
		await press(root, "align-page-h");
		await press(root, "align-page-v");
		// box 600 by 210: x 340, y 255
		expect(pos(ed, ...three)).toEqual({ a1: [340, 255], a2: [540, 375], a3: [860, 295] });
		ed.undo();
		expect(pos(ed, ...three).a1).toEqual([340, 100]);
	});
});

describe("K17 groups", () => {
	it("K17 the group button gives the selected elements one new group; a click on one then selects all of them", async () => {
		const { ed, root } = await open();
		ed.setSelection(three);
		expect(role(root, "ungroup")).toBeNull();
		await press(root, "group");
		const ids = three.map((id) => el(ed, id).groupId);
		expect(new Set(ids).size).toBe(1);
		expect(ids[0]).toBeTruthy();
		expect(ids[0]).not.toBe("grp1");
		expect(role(root, "ungroup")).not.toBeNull();
		ed.setSelection([]);
		await pick(root, "a2");
		expect(ed.selIds).toEqual(three);
		ed.undo();
		expect(el(ed, "a1").groupId).toBeUndefined();
	});

	it("K17 clicking one member of a group selects the whole group", async () => {
		const { ed, root } = await open();
		await pick(root, "gm2");
		expect(ed.selIds).toEqual(["gm1", "gm2", "gm3"]);
	});

	it("K17 shift-clicking a member adds the whole group, and again takes it out", async () => {
		const { ed, root } = await open();
		await pick(root, "a1");
		const shiftClick = async (id: string): Promise<void> => {
			const box = root.querySelector<HTMLElement>(`.el[data-id="${id}"]`) as HTMLElement;
			box.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, shiftKey: true, clientX: 10, clientY: 10, pointerId: 1 }));
			box.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true, shiftKey: true, clientX: 10, clientY: 10, pointerId: 1 }));
			await tick();
		};
		await shiftClick("gm2");
		expect(ed.selIds).toEqual(["a1", "gm1", "gm2", "gm3"]);
		await shiftClick("gm3");
		expect(ed.selIds).toEqual(["a1"]);
	});

	it("K17 double-clicking a text member edits only that member", async () => {
		const { ed, root } = await open();
		await dbl(root, "gm1");
		expect(ed.selIds).toEqual(["gm1"]);
		expect(ed.editing).toBe("gm1");
	});

	it("K17 the dissolve button of a selected group removes the group of every member", async () => {
		const { ed, root } = await open();
		await pick(root, "gm2");
		await press(root, "ungroup");
		for (const id of ["gm1", "gm2", "gm3"]) expect(el(ed, id).groupId, id).toBeUndefined();
		expect(ed.selIds).toEqual(["gm1", "gm2", "gm3"]);
		expect(role(root, "ungroup")).toBeNull();
		ed.setSelection([]);
		await pick(root, "gm2");
		expect(ed.selIds).toEqual(["gm2"]);
		ed.undo();
		expect(el(ed, "gm1").groupId).toBe("grp1");
	});

	it("K17 dissolving with a loose element also selected clears the group of the selected members only", async () => {
		const { ed, root } = await open();
		ed.setSelection(["a1", "gm1", "gm2"]);
		await press(root, "ungroup");
		expect(el(ed, "gm1").groupId).toBeUndefined();
		expect(el(ed, "gm2").groupId).toBeUndefined();
		expect(el(ed, "gm3").groupId).toBe("grp1");
	});

	it("K17 a single selected member has a dissolve button that frees the whole group and keeps the member selected", async () => {
		const { ed, root } = await open();
		ed.setSelection(["gm2"]);
		await press(root, "ungroup");
		for (const id of ["gm1", "gm2", "gm3"]) expect(el(ed, id).groupId, id).toBeUndefined();
		expect(ed.selIds).toEqual(["gm2"]);
		expect(role(root, "ungroup")).toBeNull();
		ed.undo();
		expect(el(ed, "gm3").groupId).toBe("grp1");
	});

	it("K17 an element that is in no group has no dissolve button", async () => {
		const { ed, root } = await open();
		ed.setSelection(["a1"]);
		expect(role(root, "ungroup")).toBeNull();
	});

	it("K17 dissolving from a member whose text is being edited keeps the edit going", async () => {
		const { ed, root } = await open();
		await dbl(root, "gm1");
		expect(ed.editing).toBe("gm1");
		const text = JSON.stringify(el(ed, "gm1").paras);
		await press(root, "ungroup");
		expect(el(ed, "gm3").groupId).toBeUndefined();
		// the button does not touch the text: nothing is read back and written with defaults filled in
		expect(JSON.stringify(el(ed, "gm1").paras)).toBe(text);
		expect(ed.editing).toBe("gm1");
		expect(ed.selIds).toEqual(["gm1"]);
	});
});

describe("K17 the panel in English", () => {
	it("K17 no Chinese is left in the panel of a selection, nor in the centre and dissolve buttons of a single element", async () => {
		const { ed, root } = await open("en");
		const han = /[㐀-鿿]/;
		const seen: string[] = [];
		const scan = (): void => {
			const props = role(root, "props") as HTMLElement;
			const words = [props.textContent ?? "", ...Array.from(props.querySelectorAll("[title], [placeholder], [aria-label]")).flatMap((n) => [n.getAttribute("title") ?? "", n.getAttribute("aria-label") ?? ""])];
			seen.push(...words.filter((w) => han.test(w)));
		};
		ed.setSelection(three);
		scan();
		await press(root, "group");
		scan();
		ed.setSelection(["gm1"]);
		scan();
		await pick(root, "a1");
		scan();
		await pick(root, "gm1");
		scan();
		expect(seen).toEqual([]);
	});
});
