// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { openChart } from "../../src/editor/chart-modal";
import { open, type Field } from "./typed-field-helpers";

/* K47: a field that is left with Tab may bring rows into the panel or take some away. The panel is then built again,
 * and the field the focus went to has to have it afterwards: with the focus on nothing, the next Backspace deletes
 * the selected element. */

/** Tab: `change` in the field, then the focus goes to `to`. */
const tabTo = (n: Field, to: HTMLElement) => {
	n.dispatchEvent(new Event("change", { bubbles: true }));
	to.focus();
};
const focused = () => (document.activeElement as HTMLElement | null)?.dataset.role;

describe("K47 leaving a field with Tab", () => {
	it("K47 a link that brings a row leaves the focus where Tab put it", async () => {
		const o = await open(["s1"], "effects");
		const link = o.find("object-link");
		o.type(link, "https://example.com/a");
		tabTo(link, o.find("shadow-toggle"));
		await o.settle();
		expect(o.find("object-link-tip")).not.toBeNull();
		expect(focused()).toBe("shadow-toggle");
		expect(document.activeElement?.isConnected).toBe(true);
		expect(o.key("Backspace")).toBe(false);
		expect(o.all().map((e) => e.id)).toEqual(["t1", "t2", "tb", "s1", "u1"]);
	});

	it("K47 the control Tab goes to is still there when the browser moves the focus, after the change", async () => {
		const o = await open(["s1"], "effects");
		const link = o.find("object-link");
		const next = o.find("shadow-toggle");
		o.type(link, "https://example.com/a");
		link.dispatchEvent(new Event("change", { bubbles: true }));
		/* What the browser runs between the two: promises, no timers. */
		for (let i = 0; i < 50; i++) await Promise.resolve();
		expect(next.isConnected).toBe(true);
	});

	it("K47 a number box that Tab selected is selected again when the panel is built again", async () => {
		const o = await open(["s1"], "layout");
		const y = o.find("pos-y");
		y.focus();
		document.getSelection()?.selectAllChildren(o.root);
		const select = vi.spyOn(HTMLInputElement.prototype, "select");
		o.ed.propsState.key = "";
		o.ed.setSelection(["s1"]);
		expect([y.isConnected, select.mock.contexts]).toEqual([false, [o.find("pos-y")]]);
		select.mockRestore();
	});

	it("K47 a link that is cleared takes its row, and the focus goes to the control after it", async () => {
		const o = await open(["s1"], "effects");
		await (o.type(o.find("object-link"), "https://example.com/a"), o.leave(o.find("object-link")));
		const link = o.find("object-link");
		o.type(link, "");
		tabTo(link, o.find("object-link-tip"));
		await o.settle();
		expect(o.find("object-link-tip")).toBeNull();
		expect(focused()).toBe("shadow-toggle");
	});

	it("K47 a field typed into meanwhile is not replaced under the typing", async () => {
		const o = await open(["s1"], "effects");
		await (o.type(o.find("object-link"), "https://example.com/a"), o.leave(o.find("object-link")));
		const link = o.find("object-link");
		const tip = o.find("object-link-tip");
		o.type(link, "https://example.com/b?x");
		tabTo(link, tip);
		o.type(tip, "Item");
		o.ed.propsState.key = "";
		await o.settle();
		expect([document.activeElement === tip, tip.value]).toEqual([true, "Item"]);
		await o.leave(tip);
		expect(o.el("s1").link).toEqual({ url: "https://example.com/b?x", tooltip: "Item" });
	});

	it("K47 Enter in a link that brings a row keeps the focus in the link", async () => {
		const o = await open(["s1"], "effects");
		const link = o.find("object-link");
		o.type(link, "https://example.com/a");
		link.dispatchEvent(new Event("change", { bubbles: true }));
		await o.settle();
		expect(o.find("object-link-tip")).not.toBeNull();
		expect([focused(), document.activeElement?.isConnected]).toEqual(["object-link", true]);
	});

	it("K47 Backspace and Delete on a button of the panel do not delete the element", async () => {
		const o = await open(["s1"], "layout");
		o.find("rotate-90").focus();
		expect([o.key("Backspace"), o.key("Delete")]).toEqual([false, false]);
		expect(o.all().map((e) => e.id)).toEqual(["t1", "t2", "tb", "s1", "u1"]);
	});

	it("K47 Backspace and Delete on a button of the chart window do not delete the chart", async () => {
		const o = await open();
		o.ed.page().elements.push({ id: "ch", type: "chart", x: 0, y: 0, w: 300, h: 200, option: { series: [{ type: "bar", data: [1, 2] }] } });
		o.ed.setSelection(["ch"]);
		openChart(o.ed, { id: "ch" });
		o.find("chart-ok").focus();
		expect(focused()).toBe("chart-ok");
		expect([o.key("Backspace"), o.key("Delete")]).toEqual([false, false]);
		expect(o.el("ch")).toBeDefined();
	});

	it("K47 another element's panel does not take the focus", async () => {
		const o = await open(["t1"], "layout");
		o.find("pos-x").focus();
		o.ed.setSelection(["tb"]);
		await o.settle();
		expect(focused()).toBeUndefined();
	});
});
