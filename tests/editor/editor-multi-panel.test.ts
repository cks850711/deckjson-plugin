// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { check, cleanUp, dims, el, enter, open, pick, pos, press, role, value } from "./multi-helpers";

cleanUp();

const three = ["a1", "a2", "a3"];
const ROLES = ["dim-unit", "pos-x", "pos-y", "size-w", "size-h", "ratio-lock", "font-sync", "align-page-h", "align-page-v", "group-scale", "distribute-h", "distribute-v", "group"];

describe("K17 the panel of a selection of several elements", () => {
	it("K17 two or more selected elements get one page without a tab bar, with every control of the selection", async () => {
		const { ed, root } = await open();
		ed.setSelection(three);
		expect(role(root, "prop-tab")).toBeNull();
		for (const r of ROLES) expect(role(root, r), r).not.toBeNull();
		for (const a of ["left", "center", "right"]) expect(role(root, "align-h", ["data-align", a]), a).not.toBeNull();
		for (const a of ["top", "middle", "bottom"]) expect(role(root, "align-v", ["data-align", a]), a).not.toBeNull();
		ed.setSelection(["a1"]);
		expect(role(root, "align-h")).toBeNull();
		expect(role(root, "group-scale")).toBeNull();
	});

	it("K17 the position and size fields show the bounding box of the selection", async () => {
		const { ed, root } = await open();
		ed.setSelection(three);
		expect(dims(root)).toEqual(["100", "100", "600", "210"]);
	});

	it("K17 a selected group shows the box of the whole group", async () => {
		const { root } = await open();
		await pick(root, "gm2");
		expect(dims(root)).toEqual(["100", "560", "500", "60"]);
		expect(role(root, "ungroup")).not.toBeNull();
	});

	it("K17 the fields follow the unit: points to one decimal, centimetres to two", async () => {
		const { ed, root } = await open();
		ed.setSelection(three);
		await press(root, "dim-unit", ["data-unit", "pt"]);
		expect(dims(root)).toEqual(["75.0", "75.0", "450.0", "157.5"]);
		await press(root, "dim-unit", ["data-unit", "cm"]);
		expect(dims(root)).toEqual(["2.65", "2.65", "15.88", "5.56"]);
	});
});

describe("K17 typing the position and size of the selection", () => {
	it("K17 typing X moves the whole selection, keeps the distances, and is one undo step", async () => {
		const { ed, root } = await open();
		ed.setSelection(three);
		await enter(root, "pos-x", "150");
		expect(pos(ed, ...three)).toEqual({ a1: [150, 100], a2: [350, 220], a3: [670, 140] });
		expect(dims(root)[0]).toBe("150");
		ed.undo();
		expect(pos(ed, ...three)).toEqual({ a1: [100, 100], a2: [300, 220], a3: [620, 140] });
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K17 typing Y moves the whole selection up or down", async () => {
		const { ed, root } = await open();
		ed.setSelection(three);
		await enter(root, "pos-y", "40");
		expect(pos(ed, ...three)).toEqual({ a1: [100, 40], a2: [300, 160], a3: [620, 80] });
	});

	it("K17 typing in points moves by the value converted to pixels", async () => {
		const { ed, root } = await open();
		ed.setSelection(three);
		await press(root, "dim-unit", ["data-unit", "pt"]);
		await enter(root, "pos-x", "75");
		expect(pos(ed, ...three).a1).toEqual([100, 100]);
		await enter(root, "pos-x", "90");
		expect(pos(ed, ...three).a1).toEqual([120, 100]);
	});

	it("K17 typing a width scales every element from the top-left corner of the box", async () => {
		const { ed, root } = await open();
		ed.setSelection(three);
		await enter(root, "size-w", "300");
		expect(el(ed, "a1")).toMatchObject({ x: 100, w: 50, h: 60 });
		expect(el(ed, "a2")).toMatchObject({ x: 200, w: 80, h: 90 });
		expect(el(ed, "a3")).toMatchObject({ x: 360, w: 40 });
		expect(dims(root)).toEqual(["100", "100", "300", "210"]);
		ed.undo();
		expect(el(ed, "a3")).toMatchObject({ x: 620, w: 80 });
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K17 typing a height scales every element from the top-left corner of the box", async () => {
		const { ed, root } = await open();
		ed.setSelection(three);
		await enter(root, "size-h", "420");
		expect(el(ed, "a1")).toMatchObject({ y: 100, w: 100, h: 120 });
		expect(el(ed, "a3")).toMatchObject({ y: 180, h: 240 });
	});

	it("K17 with the ratio lock a width scales the height in proportion, and a height the width", async () => {
		const { ed, root } = await open();
		ed.setSelection(three);
		await check(root, "ratio-lock", true);
		await enter(root, "size-w", "300");
		expect(el(ed, "a1")).toMatchObject({ w: 50, h: 30 });
		expect(el(ed, "a2")).toMatchObject({ y: 160, h: 45 });
		ed.undo();
		await enter(root, "size-h", "105");
		expect(el(ed, "a1")).toMatchObject({ w: 50, h: 30 });
	});

	it("K17 font sync scales text and table text with the box; without it the text stays", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t1", "a6"]);
		await enter(root, "size-w", "922");
		expect(JSON.stringify(el(ed, "t1").paras)).toContain('"sizePt":18');
		ed.undo();
		await check(root, "font-sync", true);
		await enter(root, "size-w", "922");
		expect(JSON.stringify(el(ed, "t1").paras)).toContain('"sizePt":25.5');
	});

	it("K17 a width that is not above zero changes nothing and leaves no undo step", async () => {
		const { ed, root } = await open();
		ed.setSelection(three);
		await enter(root, "size-w", "0");
		await enter(root, "size-w", "-20");
		await enter(root, "size-w", "abc");
		expect(el(ed, "a3")).toMatchObject({ x: 620, w: 80 });
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K17 the settings of the panel are shared with a single element's: the lock stays when one is selected", async () => {
		const { ed, root } = await open();
		ed.setSelection(three);
		await check(root, "ratio-lock", true);
		await pick(root, "t1");
		expect(ed.propsState.ratioLock).toBe(true);
		expect(value(root, "pos-x")).toBe("150");
	});
});

describe("K17 scaling the whole selection by a percentage", () => {
	it("K17 a percentage scales about the centre of the box and takes the fonts along", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t1", "a6"]);
		await enter(root, "group-scale", "50");
		// box 150..611 by 380..441, centre (380.5, 410.5)
		expect(el(ed, "t1")).toMatchObject({ x: 265, y: 395, w: 100, h: 20 });
		expect(JSON.stringify(el(ed, "t1").paras)).toContain('"sizePt":9');
	});

	it("K17 after scaling the field is back at 100 and the position and size fields show the new box (the reference leaves them stale)", async () => {
		const { ed, root } = await open();
		ed.setSelection(three);
		await enter(root, "group-scale", "50");
		expect(value(root, "group-scale")).toBe("100");
		expect(el(ed, "a1")).toMatchObject({ x: 250, w: 50, h: 30 });
		expect(dims(root)).toEqual(["250", "153", "300", "105"]);
		ed.undo();
		expect(el(ed, "a1")).toMatchObject({ x: 100, w: 100 });
	});

	it("K17 a percentage that is not above zero changes nothing and leaves no undo step", async () => {
		const { ed, root } = await open();
		ed.setSelection(three);
		await enter(root, "group-scale", "0");
		await enter(root, "group-scale", "");
		expect(el(ed, "a1")).toMatchObject({ x: 100, w: 100 });
		expect(ed.history.canUndo()).toBe(false);
	});
});
