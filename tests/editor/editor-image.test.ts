// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { mount } from "../../src/editor/index";
import { click, deck, dropEvent, els, file, last, open, opened, pngBase64, role, useFakeImage, wait } from "./image-helpers";

useFakeImage();

describe("K12 picking a picture from the toolbar", () => {
	it("K12 the toolbar has an insert-picture button that asks the shell for a PNG or JPEG", async () => {
		const h = await open();
		const b = role(h.root, "add-image");
		expect(b.tagName).toBe("BUTTON");
		expect(role(h.root, "toolbar").contains(b)).toBe(true);
		expect(b.title).toBe("插入圖片");
		click(b);
		await wait();
		expect(h.asked).toEqual(["image/png,image/jpeg"]);
	});

	it("K12 the button is named in the interface language", async () => {
		const root = document.createElement("div");
		document.body.appendChild(root);
		const ed = await mount(root, { deck, lang: "en" });
		opened.push(ed);
		expect(role(root, "add-image").title).toBe("Insert picture");
	});

	it("K12 a picked picture is added in the middle at half size, selected and drawn", async () => {
		const h = await open();
		h.queue.push(file("400x200"));
		click(role(h.root, "add-image"));
		await wait();
		const el = last(h.ed);
		expect(el).toMatchObject({ type: "image", x: 540, y: 310, w: 200, h: 100, natW: 400, natH: 200 });
		expect(String(el.dataUrl)).toBe(`data:image/png;base64,${pngBase64("400x200")}`);
		expect(h.ed.debugState().selection).toEqual([el.id]);
		expect(h.root.querySelector(`.el[data-id="${String(el.id)}"]`)).not.toBeNull();
	});

	it("K12 a JPEG keeps its type in the data", async () => {
		const h = await open();
		h.queue.push(file("300x300", "p.jpg", "image/jpeg"));
		click(role(h.root, "add-image"));
		await wait();
		expect(String(last(h.ed).dataUrl).startsWith("data:image/jpeg;base64,")).toBe(true);
	});

	it("K12 cancelling the picker adds nothing and leaves no undo step", async () => {
		const h = await open();
		click(role(h.root, "add-image"));
		await wait();
		expect(els(h.ed)).toHaveLength(2);
		h.ed.undo();
		expect(els(h.ed)).toHaveLength(2);
	});

	it("K12 without a picker from the shell the button does nothing", async () => {
		const h = await open({ services: null });
		click(role(h.root, "add-image"));
		await wait();
		expect(els(h.ed)).toHaveLength(2);
	});

	it("K12 a file that is not a PNG or JPEG is refused with a message", async () => {
		const h = await open();
		h.queue.push(file("40x20", "a.gif", "image/gif"));
		click(role(h.root, "add-image"));
		await wait();
		expect(els(h.ed)).toHaveLength(2);
		expect(h.notices).toHaveLength(1);
	});

	it("K12 a picture that cannot be decoded is refused with a message and leaves no undo step", async () => {
		const h = await open();
		h.queue.push(file("bad"));
		click(role(h.root, "add-image"));
		await wait();
		expect(els(h.ed)).toHaveLength(2);
		expect(h.notices).toHaveLength(1);
		h.ed.undo();
		expect(els(h.ed)).toHaveLength(2);
	});

	it("K12 a picture without a size is refused too", async () => {
		const h = await open();
		h.queue.push(file("0x0"));
		click(role(h.root, "add-image"));
		await wait();
		expect(els(h.ed)).toHaveLength(2);
		expect(h.notices).toHaveLength(1);
	});

	it("K12 inserting is one undo step and undo takes out only the last picture", async () => {
		const h = await open();
		h.queue.push(file("400x200"), file("120x300"));
		click(role(h.root, "add-image"));
		await wait();
		click(role(h.root, "add-image"));
		await wait();
		expect(els(h.ed)).toHaveLength(4);
		h.ed.undo();
		await wait();
		expect(els(h.ed)).toHaveLength(3);
		expect(last(h.ed)).toMatchObject({ natW: 400 });
	});

	it("K12 a picture is added to the page that is open when it arrives", async () => {
		const h = await open();
		h.ed.openPage("p2");
		await wait();
		h.queue.push(file("120x300"));
		click(role(h.root, "add-image"));
		await wait();
		expect(h.ed.deck.pages[1]?.elements).toHaveLength(1);
		expect(h.ed.deck.pages[0]?.elements).toHaveLength(2);
	});

	it("K12 a picture that arrives after the editor was closed is dropped", async () => {
		const h = await open();
		h.queue.push(file("400x200"));
		click(role(h.root, "add-image"));
		h.ed.destroy();
		await wait();
		expect(els(h.ed)).toHaveLength(2);
	});
});

describe("K12 dropping a picture on the slide", () => {
	it("K12 dragover over files is accepted so that the drop happens", async () => {
		const h = await open();
		const e = dropEvent("dragover", [file("400x200")], { x: 10, y: 10 });
		role(h.root, "slide").dispatchEvent(e);
		expect(e.defaultPrevented).toBe(true);
	});

	it("K12 a dropped PNG has its top-left corner where it was released", async () => {
		const h = await open();
		const e = dropEvent("drop", [file("400x200")], { x: 300, y: 200 });
		role(h.root, "slide").dispatchEvent(e);
		await wait();
		expect(e.defaultPrevented).toBe(true);
		expect(last(h.ed)).toMatchObject({ type: "image", x: 300, y: 200, w: 200, h: 100 });
		expect(h.ed.debugState().selection).toEqual([last(h.ed).id]);
	});

	it("K12 a dropped big picture is scaled down and keeps the drop point", async () => {
		const h = await open();
		role(h.root, "slide").dispatchEvent(dropEvent("drop", [file("2400x1600")], { x: 100, y: 60 }));
		await wait();
		expect(last(h.ed)).toMatchObject({ x: 100, y: 60, w: 648, h: 432 });
	});

	it("K12 the drop point follows the zoom", async () => {
		const root = document.createElement("div");
		document.body.appendChild(root);
		const ed = await mount(root, { deck, lang: "zh", zoom: 0.5 });
		opened.push(ed);
		role(root, "slide").dispatchEvent(dropEvent("drop", [file("400x200")], { x: 150, y: 100 }));
		await wait();
		expect(last(ed)).toMatchObject({ x: 300, y: 200 });
	});

	it("K12 a GIF is ignored but the browser still does not open it", async () => {
		const h = await open();
		const e = dropEvent("drop", [file("40x20", "a.gif", "image/gif")], { x: 300, y: 200 });
		role(h.root, "slide").dispatchEvent(e);
		await wait();
		expect(els(h.ed)).toHaveLength(2);
		expect(e.defaultPrevented).toBe(true);
	});

	it("K12 of several files only the first PNG or JPEG is inserted", async () => {
		const h = await open();
		role(h.root, "slide").dispatchEvent(dropEvent("drop", [file("40x20", "a.gif", "image/gif"), file("400x200"), file("120x300")], { x: 200, y: 120 }));
		await wait();
		expect(els(h.ed)).toHaveLength(3);
		expect(last(h.ed)).toMatchObject({ natW: 400, x: 200, y: 120 });
	});

	it("K12 a drop without files is left alone", async () => {
		const h = await open();
		const e = dropEvent("drop", [], { x: 5, y: 5 });
		role(h.root, "slide").dispatchEvent(e);
		await wait();
		expect(e.defaultPrevented).toBe(false);
		expect(els(h.ed)).toHaveLength(2);
	});

	it("K12 dropping onto another element adds a picture and leaves that element alone", async () => {
		const h = await open();
		const target = h.root.querySelector(`.el[data-id="t1"]`) as HTMLElement;
		const before = JSON.stringify(els(h.ed)[0]);
		target.dispatchEvent(dropEvent("drop", [file("40x20")], { x: 120, y: 90 }));
		await wait();
		expect(els(h.ed)).toHaveLength(3);
		expect(JSON.stringify(els(h.ed)[0])).toBe(before);
	});

	it("K12 a picture dropped while text is being edited is not inserted", async () => {
		const h = await open();
		h.ed.editing = "t1";
		const e = dropEvent("drop", [file("400x200")], { x: 300, y: 200 });
		role(h.root, "slide").dispatchEvent(e);
		await wait();
		expect(els(h.ed)).toHaveLength(2);
		expect(e.defaultPrevented).toBe(true);
	});
});

