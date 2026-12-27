// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { enterTyped, typedUnfinished } from "../../src/editor/index";
import { at, cell, chart, click, closeAll, openData, openDeck, optionOf, press, put, role, series, settle, shown, steps, tab, tick, typeIn } from "./chart-data-helpers";
import { isOpen } from "./chart-helpers";

/* C03: typing in the data table: what is taken, what is never lost, and the keys. */
afterEach(closeAll);

const data = (h: Parameters<typeof series>[0], id = "c2") => series(h, id).map((s) => s.data);

describe("C03 what is typed", () => {
	it("C03 numbers as people write them are taken and shown plainly", async () => {
		const h = await openDeck();
		await openData(h, "c2");
		await put(h, 1, 1, "1,234");
		await put(h, 2, 1, "５６");
		await put(h, 3, 1, "12%");
		expect([data(h)[0], cell(h, 1, 1).value, cell(h, 2, 1).value, cell(h, 3, 1).value]).toEqual([[1234, 56, 12], "1234", "56", "12"]);
		expect(h.notices).toEqual([]);
	});

	it("C03 an emptied number is an empty point", async () => {
		const h = await openDeck();
		await openData(h, "c2");
		await put(h, 2, 1, "");
		expect([data(h)[0], cell(h, 2, 1).value]).toEqual([[1, null, 3], ""]);
	});

	it("C03 what is no number is not written: it says so and the old number is back", async () => {
		const h = await openDeck();
		await openData(h, "c2");
		await put(h, 2, 1, "abc");
		expect([data(h)[0], cell(h, 2, 1).value, h.notices, h.ed.history.canUndo()]).toEqual([[1, 2, 3], "2", ["「abc」不是數字，沒有寫入"], false]);
	});

	it("C03 the same number written another way leaves no undo step", async () => {
		const h = await openDeck();
		await openData(h, "c2");
		await put(h, 2, 1, "2.0");
		expect([cell(h, 2, 1).value, h.ed.history.canUndo()]).toEqual(["2", false]);
	});

	it("C03 text in a category is only text", async () => {
		const h = await openDeck();
		await openData(h, "c2");
		await put(h, 1, 0, "<img src=x onerror=alert(1)>");
		expect(cell(h, 1, 0).value).toBe("<img src=x onerror=alert(1)>");
		expect(role(h.root, "chart-data")?.querySelector("img")).toBeNull();
	});
});

describe("C03 typing that was not left is never lost", () => {
	it("C03 going to another page of the window, closing it, or pressing OK writes it first", async () => {
		for (const leave of [
			(h: Parameters<typeof series>[0]) => click(role(h.root, "chart-tab", ["data-tab", "vis"])),
			(h: Parameters<typeof series>[0]) => click(role(h.root, "chart-tab", ["data-tab", "json"])),
			(h: Parameters<typeof series>[0]) => click(role(h.root, "chart-close")),
			(h: Parameters<typeof series>[0]) => click(role(h.root, "chart-ok")),
			(h: Parameters<typeof series>[0]) => h.ed.setSelection([]),
			(h: Parameters<typeof series>[0]) => h.ed.openPage("p2"),
		]) {
			const h = await openDeck();
			await openData(h, "c2");
			typeIn(h, 1, 1, "42");
			leave(h);
			await settle(h);
			expect(data(h)[0], String(leave)).toEqual([42, 2, 3]);
			expect(steps(h)).toBe(1);
			closeAll();
		}
	});

	it("C03 saving writes it and leaves the box as it is; what is typed on is the same step", async () => {
		const h = await openDeck();
		await openData(h, "c2");
		typeIn(h, 1, 1, "4");
		enterTyped(h.ed);
		await settle(h);
		expect([data(h)[0], at(h)]).toEqual([[4, 2, 3], "1,1"]);
		typeIn(h, 1, 1, "42");
		const n = cell(h, 1, 1);
		n.dispatchEvent(new Event("change", { bubbles: true }));
		n.blur();
		await settle(h);
		expect([data(h)[0], steps(h), data(h)[0]]).toEqual([[42, 2, 3], 1, [1, 2, 3]]);
	});

	it("C03 saving half a number neither writes it nor nags; it stays in the box and counts as unsaved", async () => {
		const h = await openDeck();
		await openData(h, "c2");
		const n = typeIn(h, 1, 1, "1e");
		enterTyped(h.ed);
		await settle(h);
		expect([data(h)[0], n.value, h.notices, typedUnfinished(h.ed)]).toEqual([[1, 2, 3], "1e", [], true]);
	});

	it("C03 a draw meanwhile does not touch the box typed in", async () => {
		const h = await openDeck();
		await openData(h, "c2");
		const n = typeIn(h, 1, 1, "4");
		await h.ed.render();
		expect([n.isConnected, n.value]).toEqual([true, "4"]);
	});

	it("C03 undo pressed on the toolbar takes the typing back, not the step before it", async () => {
		const h = await openDeck();
		await openData(h, "c2");
		await put(h, 1, 1, "8");
		typeIn(h, 2, 1, "9");
		h.ed.undo();
		await settle(h);
		expect(shown(h)[1]?.[1]).toBe("8");
		expect(shown(h)[2]?.[1]).toBe("2");
	});
});

describe("C03 the keys", () => {
	it("C03 Enter goes down, Shift+Enter up, and what was typed is written", async () => {
		const h = await openDeck();
		await openData(h, "c2");
		typeIn(h, 1, 1, "11");
		press(h, "Enter");
		expect(at(h)).toBe("2,1");
		press(h, "Enter", { shiftKey: true });
		await settle(h);
		expect([at(h), data(h)[0]]).toEqual(["1,1", [11, 2, 3]]);
	});

	it("C03 Enter in the last row writes and stays", async () => {
		const h = await openDeck();
		await openData(h, "c2");
		typeIn(h, 3, 1, "30");
		press(h, "Enter");
		await settle(h);
		expect([at(h), data(h)[0], isOpen(h)]).toEqual(["3,1", [1, 2, 30], true]);
	});

	it("C03 Tab goes right and on to the next row, Shift+Tab back; at the ends it leaves the table", async () => {
		const h = await openDeck();
		await openData(h, "c2");
		cell(h, 1, 1).focus();
		press(h, "Tab");
		press(h, "Tab");
		expect(at(h)).toBe("2,0");
		press(h, "Tab", { shiftKey: true });
		expect(at(h)).toBe("1,2");
		cell(h, 3, 2).focus();
		expect(press(h, "Tab").defaultPrevented).toBe(false);
		cell(h, 0, 0).focus();
		expect(press(h, "Tab", { shiftKey: true }).defaultPrevented).toBe(false);
	});

	it("C03 the arrows go up and down, and sideways only where the caret cannot go on", async () => {
		const h = await openDeck();
		await openData(h, "c2");
		await put(h, 1, 1, "123");
		cell(h, 1, 1).focus();
		press(h, "ArrowDown");
		press(h, "ArrowUp");
		press(h, "ArrowRight");
		expect(at(h)).toBe("1,2");
		press(h, "ArrowLeft");
		expect(at(h)).toBe("1,1");
		const n = cell(h, 1, 1);
		n.setSelectionRange(1, 1);
		expect([press(h, "ArrowRight").defaultPrevented, press(h, "ArrowLeft").defaultPrevented, at(h)]).toEqual([false, false, "1,1"]);
		n.setSelectionRange(3, 3);
		press(h, "ArrowRight");
		expect(at(h)).toBe("1,2");
		press(h, "ArrowUp");
		press(h, "ArrowUp");
		expect(at(h)).toBe("0,2");
	});

	it("C03 a cell that is reached has all its text selected, ready to be typed over", async () => {
		const h = await openDeck();
		await openData(h, "c2");
		cell(h, 0, 1).focus();
		press(h, "ArrowDown");
		press(h, "ArrowLeft");
		const n = cell(h, 1, 0);
		expect([n.selectionStart, n.selectionEnd]).toEqual([0, 1]);
	});

	it("C03 Escape writes what was typed and leaves the cell; the window stays until the next one", async () => {
		const h = await openDeck();
		await openData(h, "c2");
		typeIn(h, 1, 1, "42");
		press(h, "Escape");
		await settle(h);
		expect([isOpen(h), data(h)[0], at(h)]).toEqual([true, [42, 2, 3], "chart-tab"]);
		press(h, "Escape");
		expect(isOpen(h)).toBe(false);
	});

	it("C03 keys of an input method are its own", async () => {
		const h = await openDeck();
		await openData(h, "c2");
		const n = cell(h, 1, 0);
		n.focus();
		n.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
		n.value = "ㄅ";
		n.dispatchEvent(new InputEvent("input", { bubbles: true }));
		for (const key of ["Enter", "Tab", "ArrowDown", "ArrowRight", "Escape"]) expect(press(h, key, { isComposing: true }).defaultPrevented, key).toBe(false);
		expect([at(h), isOpen(h), n.value]).toEqual(["1,0", true, "ㄅ"]);
	});

	it("C03 undo in a cell belongs to the typing while there is some, else to the slide", async () => {
		const h = await openDeck();
		await openData(h, "c2");
		await put(h, 1, 1, "9");
		typeIn(h, 1, 2, "8");
		expect(press(h, "z", { metaKey: true }).defaultPrevented).toBe(false);
		press(h, "Enter");
		await settle(h);
		press(h, "z", { metaKey: true });
		press(h, "z", { metaKey: true });
		await settle(h);
		expect(data(h)).toEqual([[1, 2, 3], [3, 2, 1]]);
	});

	it("C03 Backspace and Delete in a cell do not reach the slide", async () => {
		const h = await openDeck();
		await openData(h, "c2");
		cell(h, 1, 1).focus();
		for (const key of ["Backspace", "Delete", "ArrowLeft"]) press(h, key);
		await tick();
		expect(optionOf(h, "c2")).toBeTruthy();
	});

	it("C03 a press on a cell selects its text; a second one sets the caret", async () => {
		const h = await openDeck();
		await openData(h, "c2");
		const press1 = new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 });
		cell(h, 1, 0).dispatchEvent(press1);
		expect([press1.defaultPrevented, at(h), cell(h, 1, 0).selectionEnd]).toEqual([true, "1,0", 1]);
		const press2 = new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 });
		cell(h, 1, 0).dispatchEvent(press2);
		expect(press2.defaultPrevented).toBe(false);
	});

	it("C03 the cell of a chart that lost its row meanwhile writes nothing", async () => {
		const h = await openDeck([chart("two", { xAxis: { type: "category", data: ["a", "b"] }, yAxis: {}, series: [{ type: "bar", data: [1, 2] }] })]);
		await openData(h, "two");
		typeIn(h, 2, 1, "5");
		(optionOf(h, "two").xAxis as { data: unknown[] }).data.pop();
		(series(h, "two")[0]?.data as unknown[]).pop();
		cell(h, 2, 1).dispatchEvent(new Event("change", { bubbles: true }));
		await settle(h);
		expect(data(h, "two")).toEqual([[1]]);
		await tab(h, "vis");
	});
});
