// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { els, file, last, open, pasteEvent, role, useFakeImage, wait } from "./image-helpers";
import type { Rec } from "./image-helpers";
import { dbl } from "./format-helpers";

useFakeImage();

describe("K12 pasting a picture", () => {
	it("K12 a pasted PNG goes in the middle and is selected", async () => {
		const h = await open();
		const e = pasteEvent([file("400x200")]);
		h.root.dispatchEvent(e);
		await wait();
		expect(e.defaultPrevented).toBe(true);
		expect(last(h.ed)).toMatchObject({ type: "image", x: 540, y: 310, w: 200, h: 100 });
		expect(h.ed.debugState().selection).toEqual([last(h.ed).id]);
	});

	it("K12 the paste may come from any node in the editor", async () => {
		const h = await open();
		role(h.root, "slide").dispatchEvent(pasteEvent([file("120x300")]));
		await wait();
		expect(last(h.ed)).toMatchObject({ natH: 300 });
	});

	it("K12 a clipboard with text and a picture inserts the picture", async () => {
		const h = await open();
		h.root.dispatchEvent(pasteEvent([file("120x300")], { text: "copied from a web page", html: "<p>copied</p>" }));
		await wait();
		expect(els(h.ed)).toHaveLength(3);
	});

	it("K12 a clipboard with only text is left to others", async () => {
		const h = await open();
		const e = pasteEvent([], { text: "hello" });
		h.root.dispatchEvent(e);
		await wait();
		expect(e.defaultPrevented).toBe(false);
		expect(els(h.ed)).toHaveLength(2);
	});

	it("K12 a GIF on the clipboard is not inserted and not taken", async () => {
		const h = await open();
		const e = pasteEvent([file("40x20", "a.gif", "image/gif")]);
		h.root.dispatchEvent(e);
		await wait();
		expect(e.defaultPrevented).toBe(false);
		expect(els(h.ed)).toHaveLength(2);
	});

	it("K12 a table on the clipboard wins over the picture that comes with it", async () => {
		const h = await open();
		const e = pasteEvent([file("400x200")], { html: "<table><tr><td>1</td></tr></table>" });
		h.root.dispatchEvent(e);
		const start = Date.now();
		while (els(h.ed).length === 2 && Date.now() - start < 1000) await wait(5);
		await wait();
		// Since K23 the table is pasted as a native table; the picture is still not inserted.
		expect(e.defaultPrevented).toBe(true);
		expect(els(h.ed)).toHaveLength(3);
		expect(els(h.ed).at(-1)?.type).toBe("table");
		expect(els(h.ed).filter((x) => x.type === "image")).toHaveLength(els(h.ed).slice(0, 2).filter((x) => x.type === "image").length);
	});

	it("K12 pasting into an input field of the panel is left to the field", async () => {
		const h = await open();
		const input = document.createElement("input");
		h.root.appendChild(input);
		const e = pasteEvent([file("400x200")]);
		input.dispatchEvent(e);
		await wait();
		expect(e.defaultPrevented).toBe(false);
		expect(els(h.ed)).toHaveLength(2);
	});

	it("K12 a paste that something else already took is not inserted", async () => {
		const h = await open();
		const e = pasteEvent([file("400x200")]);
		e.preventDefault();
		h.root.dispatchEvent(e);
		await wait();
		expect(els(h.ed)).toHaveLength(2);
	});

	it("K12 pasting while text is edited puts in no picture", async () => {
		const h = await open();
		h.ed.editing = "t1";
		h.root.dispatchEvent(pasteEvent([file("400x200")]));
		await wait();
		expect(els(h.ed)).toHaveLength(2);
	});

	it("K12 files in the clipboard's file list are used when it has no items", async () => {
		const h = await open();
		const e = pasteEvent([file("400x200")]);
		Object.assign((e as unknown as { clipboardData: Rec }).clipboardData, { items: [] });
		h.root.dispatchEvent(e);
		await wait();
		expect(els(h.ed)).toHaveLength(3);
	});
});

describe("K12 the editor takes the paste", () => {
	it("K12 the editor holds the focus after it is mounted, so a paste reaches it", async () => {
		const h = await open();
		expect(document.activeElement).toBe(h.root);
	});

	it("K12 the shell can ask for the focus to stay where it is", async () => {
		const h = await open({ focus: false });
		expect(document.activeElement).not.toBe(h.root);
	});

	it("K12 pressing on the slide leaves the focus on the editor", async () => {
		const h = await open();
		const t1 = h.root.querySelector(`.el[data-id="t1"]`) as HTMLElement;
		t1.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, clientX: 150, clientY: 100, pointerId: 1 }));
		t1.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true, clientX: 150, clientY: 100, pointerId: 1 }));
		expect(document.activeElement).toBe(h.root);
	});
});

describe("K12 the size of a picture in the property panel", () => {
	const type = (n: HTMLInputElement, v: string) => {
		n.value = v;
		n.dispatchEvent(new Event("change", { bubbles: true }));
	};

	it("K12 a selected picture shows its width and height in the layout tab", async () => {
		const h = await open();
		h.ed.setSelection(["im1"]);
		expect(role(h.root, "prop-tab").dataset.tab).toBe("layout");
		expect((role(h.root, "size-w") as HTMLInputElement).value).toBe("200");
		expect((role(h.root, "size-h") as HTMLInputElement).value).toBe("100");
	});

	it("K12 typing a width changes the height by the same ratio", async () => {
		const h = await open();
		h.ed.setSelection(["im1"]);
		type(role(h.root, "size-w") as HTMLInputElement, "320");
		await wait();
		expect(els(h.ed)[1]).toMatchObject({ x: 50, y: 300, w: 320, h: 160 });
		expect((role(h.root, "size-h") as HTMLInputElement).value).toBe("160");
	});

	it("K12 typing a height changes the width by the same ratio", async () => {
		const h = await open();
		h.ed.setSelection(["im1"]);
		type(role(h.root, "size-h") as HTMLInputElement, "50");
		await wait();
		expect(els(h.ed)[1]).toMatchObject({ w: 100, h: 50 });
	});

	it("K12 a typed size is one undo step", async () => {
		const h = await open();
		h.ed.setSelection(["im1"]);
		type(role(h.root, "size-w") as HTMLInputElement, "320");
		await wait();
		h.ed.undo();
		await wait();
		expect(els(h.ed)[1]).toMatchObject({ w: 200, h: 100 });
	});

	it("K12 a size that is not a positive number changes nothing and leaves no undo step", async () => {
		const h = await open();
		h.ed.setSelection(["im1"]);
		for (const v of ["0", "-5", ""]) {
			type(role(h.root, "size-w") as HTMLInputElement, v);
			await wait();
		}
		expect(els(h.ed)[1]).toMatchObject({ w: 200, h: 100 });
		h.ed.undo();
		await wait();
		expect(els(h.ed)).toHaveLength(2);
		expect(els(h.ed)[1]).toMatchObject({ w: 200, h: 100 });
	});

	it("K12 a multiple selection shows the size of the whole group (K17), and a text box keeps its text panel", async () => {
		const h = await open();
		h.ed.setSelection(["t1", "im1"]);
		expect(h.root.querySelector('[data-role="size-w"]')).toBeTruthy();
		h.ed.setSelection(["t1"]);
		expect(h.root.querySelector('[data-role="size-w"]')).toBeNull();
		expect(role(h.root, "font-size")).toBeTruthy();
	});
});

describe("K12 the focus after text editing", () => {
	it("K12 after Escape ends text editing the editor holds the focus, not the body", async () => {
		const h = await open();
		const block = await dbl(h.root, "t1");
		expect(h.ed.editing).toBe("t1");
		block.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
		expect(h.ed.editing).toBeNull();
		expect(document.activeElement).toBe(h.root);
	});
});
