// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import type { DraggedImage, EditorServices } from "../../src/editor/index";
import { dropEvent, els, file, last, open, role, useFakeImage, wait, type Harness } from "./image-helpers";

// K90: a picture dragged out of the program around the editor (Obsidian's file list). Such a drag carries no
// file, only an address; the shell says through `services.draggedImage` whether it is a picture and reads it.
// From there it is the drop of a file: same kinds, same messages, same place, one undo step.

useFakeImage();

const ADDRESS = "obsidian://open?vault=v&file=a.png";
const png = (size = "400x200"): DraggedImage => ({ read: () => Promise.resolve(file(size)) });

interface HostDrag extends Harness {
	/** The event types the shell was asked about. */
	questions: string[];
}
async function openWith(dragged: DraggedImage | null): Promise<HostDrag> {
	const notices: string[] = [];
	const questions: string[] = [];
	const services: EditorServices = {
		notify: (m) => void notices.push(m),
		draggedImage: (e) => {
			questions.push(e.type);
			return dragged;
		},
	};
	return { ...(await open({ services })), notices, questions };
}
/** A drag of something in the host: text and an address, no files. */
function hostEvent(type: string, at = { x: 300, y: 200 }) {
	const dt = { files: [], types: ["text/plain", "text/uri-list"], getData: () => ADDRESS, dropEffect: "none" };
	return { e: Object.assign(dropEvent(type, [], at), { dataTransfer: dt }), dt };
}
function send(h: Harness, type: string, at?: { x: number; y: number }, target: Element = role(h.root, "slide")) {
	const made = hostEvent(type, at);
	target.dispatchEvent(made.e);
	return made;
}

describe("K90 a picture dragged from the host's file list", () => {
	it("K90 while it is over the slide the pointer says it can be dropped", async () => {
		const h = await openWith(png());
		const { e, dt } = send(h, "dragover");
		expect(e.defaultPrevented).toBe(true);
		expect(dt.dropEffect).toBe("copy");
		expect(els(h.ed)).toHaveLength(2);
	});

	it("K90 dropped, its top-left corner is where it was released, at the size a dropped file gets, and it is selected", async () => {
		const h = await openWith(png());
		const { e } = send(h, "drop");
		expect(e.defaultPrevented).toBe(true);
		await wait();
		expect(els(h.ed)).toHaveLength(3);
		expect(last(h.ed)).toMatchObject({ type: "image", x: 300, y: 200, w: 200, h: 100, natW: 400, natH: 200 });
		expect(h.ed.debugState().selection).toEqual([last(h.ed).id]);
	});

	it("K90 the result is the same as for the same file dropped from outside", async () => {
		const a = await openWith(png("2400x1600"));
		send(a, "drop", { x: 100, y: 60 });
		const b = await open();
		role(b.root, "slide").dispatchEvent(dropEvent("drop", [file("2400x1600")], { x: 100, y: 60 }));
		await wait();
		const { id: _a, ...fromHost } = last(a.ed);
		const { id: _b, ...fromOutside } = last(b.ed);
		expect(fromHost).toEqual(fromOutside);
	});

	it("K90 it is one undo step", async () => {
		const h = await openWith(png());
		send(h, "drop");
		await wait();
		h.ed.undo();
		expect(els(h.ed).map((e) => e.id)).toEqual(["t1", "im1"]);
	});

	it("K90 dropped on another element it is added and that element stays as it was", async () => {
		const h = await openWith(png());
		const before = JSON.stringify(els(h.ed)[0]);
		send(h, "drop", { x: 120, y: 90 }, h.root.querySelector('.el[data-id="t1"]') as Element);
		await wait();
		expect(els(h.ed)).toHaveLength(3);
		expect(JSON.stringify(els(h.ed)[0])).toBe(before);
	});
});

describe("K90 what is not a picture", () => {
	it("K90 a drag the shell does not know as a picture is left to the program around the editor and adds nothing", async () => {
		const h = await openWith(null);
		for (const type of ["dragover", "drop"]) {
			const { e, dt } = send(h, type);
			expect(e.defaultPrevented, type).toBe(false);
			expect(dt.dropEffect, type).toBe("none");
		}
		await wait();
		expect(els(h.ed)).toHaveLength(2);
		expect(h.notices).toEqual([]);
	});

	it("K90 without the service such a drag does nothing", async () => {
		const h = await open();
		const { e } = send(h, "dragover");
		send(h, "drop");
		await wait();
		expect(e.defaultPrevented).toBe(false);
		expect(els(h.ed)).toHaveLength(2);
	});

	it("K90 a drag that carries files is the drop of those files, and the shell is not asked", async () => {
		const h = await openWith(png("40x20"));
		role(h.root, "slide").dispatchEvent(dropEvent("dragover", [file("400x200")], { x: 1, y: 1 }));
		role(h.root, "slide").dispatchEvent(dropEvent("drop", [file("400x200")], { x: 300, y: 200 }));
		await wait();
		expect(els(h.ed)).toHaveLength(3);
		expect(last(h.ed)).toMatchObject({ natW: 400 });
		expect(h.questions).toEqual([]);
	});
});

describe("K90 a picture that cannot be used", () => {
	const cases: [string, DraggedImage, string][] = [
		["bytes that are no picture", png("bad"), "這張圖片讀不出來，沒有插入"],
		["a file the shell cannot read", { read: () => Promise.resolve(null) }, "這張圖片讀不出來，沒有插入"],
		["a read that fails", { read: () => Promise.reject(new Error("gone")) }, "這張圖片讀不出來，沒有插入"],
		["another kind of picture", { read: () => Promise.resolve(file("40x20", "a.gif", "image/gif")) }, "只能插入 PNG 或 JPEG 圖片"],
	];
	for (const [name, dragged, message] of cases) {
		it(`K90 ${name}: one message, nothing added, no undo step`, async () => {
			const h = await openWith(dragged);
			send(h, "drop");
			await wait();
			expect(h.notices).toEqual([message]);
			expect(els(h.ed)).toHaveLength(2);
			h.ed.undo();
			expect(els(h.ed)).toHaveLength(2);
		});
	}
});

describe("K90 dropped in the middle of something else", () => {
	/* On the text itself, with a real edit going on: k90-drop-on-edited-text.test.ts. */
	it("K90 while text is being edited it goes in beside it, as a file does", async () => {
		const h = await openWith(png());
		h.ed.editing = "t1";
		const before = els(h.ed).length;
		const { e } = send(h, "drop");
		await wait();
		expect(e.defaultPrevented).toBe(true);
		expect([els(h.ed).length, last(h.ed).type]).toEqual([before + 1, "image"]);
	});

	it("K90 while the master is edited it goes to the master, as a dropped file does", async () => {
		const h = await openWith(png());
		role(h.root, "master-item").click();
		await wait();
		expect(h.ed.debugState().masterEdit).toBeTruthy();
		const pages = JSON.stringify(h.ed.deck.pages);
		send(h, "drop");
		await wait();
		expect(h.ed.deck.master?.elements).toHaveLength(1);
		role(h.root, "slide").dispatchEvent(dropEvent("drop", [file("400x200")], { x: 300, y: 200 }));
		await wait();
		expect(h.ed.deck.master?.elements).toHaveLength(2);
		expect(JSON.stringify(h.ed.deck.pages)).toBe(pages);
	});

	it("K90 a tab closed while the file is read gets nothing and says nothing", async () => {
		for (const result of [file("400x200"), null]) {
			let answer: (f: File | null) => void = () => undefined;
			const h = await openWith({ read: () => new Promise((resolve) => (answer = resolve)) });
			send(h, "drop");
			h.ed.destroy();
			answer(result);
			await wait();
			expect(els(h.ed)).toHaveLength(2);
			expect(h.notices).toEqual([]);
		}
	});

	it("K90 with another page opened while the file is read, the picture goes to the page on screen, as a dropped file does", async () => {
		let answer: (f: File | null) => void = () => undefined;
		const h = await openWith({ read: () => new Promise((resolve) => (answer = resolve)) });
		send(h, "drop");
		h.ed.openPage("p2");
		answer(file("400x200"));
		await wait();
		const o = await open();
		role(o.root, "slide").dispatchEvent(dropEvent("drop", [file("400x200")], { x: 300, y: 200 }));
		o.ed.openPage("p2");
		await wait();
		const counts = (x: Harness) => x.ed.deck.pages.map((p) => p.elements.length);
		expect(counts(h)).toEqual([2, 1]);
		expect(counts(h)).toEqual(counts(o));
	});
});
