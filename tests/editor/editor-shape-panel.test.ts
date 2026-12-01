// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { cleanUp, el, enter, openOn, press, role, slide, tab, value } from "./shape-helpers";

// K18: the content tab of a shape, a text box and a line: line width, line style, and the sliders
// behind the yellow dots. (The colour buttons are K29's, the gradient has its own file, the arrow too.)

cleanUp();

describe("K18 line style", () => {
	it("K18 a shape with an outline shows the style list with its current kind, one without shows none", async () => {
		const { root } = await openOn("sp7");
		expect(value(root, "dash-style")).toBe("dash");
		const none = await openOn("sp1");
		expect(role(none.root, "dash-style")).toBeNull();
	});

	it("K18 the list has the six kinds with their names", async () => {
		const { root } = await openOn("sp2");
		const select = role<HTMLSelectElement>(root, "dash-style");
		expect(Array.from(select?.options ?? []).map((o) => [o.value, o.textContent])).toEqual([
			["solid", "實線"], ["sysDot", "點線"], ["dash", "虛線"], ["lgDash", "長虛線"], ["dashDot", "點虛線"], ["lgDashDot", "長點虛"],
		]);
	});

	it("K18 choosing a kind writes it, solid takes it away, each is one undo step", async () => {
		const { ed, root } = await openOn("sp2");
		await enter(root, "dash-style", "lgDash");
		expect(el(ed, "sp2").dash).toBe("lgDash");
		ed.undo();
		expect(el(ed, "sp2").dash).toBeUndefined();
		await enter(root, "dash-style", "dash");
		await enter(root, "dash-style", "solid");
		expect("dash" in el(ed, "sp2")).toBe(false);
	});

	it("K18 the style row appears when an outline colour is given and goes when it is removed, the setting stays in the deck", async () => {
		const { ed, root } = await openOn("sp7");
		await press(root, "line-none");
		expect(el(ed, "sp7").lineColor).toBeNull();
		expect(el(ed, "sp7").dash).toBe("dash");
		expect(role(root, "dash-style")).toBeNull();
		const bare = await openOn("sp1");
		await press(bare.root, "line-color");
		await press(bare.root, "palette-swatch", ["data-color", "E63946"]);
		expect(role(bare.root, "dash-style")).not.toBeNull();
	});

	it("K18 a text box and a shape with text have the same style row", async () => {
		const { ed, root } = await openOn("sp8");
		await enter(root, "dash-style", "dash");
		expect(el(ed, "sp8").dash).toBe("dash");
		const text = await openOn("tx1");
		expect(role(text.root, "dash-style")).toBeNull();
		await press(text.root, "line-color");
		await press(text.root, "palette-swatch", ["data-color", "E63946"]);
		expect(role(text.root, "dash-style")).not.toBeNull();
	});
});

describe("K18 the width and the style of a line", () => {
	it("K18 a line has width and style at all times and a colour without a none button", async () => {
		const { root } = await openOn("ln2");
		expect(value(root, "line-width")).toBe("3");
		expect(value(root, "dash-style")).toBe("sysDot");
		expect(role(root, "line-none")).toBeNull();
		expect(role(root, "fill-color")).toBeNull();
	});

	it("K18 the width is typed in pt and is one undo step", async () => {
		const { ed, root } = await openOn("ln1");
		expect(value(root, "line-width")).toBe("1.5");
		await enter(root, "line-width", "6");
		expect(el(ed, "ln1").linePt).toBe(6);
		await enter(root, "line-width", "3.5");
		expect(el(ed, "ln1").linePt).toBe(3.5);
		ed.undo();
		expect(el(ed, "ln1").linePt).toBe(6);
	});

	it("K18 a width that is not a number or is outside the limits is held to them", async () => {
		const { ed, root } = await openOn("ln1");
		await enter(root, "line-width", "0");
		expect(el(ed, "ln1").linePt).toBe(0.25);
		await enter(root, "line-width", "5000");
		expect(el(ed, "ln1").linePt).toBe(100);
		await enter(root, "line-width", "abc");
		expect(el(ed, "ln1").linePt).toBe(0.25);
	});

	it("K18 a shape does not have the width field", async () => {
		const { root } = await openOn("sp2");
		expect(role(root, "line-width")).toBeNull();
	});

	it("K18 restyling an arrow keeps it an arrow", async () => {
		const { ed, root } = await openOn("ar1");
		await enter(root, "line-width", "4");
		await enter(root, "dash-style", "dash");
		expect(el(ed, "ar1")).toMatchObject({ shape: "arrow", linePt: 4, dash: "dash" });
	});
});

describe("K18 the sliders of the yellow dots", () => {
	const dots = (root: Element): HTMLInputElement[] => Array.from(root.querySelectorAll<HTMLInputElement>('[data-role="adj-slider"]'));

	it("K18 a rounded rectangle has one slider with the range and step the dot has", async () => {
		const { root } = await openOn("sp3");
		const [s, ...more] = dots(root);
		expect(more).toEqual([]);
		expect([s?.min, s?.max, s?.step, s?.value, s?.dataset.index]).toEqual(["0", "50000", "125", "16667", "0"]);
	});

	it("K18 the slider writes the value as it moves and a whole drag is one undo step", async () => {
		const { ed, root } = await openOn("sp3");
		await slide(root, "adj-slider", 25000, [5000, 12500]);
		expect(el(ed, "sp3").adjs).toEqual([25000]);
		ed.undo();
		expect(el(ed, "sp3").adjs).toBeUndefined();
	});

	it("K18 a right arrow has two sliders, set one after the other", async () => {
		const { ed, root } = await openOn("sp4");
		expect(dots(root).map((d) => [d.dataset.index, d.max])).toEqual([["0", "100000"], ["1", "200000"]]);
		const second = dots(root)[1];
		if (!second) throw new Error("no second slider");
		for (const [i, v] of [[1, 20000], [0, 30000]] as const) {
			const f = dots(root)[i];
			if (!f) throw new Error("no slider");
			f.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
			f.value = String(v);
			f.dispatchEvent(new Event("input", { bubbles: true }));
			f.dispatchEvent(new Event("change", { bubbles: true }));
		}
		expect(el(ed, "sp4").adjs).toEqual([30000, 20000]);
	});

	it("K18 a star has one slider, a callout two that go negative, a rectangle none", async () => {
		expect(dots((await openOn("sp5")).root)).toHaveLength(1);
		const callout = dots((await openOn("sp6")).root);
		expect(callout.map((d) => d.min)).toEqual(["-500000", "-500000"]);
		expect(dots((await openOn("sp1")).root)).toHaveLength(0);
	});

	it("K18 a callout takes negative values", async () => {
		const { ed, root } = await openOn("sp6");
		await slide(root, "adj-slider", -250000);
		expect((el(ed, "sp6").adjs as number[])[0]).toBe(-250000);
	});

	it("K18 the slider of a shape with text is in the same place", async () => {
		const { ed, root } = await openOn("sp8");
		await slide(root, "adj-slider", 40000);
		expect(el(ed, "sp8").adjs).toEqual([40000]);
	});

	it("K18 the slider shows the value in percent and follows an undo", async () => {
		const { ed, root } = await openOn("sp3");
		await slide(root, "adj-slider", 25000);
		expect(root.querySelector('[data-role="adj-value"]')?.textContent).toBe("25.0%");
		ed.undo();
		await tab(root, "content");
		expect(value(root, "adj-slider")).toBe("16667");
	});

	it("K18 the sliders are named in English too", async () => {
		const { root } = await openOn("sp4", "en");
		const labels = Array.from(root.querySelectorAll(".dje-prop-row label")).map((l) => l.textContent);
		expect(labels).toEqual(expect.arrayContaining(["Shaft width", "Arrow"]));
	});
});
