// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";
import { boxOf, deck, dbl, runs, tick } from "./format-helpers";

// K04: two editors side by side in one document (two Obsidian tabs). A press on the other tab's
// canvas ends the text edit in this one and does not let later typing reach it.

const opened: EditorInstance[] = [];
afterEach(() => {
	for (const ed of opened.splice(0)) ed.destroy();
	document.body.replaceChildren();
});

async function pair(): Promise<{ a: EditorInstance; b: EditorInstance; ra: HTMLElement; rb: HTMLElement }> {
	const make = async (prefix: string) => {
		const root = document.createElement("div");
		document.body.appendChild(root);
		const ed = await mount(root, { deck, lang: "zh", idPrefix: prefix, zoom: 1 });
		opened.push(ed);
		return { ed, root };
	};
	const a = await make("a");
	const b = await make("b");
	return { a: a.ed, b: b.ed, ra: a.root, rb: b.root };
}

/** A press the way a mouse sends it; the canvas cancels it, as it does for a real one. */
function press(target: Element): PointerEvent {
	const down = new PointerEvent("pointerdown", { bubbles: true, cancelable: true, clientX: 150, clientY: 100, pointerId: 1 });
	target.dispatchEvent(down);
	target.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true, clientX: 150, clientY: 100, pointerId: 1 }));
	return down;
}

describe("two tabs", () => {
	it("K04 pressing the other tab's canvas ends this tab's text edit and keeps the typed text", async () => {
		const { a, b, ra, rb } = await pair();
		const field = await dbl(ra, "t1");
		expect(a.debugState().editing).toBe("t1");
		field.textContent = "Typed in A";
		field.dispatchEvent(new Event("input", { bubbles: true }));
		const down = press(boxOf(rb, "s1"));
		expect(down.defaultPrevented).toBe(true); // the canvas cancels the press, which also stops the browser moving focus
		await tick();
		expect(a.debugState().editing).toBeNull();
		expect(runs(a, "t1")[0]?.[0]?.text).toBe("Typed in A");
		expect(b.debugState().selection).toEqual(["s1"]);
		expect(b.debugState().editing).toBeNull();
	});

	it("K04 text typed after the press does not reach the first tab", async () => {
		const { a, ra, rb } = await pair();
		const field = await dbl(ra, "t1");
		field.textContent = "Typed in A";
		field.dispatchEvent(new Event("input", { bubbles: true }));
		press(boxOf(rb, "s1"));
		await tick();
		expect(ra.querySelector('[contenteditable="true"]')).toBeNull();
		expect(ra.ownerDocument.activeElement === field).toBe(false);
		field.textContent = "Typed in A and more";
		field.dispatchEvent(new Event("input", { bubbles: true }));
		await tick();
		expect(runs(a, "t1")[0]?.[0]?.text).toBe("Typed in A");
	});
});
