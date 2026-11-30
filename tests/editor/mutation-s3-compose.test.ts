// @vitest-environment happy-dom
/* Tests added after the stage 3 mutation run: input method composition and the keys it sends
 * (K13, K01): when an Enter only confirms a choice, what is read back after a composition. */
import { describe, expect, it, vi, type MockInstance } from "vitest";
import { cleanUpEditors, dbl, key, open, runs, select, tick, caret } from "./format-helpers";

cleanUpEditors();

const texts = (ed: Awaited<ReturnType<typeof open>>["ed"], id: string) => runs(ed, id).map((p) => p.map((r) => r.text));
const input = (n: Element) => n.dispatchEvent(new InputEvent("input", { bubbles: true }));

describe("input methods", () => {
	it("K13 text typed after a composition ended is read back again, and ending it is an undo step", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		const span = r.querySelector("[data-r]")?.firstChild as Text;
		r.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
		span.data = "Hello world中";
		r.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "中" }));
		expect(ed.history.canUndo()).toBe(true);
		span.data = "Hello world中文";
		input(r);
		expect(texts(ed, "t1")).toEqual([["Hello world中文"]]);
	});

	/* Date.now() is fixed so the gap after compositionend is exact. */
	async function composed(at: number): Promise<{ ed: Awaited<ReturnType<typeof open>>["ed"]; root: HTMLElement; r: HTMLElement; now: MockInstance<() => number> }> {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		const now = vi.spyOn(Date, "now");
		now.mockReturnValue(at);
		r.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
		r.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true }));
		return { ed, root, r, now };
	}

	it("K13 an Enter exactly 60 ms after a composition ended is a real Enter", async () => {
		const { ed, r, now } = await composed(1_000_000);
		caret(r, 0, 5);
		now.mockReturnValue(1_000_060);
		expect(key(r, "Enter").defaultPrevented).toBe(true);
		await tick();
		expect(texts(ed, "t1")).toEqual([["Hello"], [" world"]]);
		now.mockRestore();
	});

	it("K13 an Enter 59 ms after a composition ended only confirms the choice, once", async () => {
		const { ed, r, now } = await composed(1_000_000);
		caret(r, 0, 5);
		now.mockReturnValue(1_000_059);
		expect(key(r, "Enter").defaultPrevented).toBe(false);
		expect(texts(ed, "t1")).toEqual([["Hello world"]]);
		// the hold-back is used up: the next Enter splits
		expect(key(r, "Enter").defaultPrevented).toBe(true);
		now.mockRestore();
	});

	it("K13 a key other than Enter right after a composition is not held back", async () => {
		const { ed, r, now } = await composed(1_000_000);
		now.mockReturnValue(1_000_010);
		expect(key(r, "Escape").defaultPrevented).toBe(true);
		expect(ed.debugState().editing).toBeNull();
		now.mockRestore();
	});

	it("K13 an Enter long after the last composition splits, whatever that composition was", async () => {
		const { ed, r, now } = await composed(1_000_000);
		caret(r, 0, 5);
		now.mockReturnValue(1_500_000);
		expect(key(r, "Enter").defaultPrevented).toBe(true);
		await tick();
		expect(texts(ed, "t1")).toEqual([["Hello"], [" world"]]);
		now.mockRestore();
	});

	it("K13 keys that an input method sends (key Process) are not shortcuts", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		select(ed, r, 0, 0, 0, 5);
		const b = key(r, "Process", { code: "KeyB", metaKey: true });
		expect(b.defaultPrevented).toBe(false);
		const nb = key(r, "Process", { code: "Space", metaKey: true, shiftKey: true });
		expect(nb.defaultPrevented).toBe(false);
		await tick();
		expect(runs(ed, "t1")[0]?.[0]?.bold).toBeFalsy();
		expect(texts(ed, "t1")).toEqual([["Hello world"]]);
	});

	it("K01 Mod+B during composition is left to the input method", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		select(ed, r, 0, 0, 0, 5);
		const e = key(r, "b", { metaKey: true, isComposing: true });
		expect(e.defaultPrevented).toBe(false);
		expect(ed.history.canUndo()).toBe(false);
	});
});
