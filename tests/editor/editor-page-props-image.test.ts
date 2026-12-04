// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { cleanUp, click, file, open, openPage, pageOf, press, role, swatch, undo, wait } from "./page-props-helpers";

cleanUp();

describe("K25 background picture", () => {
	it("K25 a PNG becomes the page's background and the clear button shows up, with no new element", async () => {
		const h = await open();
		h.files.push(file("40x20"));
		await press(h, "page-bg-image");
		await wait();
		expect(String(pageOf(h.ed, 0).bgImage)).toMatch(/^data:image\/png;base64,/);
		expect(role(h.root, "page-bg-clear")).not.toBeNull();
		expect((pageOf(h.ed, 0).elements as unknown[]).length).toBe(1);
	});

	it("K25 a JPEG works the same", async () => {
		const h = await open();
		h.files.push(file("40x20", "p.jpg", "image/jpeg"));
		await press(h, "page-bg-image");
		await wait();
		expect(String(pageOf(h.ed, 0).bgImage)).toMatch(/^data:image\/jpeg;base64,/);
	});

	it("K25 the picker is asked for PNG and JPEG", async () => {
		const h = await open();
		const asked: string[] = [];
		const ed = h.ed as unknown as { services: { pickFile: (a: string) => Promise<null> } };
		ed.services.pickFile = (a) => {
			asked.push(a);
			return Promise.resolve(null);
		};
		await press(h, "page-bg-image");
		expect(asked).toEqual(["image/png,image/jpeg"]);
	});

	it("K25 picking again replaces the picture, one undo step each", async () => {
		const h = await open();
		h.files.push(file("40x20"), file("30x60"));
		await press(h, "page-bg-image");
		await wait();
		const first = pageOf(h.ed, 0).bgImage;
		await press(h, "page-bg-image");
		await wait();
		expect(pageOf(h.ed, 0).bgImage).not.toBe(first);
		await undo(h);
		expect(pageOf(h.ed, 0).bgImage).toBe(first);
		await undo(h);
		expect(pageOf(h.ed, 0).bgImage).toBeUndefined();
	});

	it("K25 clearing deletes the key, keeps the colour, hides the button and can be undone", async () => {
		const h = await open();
		await openPage(h, 3);
		await press(h, "page-bg-color");
		await swatch(h, "1F3A5F");
		await press(h, "page-bg-clear");
		expect("bgImage" in pageOf(h.ed, 3)).toBe(false);
		expect(pageOf(h.ed, 3).bg).toBe("1F3A5F");
		expect(role(h.root, "page-bg-clear")).toBeNull();
		await undo(h);
		expect(pageOf(h.ed, 3).bgImage).toBe("data:image/png;base64,AAAA");
		expect(role(h.root, "page-bg-clear")).not.toBeNull();
	});

	it("K25 cancelling the picker changes nothing and leaves no undo step", async () => {
		const h = await open();
		await press(h, "page-bg-image");
		await wait();
		expect("bgImage" in pageOf(h.ed, 0)).toBe(false);
		expect(h.ed.history.canUndo()).toBe(false);
	});

	it("K25 a file that is not a PNG or a JPEG is refused with a message and changes nothing", async () => {
		const h = await open();
		h.files.push(file("40x20", "a.gif", "image/gif"));
		await press(h, "page-bg-image");
		await wait();
		expect("bgImage" in pageOf(h.ed, 0)).toBe(false);
		expect(h.notices).toEqual(["只能插入 PNG 或 JPEG 圖片"]);
		expect(h.ed.history.canUndo()).toBe(false);
	});

	it("K25 a picture that cannot be read is refused with a message and changes nothing", async () => {
		const h = await open();
		h.files.push(file("bad"));
		await press(h, "page-bg-image");
		await wait();
		expect("bgImage" in pageOf(h.ed, 0)).toBe(false);
		expect(h.notices.length).toBe(1);
		expect(h.ed.history.canUndo()).toBe(false);
	});

	it("K25 the picture goes on the page that was open when it was picked, even if the page changed meanwhile", async () => {
		const h = await open();
		let release: (f: File) => void = () => undefined;
		(h.ed as unknown as { services: { pickFile: () => Promise<File> } }).services.pickFile = () => new Promise<File>((r) => (release = r));
		click(role(h.root, "page-bg-image"));
		await openPage(h, 2);
		release(file("40x20"));
		await wait();
		await wait();
		expect(pageOf(h.ed, 0).bgImage).toBeDefined();
		expect(pageOf(h.ed, 2).bgImage).toBeUndefined();
	});
});
