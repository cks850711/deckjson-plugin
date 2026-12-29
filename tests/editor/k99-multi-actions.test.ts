// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { cleanUp, el, open, pick, pos, press, role, slide, tick, value } from "./multi-helpers";
import type { EditorInstance } from "../../src/editor/index";

cleanUp();

const three = ["a1", "a2", "a3"];
const json = (ed: EditorInstance): string => JSON.stringify(ed.deck);
const opacities = (ed: EditorInstance, ids = three): unknown[] => ids.map((id) => el(ed, id).opacity);
const shown = (root: Element): string => role(root, "opacity-value")?.textContent ?? "(none)";
const set = (ed: EditorInstance, id: string, more: object): void => void Object.assign(el(ed, id), more);
const sorter = async (root: Element): Promise<void> => {
	role(root, "sorter-toggle")?.click();
	await tick();
};

describe("K99 the opacity of a selection", () => {
	it("K99 the slider shows the opacity the elements share, and says so when they differ", async () => {
		const { ed, root } = await open();
		ed.setSelection(three);
		expect([value(root, "opacity"), shown(root)]).toEqual(["100", "100%"]);
		ed.setSelection([]);
		for (const id of three) set(ed, id, { opacity: 40 });
		ed.setSelection(three);
		expect([value(root, "opacity"), shown(root)]).toEqual(["40", "40%"]);
		ed.setSelection([]);
		set(ed, "a2", { opacity: 70 });
		ed.setSelection(three);
		expect([value(root, "opacity"), shown(root)]).toEqual(["100", "不同"]);
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K99 one drag gives every element the same opacity, on the slide too, and one undo brings each its own back", async () => {
		const { ed, root } = await open();
		set(ed, "a1", { opacity: 20 });
		set(ed, "a2", { opacity: 70 });
		const before = json(ed);
		ed.setSelection(three);
		await slide(root, "opacity", 50, [90, 60]);
		expect(opacities(ed)).toEqual([50, 50, 50]);
		expect(three.map((id) => ed.boxOf(id)?.style.opacity)).toEqual(["0.5", "0.5", "0.5"]);
		expect(shown(root)).toBe("50%");
		expect(el(ed, "a4")).not.toHaveProperty("opacity");
		ed.undo();
		expect(json(ed)).toBe(before);
		expect(ed.history.canUndo()).toBe(false);
		await tick();
		expect(shown(root)).toBe("不同");
	});

	it("K99 the slide follows while the slider is dragged, and 100 removes the setting", async () => {
		const { ed, root } = await open();
		ed.setSelection(three);
		const o = role<HTMLInputElement>(root, "opacity");
		if (!o) throw new Error("no slider");
		o.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
		o.value = "30";
		o.dispatchEvent(new Event("input", { bubbles: true }));
		expect(three.map((id) => ed.boxOf(id)?.style.opacity)).toEqual(["0.3", "0.3", "0.3"]);
		expect(shown(root)).toBe("30%");
		await slide(root, "opacity", 100);
		for (const id of three) expect(el(ed, id)).not.toHaveProperty("opacity");
	});

	it("K99 a drag that ends where it began (no change event) is over: the next one is its own undo step", async () => {
		const { ed, root } = await open();
		set(ed, "a1", { opacity: 20 });
		ed.setSelection(three);
		const o = role<HTMLInputElement>(root, "opacity");
		if (!o) throw new Error("no slider");
		o.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
		for (const v of ["90", "100"]) {
			o.value = v;
			o.dispatchEvent(new Event("input", { bubbles: true }));
		}
		o.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
		await tick();
		expect(opacities(ed)).toEqual([undefined, undefined, undefined]);
		o.value = "80";
		o.dispatchEvent(new Event("input", { bubbles: true }));
		o.dispatchEvent(new Event("change", { bubbles: true }));
		await tick();
		ed.undo();
		await tick();
		expect(opacities(ed)).toEqual([undefined, undefined, undefined]);
		expect(shown(root)).toBe("100%");
		ed.undo();
		expect(opacities(ed)).toEqual([20, undefined, undefined]);
	});
});

describe("K99 duplicating and deleting a selection", () => {
	it("K99 duplicate puts selected copies 16 px down and right, and one undo takes them all away", async () => {
		const { ed, root } = await open();
		const before = json(ed);
		ed.setSelection(three);
		await press(root, "multi-duplicate");
		expect(ed.selIds).toHaveLength(3);
		for (const id of three) expect(ed.selIds).not.toContain(id);
		expect(Object.values(pos(ed, ...ed.selIds))).toEqual([[116, 116], [316, 236], [636, 156]]);
		ed.undo();
		expect(json(ed)).toBe(before);
		expect(ed.history.canUndo()).toBe(false);
	});

	it.each(["the button", "Ctrl+D"])("K99 copies of a group are a group of their own: %s", async (how) => {
		const { ed, root } = await open();
		await pick(root, "gm1");
		if (how === "Ctrl+D") ed.handleKey(new KeyboardEvent("keydown", { key: "d", ctrlKey: true, cancelable: true }));
		else await press(root, "multi-duplicate");
		await tick();
		const copies = [...ed.selIds];
		const gids = new Set(copies.map((id) => el(ed, id).groupId));
		expect(copies).toHaveLength(3);
		expect(gids.size).toBe(1);
		expect([...gids][0]).toMatch(/^g/);
		expect(gids.has("grp1")).toBe(false);
		await pick(root, "gm2");
		expect([...ed.selIds].sort()).toEqual(["gm1", "gm2", "gm3"]);
	});

	it("K99 delete removes the selection, clears it, and one undo brings everything back", async () => {
		const { ed, root } = await open();
		set(ed, "a1", { link: { url: "https://example.com/" } });
		set(ed, "a4", { link: { slide: 1 } });
		const before = json(ed);
		ed.setSelection(three);
		await press(root, "multi-delete");
		expect(ed.selIds).toEqual([]);
		for (const id of three) expect(el(ed, id)).toBeUndefined();
		expect(el(ed, "a4").link).toEqual({ slide: 1 });
		expect(role(root, "multi-delete")).toBeNull();
		ed.undo();
		expect(json(ed)).toBe(before);
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K99 a locked or hidden element that is selected goes the way it goes with the keys", async () => {
		const run = async (how: "keys" | "panel"): Promise<unknown[]> => {
			const { ed, root } = await open();
			set(ed, "a1", { locked: true });
			set(ed, "a2", { hidden: true });
			const out: unknown[] = [];
			for (const [role_, key] of [["multi-duplicate", { key: "d", ctrlKey: true }], ["multi-delete", { key: "Delete" }]] as const) {
				ed.setSelection(three);
				if (how === "panel") await press(root, role_);
				else ed.handleKey(new KeyboardEvent("keydown", { ...key, cancelable: true }));
				await tick();
				out.push(ed.elements().map((e) => [e.type, e.x, e.y, !!e.locked, !!e.hidden]));
			}
			return out;
		};
		expect(await run("panel")).toEqual(await run("keys"));
	});

	it("K99 a single element has the slider but not the two buttons", async () => {
		const { ed, root } = await open();
		ed.setSelection(["a1"]);
		await press(root, "prop-tab", ["data-tab", "layout"]);
		expect(role(root, "opacity")).not.toBeNull();
		expect(role(root, "multi-duplicate")).toBeNull();
		expect(role(root, "multi-delete")).toBeNull();
	});
});

describe("K99 where the panel must not reach the slide", () => {
	it("K99 with the slide sorter open the controls change nothing", async () => {
		const { ed, root } = await open();
		ed.setSelection(three);
		const nodes = ["opacity", "multi-duplicate", "multi-delete"].map((r) => role<HTMLInputElement>(root, r));
		await sorter(root);
		/* The selection is gone while the sorter is open; put back, so that only the sorter's guard is in the way. */
		ed.selIds = [...three];
		const before = json(ed);
		for (const n of nodes) {
			if (!n) throw new Error("a control is missing");
			if (!n.isConnected) ed.layout.props.append(n);
			n.value = "10";
			for (const type of ["pointerdown", "input", "change", "click"]) n.dispatchEvent(new Event(type, { bubbles: true, cancelable: true }));
		}
		await tick();
		expect(json(ed)).toBe(before);
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K99 while the master is edited they act on the master and leave the pages alone", async () => {
		const { ed, root } = await open();
		const box = { type: "shape", shape: "rect", y: 10, w: 50, h: 50 };
		Object.assign(ed.deck, { master: { on: true, elements: [{ ...box, id: "m1", x: 10 }, { ...box, id: "m2", x: 90 }] } });
		const pages = JSON.stringify(ed.deck.pages);
		role(root, "master-item")?.click();
		await tick();
		expect(ed.masterEdit).toBe(true);
		ed.setSelection(["m1", "m2"]);
		await slide(root, "opacity", 50);
		expect(opacities(ed, ["m1", "m2"])).toEqual([50, 50]);
		await press(root, "multi-duplicate");
		expect(ed.elements()).toHaveLength(4);
		await press(root, "multi-delete");
		expect(ed.elements().map((e) => e.id)).toEqual(["m1", "m2"]);
		expect(JSON.stringify(ed.deck.pages)).toBe(pages);
	});
});

describe("K99 the words", () => {
	it("K99 the English panel says Duplicate, not Copy, and has no Chinese left", async () => {
		const { ed, root } = await open("en");
		set(ed, "a1", { opacity: 20 });
		ed.setSelection(three);
		expect([role(root, "multi-duplicate")?.textContent, role(root, "multi-delete")?.textContent, shown(root)]).toEqual(["Duplicate", "Delete", "Mixed"]);
		expect(ed.layout.props.innerHTML).not.toMatch(/[\u4e00-\u9fff]/);
	});
});
