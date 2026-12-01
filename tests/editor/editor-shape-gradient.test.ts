// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { check, cleanUp, el, enter, grad, openOn, press, role, tick, value } from "./shape-helpers";

// K18: the gradient rows of the content tab: the switch, linear or radial, the angle, 2 to 6 stops.

cleanUp();

const stopRows = (root: Element): string[] => Array.from(root.querySelectorAll<HTMLElement>('[data-role="grad-stop-color"]')).map((n) => n.dataset.index ?? "");
const positions = (ed: Parameters<typeof grad>[0], id: string): number[] => grad(ed, id).stops.map((s) => s.pos);

describe("K18 the gradient switch", () => {
	it("K18 on gives a linear gradient from the fill to white, off takes it away and keeps the fill", async () => {
		const { ed, root } = await openOn("sp1");
		expect(role<HTMLInputElement>(root, "grad-toggle")?.checked).toBe(false);
		expect(role(root, "grad-type")).toBeNull();
		await check(root, "grad-toggle", true);
		expect(grad(ed, "sp1")).toEqual({ type: "linear", angle: 90, stops: [{ pos: 0, color: "4D9DE0" }, { pos: 100, color: "FFFFFF" }] });
		expect(role<HTMLInputElement>(root, "grad-toggle")?.checked).toBe(true);
		await check(root, "grad-toggle", false);
		expect("grad" in el(ed, "sp1")).toBe(false);
		expect(el(ed, "sp1").fill).toBe("4D9DE0");
	});

	it("K18 a shape with no fill starts from the default blue", async () => {
		const { ed, root } = await openOn("sp1");
		await press(root, "fill-none");
		await check(root, "grad-toggle", true);
		expect(grad(ed, "sp1").stops[0]?.color).toBe("4D9DE0");
	});

	it("K18 off and on again starts over from the default gradient, one step each", async () => {
		const { ed, root } = await openOn("sg1");
		await check(root, "grad-toggle", false);
		await check(root, "grad-toggle", true);
		expect(grad(ed, "sg1").stops.map((s) => s.pos)).toEqual([0, 100]);
		expect(grad(ed, "sg1").stops[1]?.color).toBe("FFFFFF");
		ed.undo();
		expect("grad" in el(ed, "sg1")).toBe(false);
	});

	it("K18 a text box and a shape with text have the same gradient controls", async () => {
		const { ed, root } = await openOn("sp8");
		await check(root, "grad-toggle", true);
		expect(grad(ed, "sp8").stops[0]?.color).toBe("F4A261");
		const text = await openOn("tx1");
		expect(role(text.root, "grad-toggle")).not.toBeNull();
	});

	it("K18 a line has no gradient", async () => {
		const { root } = await openOn("ln1");
		expect(role(root, "grad-toggle")).toBeNull();
	});
});

describe("K18 the type and the angle", () => {
	it("K18 two buttons, the angle field only for a linear gradient", async () => {
		const { root } = await openOn("sg1");
		expect(role(root, "grad-type", ["data-type", "linear"])?.classList.contains("dje-on")).toBe(true);
		expect(value(root, "grad-angle")).toBe("90");
		await press(root, "grad-type", ["data-type", "radial"]);
		expect(role(root, "grad-angle")).toBeNull();
		expect(role(root, "grad-type", ["data-type", "radial"])?.classList.contains("dje-on")).toBe(true);
	});

	it("K18 linear to radial and back keeps the stops", async () => {
		const { ed, root } = await openOn("sg1");
		await press(root, "grad-type", ["data-type", "radial"]);
		expect(grad(ed, "sg1").type).toBe("radial");
		await press(root, "grad-type", ["data-type", "linear"]);
		expect(grad(ed, "sg1").type).toBe("linear");
		expect(grad(ed, "sg1").stops).toHaveLength(2);
	});

	it("K18 the angle is held to 0..359 and is one undo step", async () => {
		const { ed, root } = await openOn("sg1");
		await enter(root, "grad-angle", "45");
		expect(grad(ed, "sg1").angle).toBe(45);
		await enter(root, "grad-angle", "400");
		expect(grad(ed, "sg1").angle).toBe(359);
		await enter(root, "grad-angle", "-20");
		expect(grad(ed, "sg1").angle).toBe(0);
		ed.undo();
		expect(grad(ed, "sg1").angle).toBe(359);
	});
});

/** Types into the position field of stop `i` and enters it. */
async function typePos(root: Element, i: number, v: string): Promise<void> {
	const f = role<HTMLInputElement>(root, "grad-stop-pos", ["data-index", String(i)]);
	if (!f) throw new Error(`no position field ${String(i)}`);
	f.value = v;
	f.dispatchEvent(new Event("change", { bubbles: true }));
	await tick();
}

describe("K18 the stops", () => {
	it("K18 each stop has a colour, a position and a delete button once there are more than two", async () => {
		const { root } = await openOn("sg2");
		expect(stopRows(root)).toEqual(["0", "1", "2"]);
		expect(Array.from(root.querySelectorAll<HTMLInputElement>('[data-role="grad-stop-pos"]')).map((n) => n.value)).toEqual(["0", "50", "100"]);
		expect(root.querySelectorAll('[data-role="grad-stop-delete"]')).toHaveLength(3);
		const two = await openOn("sg1");
		expect(two.root.querySelectorAll('[data-role="grad-stop-delete"]')).toHaveLength(0);
	});

	it("K18 a position is typed in percent and is one undo step", async () => {
		const { ed, root } = await openOn("sg1");
		await typePos(root, 1, "70");
		expect(positions(ed, "sg1")).toEqual([0, 70]);
		ed.undo();
		expect(positions(ed, "sg1")).toEqual([0, 100]);
	});

	it("K18 a stop moved past its neighbours puts the stops in order and the fields follow", async () => {
		const { ed, root } = await openOn("sg3");
		await typePos(root, 0, "50");
		expect(positions(ed, "sg3")).toEqual([20, 40, 50, 60, 80, 100]);
		expect(Array.from(root.querySelectorAll<HTMLInputElement>('[data-role="grad-stop-pos"]')).map((n) => n.value)).toEqual(["20", "40", "50", "60", "80", "100"]);
	});

	it("K18 a position above 100 is held at 100 and one below 0 at 0", async () => {
		const { ed, root } = await openOn("sg3");
		await typePos(root, 2, "150");
		await typePos(root, 4, "-5");
		expect(positions(ed, "sg3")).toEqual([0, 0, 20, 60, 80, 100]);
	});

	it("K18 adding a stop puts it in the middle of the widest gap with the colour after it", async () => {
		const { ed, root } = await openOn("sg1");
		await press(root, "grad-stop-add");
		expect(grad(ed, "sg1").stops).toEqual([{ pos: 0, color: "1F3A5F" }, { pos: 50, color: "E63946" }, { pos: 100, color: "E63946" }]);
		expect(stopRows(root)).toEqual(["0", "1", "2"]);
		ed.undo();
		expect(positions(ed, "sg1")).toEqual([0, 100]);
	});

	it("K18 with three stops the first widest gap is taken", async () => {
		const { ed, root } = await openOn("sg2");
		await press(root, "grad-stop-add");
		expect(positions(ed, "sg2")).toEqual([0, 25, 50, 100]);
	});

	it("K18 stops can be added up to six, then the add button is gone", async () => {
		const { ed, root } = await openOn("sg1");
		for (let i = 0; i < 4; i++) await press(root, "grad-stop-add");
		expect(grad(ed, "sg1").stops).toHaveLength(6);
		expect(role(root, "grad-stop-add")).toBeNull();
	});

	it("K18 a stop is deleted with its button, down to two", async () => {
		const { ed, root } = await openOn("sg2");
		await press(root, "grad-stop-delete", ["data-index", "1"]);
		expect(positions(ed, "sg2")).toEqual([0, 100]);
		expect(root.querySelectorAll('[data-role="grad-stop-delete"]')).toHaveLength(0);
	});

	it("K18 the first and the last of six stops are deleted one after the other, and one can be added again", async () => {
		const { ed, root } = await openOn("sg3");
		await press(root, "grad-stop-delete", ["data-index", "0"]);
		await press(root, "grad-stop-delete", ["data-index", "4"]);
		expect(positions(ed, "sg3")).toEqual([20, 40, 60, 80]);
		await press(root, "grad-stop-delete", ["data-index", "2"]);
		await press(root, "grad-stop-add");
		expect(positions(ed, "sg3")).toEqual([20, 40, 60, 80]);
	});

	it("K18 the gradient controls are named in English too", async () => {
		const { root } = await openOn("sg2", "en");
		const labels = Array.from(root.querySelectorAll(".dje-prop-row label, .dje-prop-check")).map((l) => l.textContent);
		expect(labels).toEqual(expect.arrayContaining(["Gradient fill", "Stop 1", "Stop 3"]));
		expect(role(root, "grad-type", ["data-type", "radial"])?.textContent).toBe("Radial");
		expect(role(root, "grad-stop-add")?.textContent).toBe("＋ Add stop");
	});
});
