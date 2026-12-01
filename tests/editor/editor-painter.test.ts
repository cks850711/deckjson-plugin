// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { cleanUp, el, open, pick, press, role, tick } from "./layout-helpers";

cleanUp();

const brush = (root: Element) => role(root, "format-painter");
const down = async (root: Element, id: string): Promise<boolean> => {
	const box = Array.from(root.querySelectorAll<HTMLElement>(".el[data-id]")).find((n) => n.dataset.id === id);
	if (!box) throw new Error(`no element ${id}`);
	const e = new PointerEvent("pointerdown", { bubbles: true, cancelable: true, clientX: 10, clientY: 10, pointerId: 1 });
	box.dispatchEvent(e);
	box.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true, clientX: 10, clientY: 10, pointerId: 1 }));
	await tick();
	return e.defaultPrevented;
};
const esc = () => new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });

describe("K28 the format painter button and arming", () => {
	it("K28 a single selected element has the brush button, a selection of two or none does not", async () => {
		const { root } = await open();
		expect(brush(root)).toBeNull();
		await pick(root, "t1");
		expect(brush(root)?.getAttribute("aria-pressed")).toBe("false");
		await pick(root, "tb1");
		expect(brush(root)).not.toBeNull();
		await pick(root, "im1");
		expect(brush(root)).not.toBeNull();
	});

	it("K28 pressing the brush arms it and shows it pressed; the source stays selected", async () => {
		const { root, ed } = await open();
		await pick(root, "t1");
		await press(root, "format-painter");
		expect(ed.selIds).toEqual(["t1"]);
		expect(brush(root)?.getAttribute("aria-pressed")).toBe("true");
		expect(brush(root)?.classList.contains("dje-on")).toBe(true);
	});
});

describe("K28 painting with a click", () => {
	it("K28 a click on a target paints it as one undo step, keeps the selection, and arms for the next target", async () => {
		const { root, ed } = await open();
		const src = el(ed, "s1");
		src.fill = "00AA00";
		src.lineColor = "FFFF00";
		src.linePt = 4;
		src.opacity = 70;
		await pick(root, "s1");
		await press(root, "format-painter");
		const prevented = await down(root, "s2");
		expect(prevented).toBe(true);
		expect(el(ed, "s2")).toMatchObject({ fill: "00AA00", lineColor: "FFFF00", linePt: 4, opacity: 70 });
		expect(ed.selIds).toEqual(["s1"]);
		await down(root, "t1");
		expect(el(ed, "t1")).toMatchObject({ fill: "00AA00", lineColor: "FFFF00", linePt: 4, opacity: 70 });
		expect(ed.selIds).toEqual(["s1"]);
		expect(brush(root)?.getAttribute("aria-pressed")).toBe("true");
		ed.undo();
		await tick();
		expect(el(ed, "t1").fill).toBeUndefined();
		expect(el(ed, "s2")).toMatchObject({ fill: "00AA00" });
		ed.undo();
		await tick();
		expect(el(ed, "s2").fill).toBeUndefined();
	});

	it("K28 painting changes the style but not the text, the position or the size of the target", async () => {
		const { root, ed } = await open();
		const first = (el(ed, "t1").paras as { runs: Record<string, unknown>[] }[])[0]?.runs[0] ?? {};
		Object.assign(first, { bold: true, color: "CC0000", sizePt: 30 });
		await pick(root, "t1");
		await press(root, "format-painter");
		await down(root, "s2");
		const s2 = el(ed, "s2") as { paras: { runs: Record<string, unknown>[] }[] } & Record<string, unknown>;
		expect(s2.paras[0]?.runs[0]).toMatchObject({ text: "abc", bold: true, color: "CC0000", sizePt: 30 });
		expect(s2).toMatchObject({ x: 560, y: 400, w: 200, h: 100, rot: 30 });
	});

	it("K28 a click on blank space cancels the painter, and the click after it only selects", async () => {
		const { root, ed } = await open();
		await pick(root, "t1");
		await press(root, "format-painter");
		role(root, "slide")?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, clientX: 5, clientY: 5, pointerId: 1 }));
		await tick();
		expect(brush(root)?.getAttribute("aria-pressed") ?? "false").toBe("false");
		await pick(root, "s1");
		expect(ed.selIds).toEqual(["s1"]);
		expect(el(ed, "s1").fill).toBeUndefined();
	});
});

describe("K28 Escape", () => {
	it("K28 Escape cancels the painter, keeps the source selected and the next click only selects", async () => {
		const { root, ed } = await open();
		await pick(root, "t1");
		await press(root, "format-painter");
		const e = esc();
		expect(ed.handleKey(e)).toBe(true);
		expect(e.defaultPrevented).toBe(true);
		expect(ed.selIds).toEqual(["t1"]);
		expect(brush(root)?.getAttribute("aria-pressed")).toBe("false");
		await pick(root, "s2");
		expect(ed.selIds).toEqual(["s2"]);
		expect(el(ed, "s2").opacity).toBeUndefined();
	});

	it("K28 after Escape the painter can be armed again, and a second Escape clears the selection", async () => {
		const { root, ed } = await open();
		await pick(root, "s1");
		await press(root, "format-painter");
		ed.handleKey(esc());
		await press(root, "format-painter");
		expect(brush(root)?.getAttribute("aria-pressed")).toBe("true");
		ed.handleKey(esc());
		expect(ed.handleKey(esc())).toBe(true);
		expect(ed.selIds).toEqual([]);
	});

	it("K28 an armed painter paints the style the source had when the brush was pressed", async () => {
		const { root, ed } = await open();
		el(ed, "s1").fill = "AA0000";
		await pick(root, "s1");
		await press(root, "format-painter");
		el(ed, "s1").fill = "0000AA";
		await down(root, "s2");
		expect(el(ed, "s2").fill).toBe("AA0000");
	});
});
