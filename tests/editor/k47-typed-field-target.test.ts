// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import type { PageElement } from "../../src/core/model/types";
import { deleteSelected, duplicateSelected } from "../../src/editor/actions";
import { startTextEdit } from "../../src/editor/text-edit";
import { open, type Opened } from "./typed-field-helpers";

/* K47: a value typed in a field belongs to the element and the page it was typed for, whatever is pressed or
 * changed before the browser says that the field was left. */

/** What leaves the field, other than leaving it first: by hand and by the editor itself. */
const SWITCHES: [string, (o: Opened) => void][] = [
	["another element pressed on the slide", (o) => (o.press(o.box("t2")), o.release(o.box("t2")))],
	["blank space pressed on the slide", (o) => (o.press(o.find("slide")), o.release(o.find("slide")))],
	["the selection set to another element", (o) => o.ed.setSelection(["t2"])],
	["the selected ids replaced", (o) => (o.ed.selIds = ["t2"])],
	["the selection cleared", (o) => o.ed.setSelection([])],
	["another page opened", (o) => o.ed.openPage("p2")],
	["the page id replaced", (o) => (o.ed.pageId = "p2")],
	["the master opened", (o) => o.ed.setMasterEdit(true)],
	["an element added", (o) => o.find("add-text").click()],
	["the element duplicated", (o) => duplicateSelected(o.ed)],
	["the text of another element edited", (o) => startTextEdit(o.ed, o.ed.elements()[1] as PageElement)],
];

describe("K47 a value goes to what it was typed for", () => {
	for (const [name, act] of SWITCHES) {
		it(`K47 a position typed for one element stays with it: ${name}`, async () => {
			const o = await open(["t1"], "layout");
			const x = o.find("pos-x");
			o.type(x, "222");
			act(o);
			await o.leave(x);
			expect(o.el("t1").x).toBe(222);
			expect([o.el("t2").x, o.el("u1").x, o.el("tb").x]).toEqual([100, 100, 100]);
		});
	}

	it("K47 after a save, what is typed on still goes to the first element", async () => {
		const o = await open(["t1"], "layout");
		const x = o.find("pos-x");
		o.type(x, "20");
		await o.save();
		o.type(x, "205");
		o.press(o.box("t2"));
		o.release(o.box("t2"));
		await o.leave(x);
		expect([o.el("t1").x, o.el("t2").x]).toEqual([205, 100]);
		expect(o.steps()).toBe(1);
	});

	it("K47 a save after the selection changed does not write the value again", async () => {
		const o = await open(["t1"], "layout");
		o.type(o.find("pos-x"), "222");
		o.ed.setSelection(["t2"]);
		await o.save();
		expect([o.el("t1").x, o.el("t2").x]).toEqual([222, 100]);
	});

	it("K47 speaker notes stay with their page when another is opened", async () => {
		const o = await open();
		const n = o.find("page-notes");
		o.type(n, "Region A");
		o.ed.openPage("p2");
		await o.leave(n);
		expect(o.ed.deck.pages.map((p) => p.notes ?? "")).toEqual(["Region A", ""]);
	});

	it("K47 a button of the panel acts on the value that is typed", async () => {
		const o = await open(["t1"], "layout");
		const w = o.find("size-w");
		o.type(w, "300");
		o.find("align-page-h").click();
		await o.leave(w);
		expect([o.el().w, o.el().x]).toEqual([300, (o.ed.deck.stage.w - 300) / 2]);
		expect(o.steps()).toBe(2);
	});

	it("K47 undo takes back what is typed and redo brings it again", async () => {
		const o = await open(["t1"], "layout");
		const x = o.find("pos-x");
		o.type(x, "222");
		o.ed.undo();
		await o.settle();
		expect(o.el().x).toBe(100);
		o.ed.redo();
		await o.leave(x);
		expect(o.el().x).toBe(222);
	});

	it("K47 deleting the element does not write its value into the next one", async () => {
		const o = await open(["t1"], "layout");
		const x = o.find("pos-x");
		o.type(x, "222");
		deleteSelected(o.ed);
		await o.leave(x);
		expect(o.all().map((e) => `${e.id} ${String(e.x)}`)).toEqual(["t2 100", "tb 100", "s1 700", "u1 100"]);
	});

	it("K47 a value saved in a field does not keep the panel of the element before", async () => {
		const o = await open(["t1"], "layout");
		o.type(o.find("pos-x"), "222");
		await o.save();
		o.showTab("effects");
		await o.settle();
		expect(o.find("shadow-toggle")).not.toBeNull();
		expect(o.find("pos-x")).toBeNull();
	});
});

describe("K47 a value typed in two goes", () => {
	const typed = async (tab: string, role: string, parts: string[], lock = false, id = "t1") => {
		const o = await open([id], tab);
		if (lock) for (const r of ["ratio-lock", "font-sync"]) if (!o.find(r).checked) o.find(r).click();
		const n = o.find(role);
		for (const [i, p] of parts.entries()) {
			o.type(n, p);
			if (i < parts.length - 1) await o.save();
		}
		await o.leave(n);
		return { size: [o.el(id).w, o.el(id).h, o.el(id).paras[0]?.runs[0]?.sizePt], steps: o.steps(), back: [o.el(id).w, o.el(id).h] };
	};

	for (const parts of [["2", "250"], ["25", "250"], ["9", "99", "250"]]) {
		it(`K47 a locked width saved at ${parts.slice(0, -1).join(" and ")} and finished is the width typed at once`, async () => {
			const once = await typed("layout", "size-w", ["250"], true);
			expect(once.size.slice(0, 2)).toEqual([250, 50]);
			expect(await typed("layout", "size-w", parts, true)).toEqual({ ...once, steps: 1, back: [500, 100] });
		});
	}

	it("K47 the original size typed after a save brings the original back", async () => {
		expect((await typed("layout", "size-w", ["2", "500"], true)).size).toEqual([500, 100, 24]);
	});

	it("K47 the value a field came with, typed again after a save, is written though the browser sends no change", async () => {
		const o = await open(["t1"], "layout");
		const x = o.find("pos-x");
		o.type(x, "1");
		await o.save();
		expect(o.el().x).toBe(1);
		o.type(x, "100");
		x.blur();
		await o.settle();
		expect(o.el().x).toBe(100);
		expect(o.steps()).toBe(0);
	});

	it("K47 a scale of several saved half typed is finished from the size before", async () => {
		const o = await open(["t1", "t2"]);
		const scale = o.find("group-scale");
		o.type(scale, "15");
		await o.save();
		expect(scale.value).toBe("100");
		scale.dispatchEvent(new InputEvent("beforeinput", { bubbles: true, cancelable: true }));
		expect(scale.value).toBe("15");
		scale.value += "0";
		o.input(scale);
		await o.leave(scale);
		expect([o.el("t1").w, o.el("t2").w]).toEqual([750, 750]);
		expect(o.steps()).toBe(1);
	});

	it("K47 a value refused after a save leaves the saved one", async () => {
		const o = await open(["s1"], "effects");
		const link = o.find("object-link");
		o.type(link, "https://example.com/a");
		await o.save();
		o.type(link, "javascript:x");
		await o.save();
		expect(o.el("s1").link?.url).toBe("https://example.com/a");
		await o.leave(link);
		expect(o.el("s1").link?.url).toBe("https://example.com/a");
		expect(o.find("object-link").value).toBe("https://example.com/a");
	});
});
