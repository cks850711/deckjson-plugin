// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { behavior, calls } from "./snapshot-fake";
import { cleanUp, deck, format, modalOpen, open, openPage, press, role, scaleTo, text, text0, wait, zipNames, zipText } from "./snapshot-helpers";

vi.mock("../../src/core/render/raster", async (importOriginal) => {
	const real = await importOriginal<typeof import("../../src/core/render/raster")>();
	const { fakeRasterize } = await import("./snapshot-fake");
	return { ...real, rasterizeSvg: fakeRasterize };
});

cleanUp();

const many = (n: number) => deck({ title: "many", stage: { w: 640, h: 360 }, pages: Array.from({ length: n }, (_, i) => ({ id: `q${String(i)}`, bg: "FFFFFF", elements: [text(`e${String(i)}`, `slide ${String(i + 1)}`)] })) });

describe("K40 the picture of this page", () => {
	it("K40 the default is a PNG at twice the size, named after the deck and the page, and handed to the shell", async () => {
		const h = await open();
		await press(h, "snap-open");
		await press(h, "snap-current");
		expect(h.saved.map((s) => s.name)).toEqual(["mine-1.png"]);
		expect(h.saved[0]?.blob.type).toBe("image/png");
		expect(calls.map((c) => [c.w, c.h, c.format])).toEqual([[2560, 1440, "png"]]);
		expect(await text0(h.saved[0]?.blob as Blob)).toBe("picture 1 png");
	});

	it("K40 every format and resolution gives the right size, extension and type", async () => {
		const h = await open();
		for (const [fmt, ext] of [["png", "png"], ["jpeg", "jpg"]] as const) {
			for (const sc of [1, 2, 3]) {
				await press(h, "snap-open");
				await format(h, fmt);
				scaleTo(h, sc);
				await press(h, "snap-current");
				const got = h.saved[h.saved.length - 1];
				expect(got?.name).toBe(`mine-1.${ext}`);
				expect(got?.blob.type).toBe(fmt === "png" ? "image/png" : "image/jpeg");
				expect(calls[calls.length - 1]).toMatchObject({ w: 1280 * sc, h: 720 * sc, format: fmt });
			}
		}
		expect(h.saved).toHaveLength(6);
	});

	it("K40 the page that is open is the one drawn, with its number in the name, not padded", async () => {
		const h = await open({ deck: many(11) });
		await openPage(h, 9);
		await press(h, "snap-open");
		await press(h, "snap-current");
		expect(h.saved.map((s) => s.name)).toEqual(["many-10.png"]);
		expect(calls[0]?.svg).toContain("slide 10");
		expect(calls[0]?.svg).not.toContain("slide 1<");
	});

	it("K40 a JPEG lies on the colour of its page", async () => {
		const h = await open();
		await openPage(h, 1);
		await press(h, "snap-open");
		await format(h, "jpeg");
		await press(h, "snap-current");
		expect(calls[0]).toMatchObject({ format: "jpeg", bg: "FFF3BF" });
	});

	it("K40 a deck of another stage size gives pictures of that size times the resolution", async () => {
		const h = await open({ deck: deck({ stage: { w: 960, h: 540 } }) });
		await press(h, "snap-open");
		scaleTo(h, 3);
		await press(h, "snap-current");
		expect(calls[0]).toMatchObject({ w: 2880, h: 1620 });
	});

	it("K40 the dialog closes when the picture is taken, and the choices are kept for the next one", async () => {
		const h = await open();
		await press(h, "snap-open");
		await format(h, "jpeg");
		scaleTo(h, 1);
		await press(h, "snap-current");
		expect(modalOpen(h)).toBe(false);
		await press(h, "snap-open");
		expect((role(h.root, "snap-scale") as HTMLSelectElement).value).toBe("1");
		await press(h, "snap-current");
		expect(h.saved.map((s) => s.name)).toEqual(["mine-1.jpg", "mine-1.jpg"]);
	});

	it("K40 two pictures in a row are two files in order", async () => {
		const h = await open();
		await press(h, "snap-open");
		await press(h, "snap-current");
		await openPage(h, 1);
		await press(h, "snap-open");
		await format(h, "jpeg");
		await press(h, "snap-current");
		expect(h.saved.map((s) => s.name)).toEqual(["mine-1.png", "mine-2.jpg"]);
	});

	it("K40 the picture is of the deck as it is saved, with the master under the page, also while the master is edited", async () => {
		const h = await open();
		h.ed.setMasterEdit(true);
		await h.ed.render();
		await press(h, "snap-open");
		await press(h, "snap-current");
		expect(calls[0]?.svg).toContain("page one");
		expect(calls[0]?.svg).toContain("from the master");
		expect(h.ed.masterEdit).toBe(true);
	});
});

describe("K40 all the pages in one zip", () => {
	it("K40 every page gets a picture in the zip, the page that is not shown too, in page order with two-digit numbers", async () => {
		const h = await open();
		await press(h, "snap-open");
		await press(h, "snap-all");
		expect(h.saved.map((s) => s.name)).toEqual(["mine-snapshots.zip"]);
		expect(h.saved[0]?.blob.type).toBe("application/zip");
		expect(await zipNames(h.saved[0]?.blob as Blob)).toEqual(["mine-01.png", "mine-02.png", "mine-03.png"]);
		expect(calls.map((c) => [c.w, c.h])).toEqual([[2560, 1440], [2560, 1440], [2560, 1440]]);
		expect(calls[1]?.svg).toContain("page two");
	});

	it("K40 the pictures in the zip are the ones the drawing step made, each in its own entry", async () => {
		const h = await open();
		await press(h, "snap-open");
		await press(h, "snap-all");
		const blob = h.saved[0]?.blob as Blob;
		expect(await zipText(blob, "mine-01.png")).toBe("picture 1 png");
		expect(await zipText(blob, "mine-03.png")).toBe("picture 3 png");
	});

	it("K40 JPG and the other resolutions go into the zip too", async () => {
		const h = await open();
		await press(h, "snap-open");
		await format(h, "jpeg");
		scaleTo(h, 1);
		await press(h, "snap-all");
		expect(await zipNames(h.saved[0]?.blob as Blob)).toEqual(["mine-01.jpg", "mine-02.jpg", "mine-03.jpg"]);
		expect(calls.map((c) => [c.format, c.w, c.bg])).toEqual([["jpeg", 1280, "E7F5FF"], ["jpeg", 1280, "FFF3BF"], ["jpeg", 1280, "D3F9D8"]]);
	});

	it("K40 eleven pages are numbered 01 to 11", async () => {
		const h = await open({ deck: many(11) });
		await press(h, "snap-open");
		await press(h, "snap-all");
		const names = await zipNames(h.saved[0]?.blob as Blob);
		expect(names).toHaveLength(11);
		expect(names[0]).toBe("many-01.png");
		expect(names[9]).toBe("many-10.png");
		expect(names[10]).toBe("many-11.png");
	});

	it("K40 a deck without a title is named after the title opening gives it", async () => {
		const h = await open({ deck: deck({ title: "" }) });
		const title = String(h.ed.deck.title);
		expect(title).not.toBe("");
		await press(h, "snap-open");
		await press(h, "snap-all");
		expect(h.saved[0]?.name).toBe(`${title}-snapshots.zip`);
		expect((await zipNames(h.saved[0]?.blob as Blob))[0]).toBe(`${title}-01.png`);
	});

	it("K40 the button says it is working and cannot be pressed again until it is done, then it is as before", async () => {
		const h = await open();
		let release: () => void = () => undefined;
		behavior.gate = new Promise<void>((r) => {
			release = r;
		});
		await press(h, "snap-open");
		await press(h, "snap-all");
		const btn = role<HTMLButtonElement>(h.root, "snap-all");
		expect(btn?.textContent).toBe("匯出中…");
		expect(btn?.disabled).toBe(true);
		release();
		await wait(100);
		expect(btn?.textContent).toBe("全部（zip）");
		expect(btn?.disabled).toBe(false);
		expect(h.saved).toHaveLength(1);
	});

	it("K40 the dialog closes when the zip is taken, and a single picture and then a zip are two files in order", async () => {
		const h = await open();
		await press(h, "snap-open");
		await press(h, "snap-current");
		await press(h, "snap-open");
		await press(h, "snap-all");
		expect(modalOpen(h)).toBe(false);
		expect(h.saved.map((s) => s.name)).toEqual(["mine-1.png", "mine-snapshots.zip"]);
	});

	it("K40 the zip is made from the deck as it was when the button was pressed, whatever is edited meanwhile", async () => {
		const h = await open();
		let release: () => void = () => undefined;
		behavior.gate = new Promise<void>((r) => {
			release = r;
		});
		await press(h, "snap-open");
		await press(h, "snap-all");
		const first = h.ed.deck.pages[0];
		const para = (first?.elements[0] as unknown as { paras: { runs: { text: string }[] }[] }).paras[0]?.runs[0];
		if (para) para.text = "changed meanwhile";
		release();
		await wait(100);
		expect(calls.every((c) => !c.svg.includes("changed meanwhile"))).toBe(true);
	});
});

describe("K40 the snapshot leaves the deck and the screen as they were", () => {
	it("K40 the selection, the page, the zoom, the undo history and the deck are the same afterwards", async () => {
		const h = await open();
		await openPage(h, 1);
		h.ed.setSelection(["t2"]);
		const before = JSON.stringify(h.ed.debugState());
		const undoBefore = h.ed.history.canUndo();
		const zoom = h.ed.zoom;
		await press(h, "snap-open");
		await press(h, "snap-current");
		await press(h, "snap-open");
		await press(h, "snap-all");
		expect(JSON.stringify(h.ed.debugState())).toBe(before);
		expect(h.ed.history.canUndo()).toBe(undoBefore);
		expect(h.ed.zoom).toBe(zoom);
	});

	it("K40 the slide on screen is not redrawn and no helper node stays in the document", async () => {
		const h = await open();
		const slide = h.ed.layout.host.firstElementChild;
		const children = document.body.children.length;
		await press(h, "snap-open");
		await press(h, "snap-all");
		expect(h.ed.layout.host.firstElementChild).toBe(slide);
		expect(document.body.children.length).toBe(children);
	});
});

describe("K40 when the snapshot cannot be made", () => {
	it("K40 a shell that cannot save files gets a message and nothing is drawn", async () => {
		const h = await open({ services: (x) => ({ notify: (m: string) => void x.notices.push(m) }) });
		await press(h, "snap-open");
		await press(h, "snap-current");
		expect(h.notices).toEqual(["目前的環境不能存檔，沒有輸出快照"]);
		expect(calls).toEqual([]);
		expect(modalOpen(h)).toBe(false);
	});

	it("K40 with no services at all nothing breaks", async () => {
		const h = await open({ services: () => ({}) });
		await press(h, "snap-open");
		await press(h, "snap-all");
		expect(calls).toEqual([]);
		expect(role<HTMLButtonElement>(h.root, "snap-all")?.disabled).toBe(false);
	});

	it("K40 when drawing fails the person is told why, nothing is saved, and the zip button comes back", async () => {
		const h = await open();
		behavior.fail = new Error("canvas is too big");
		await press(h, "snap-open");
		await press(h, "snap-all");
		expect(h.saved).toEqual([]);
		expect(h.notices).toEqual(["快照輸出失敗：canvas is too big"]);
		const btn = role<HTMLButtonElement>(h.root, "snap-all");
		expect(btn?.disabled).toBe(false);
		expect(btn?.textContent).toBe("全部（zip）");
		await press(h, "snap-open");
		await press(h, "snap-current");
		expect(h.notices).toHaveLength(2);
	});

	it("K40 when the shell fails to save, the person is told", async () => {
		const h = await open({ services: (x) => ({ saveFile: () => Promise.reject(new Error("disk full")), notify: (m: string) => void x.notices.push(m) }) });
		await press(h, "snap-open");
		await press(h, "snap-current");
		expect(h.notices).toEqual(["快照輸出失敗：disk full"]);
	});

	it("K40 the message is in English when the interface is", async () => {
		const h = await open({ lang: "en" });
		behavior.fail = new Error("boom");
		await press(h, "snap-open");
		await press(h, "snap-current");
		expect(h.notices).toEqual(["Snapshot failed: boom"]);
	});

	it("K40 a deck with a title that has a slash does not make a folder name", async () => {
		const h = await open({ deck: deck({ title: "Q1/Q2: plan" }) });
		await press(h, "snap-open");
		await press(h, "snap-current");
		expect(h.saved[0]?.name).toBe("Q1_Q2_ plan-1.png");
	});
});
