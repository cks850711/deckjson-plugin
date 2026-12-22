// @vitest-environment happy-dom
/* Tests added after the stage 4 mutation run (W17): the page panel's transition rows and what each
 * of its changed fields answers (K44, K25). */
import { describe, expect, it } from "vitest";
import { mount } from "../../src/editor/index";
import { pageChange, pagePressed } from "../../src/editor/props-page";
import { cleanUp, file, open, openPage, pageOf, press, role, wait } from "./page-props-helpers";

cleanUp();

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
const field = (r: string, value = "", checked = false): Field => {
	const n = document.createElement("input");
	n.dataset.role = r;
	n.value = value;
	n.type = checked ? "checkbox" : "text";
	n.checked = checked;
	return n;
};

describe("W17 what a changed field of the page panel answers", () => {
	it("W17 every field of the page panel is taken (true) and does what it says, and a field of any other role is not (false)", async () => {
		const h = await open();
		await openPage(h, 1);
		const page = (): Record<string, unknown> => pageOf(h.ed, 1);
		const take = async (n: Field): Promise<boolean> => {
			const took = pageChange(h.ed, n);
			await wait(20);
			return took;
		};
		expect(await take(field("page-skip", "", true))).toBe(true);
		expect(page().skip).toBe(true);
		expect(await take(field("page-no-master", "", true))).toBe(true);
		expect(page().noMaster).toBe(true);
		expect(await take(field("page-section", "", false))).toBe(true);
		expect(page().section).toBeUndefined();
		expect(await take(field("page-section", "", true))).toBe(true);
		expect(typeof page().section).toBe("string");
		expect(await take(field("page-section-name", "Part A"))).toBe(true);
		expect(page().section).toBe("Part A");
		expect(await take(field("page-notes", "say it"))).toBe(true);
		expect(page().notes).toBe("say it");
		expect(await take(field("page-transition", "wipe"))).toBe(true);
		expect(page().transition).toEqual({ type: "wipe" });
		expect(await take(field("page-transition", "morph"))).toBe(true);
		expect(await take(field("page-transition-dur", "700"))).toBe(true);
		expect(page().transition).toEqual({ type: "morph", dur: 700 });
		expect(await take(field("something-else", "x"))).toBe(false);
		expect(pageChange(h.ed, document.createElement("input"))).toBe(false);
	});

	it("W17 the box shows what the page really got: a typed duration is clamped and the box says the clamped one", async () => {
		const h = await open();
		pageChange(h.ed, field("page-transition", "morph"));
		await wait(20);
		const box = field("page-transition-dur", "5");
		pageChange(h.ed, box);
		await wait(20);
		expect(pageOf(h.ed, 0).transition).toEqual({ type: "morph", dur: 100 });
		expect(box.value).toBe("100");
		const high = field("page-transition-dur", "99999");
		pageChange(h.ed, high);
		await wait(20);
		expect(high.value).toBe("10000");
	});

	it("W17 a duration typed on a page that is not Morph writes nothing and leaves the box as typed", async () => {
		const h = await open();
		pageChange(h.ed, field("page-transition", "fade"));
		await wait(20);
		const box = field("page-transition-dur", "300");
		pageChange(h.ed, box);
		await wait(20);
		expect(pageOf(h.ed, 0).transition).toEqual({ type: "fade" });
		expect(box.value).toBe("300");
	});

	it("W17 the section name box shows the name the page got: a blank one falls back to the page's name, a repeated one gets its suffix", async () => {
		const h = await open();
		await openPage(h, 1);
		const blank = field("page-section-name", "   ");
		pageChange(h.ed, blank);
		await wait(20);
		expect(pageOf(h.ed, 1).section).toBe("intro");
		expect(blank.value).toBe("intro");
		await openPage(h, 3);
		const again = field("page-section-name", "intro");
		pageChange(h.ed, again);
		await wait(20);
		expect(pageOf(h.ed, 3).section).toBe("intro (2)");
		expect(again.value).toBe("intro (2)");
	});

	it("W17 the transition box takes its range and step from the model and the note under it is the Morph note", async () => {
		const h = await open();
		expect(role(h.root, "page-transition-dur")).toBeNull();
		const list = role<HTMLSelectElement>(h.root, "page-transition") as HTMLSelectElement;
		list.value = "morph";
		list.dispatchEvent(new Event("change", { bubbles: true }));
		await wait(20);
		const box = role<HTMLInputElement>(h.root, "page-transition-dur") as HTMLInputElement;
		expect([box.type, box.min, box.max, box.step, box.value]).toEqual(["number", "100", "10000", "100", "600"]);
		expect(box.className).toBe("dje-prop-size");
		expect(role(h.root, "page-transition-note")?.className).toBe("dje-prop-unit");
		expect(role(h.root, "page-transition-note")?.textContent).toContain("Morph");
	});
});

describe("W17 the background picture button", () => {
	it("W17 pressed in a host that cannot pick files it does nothing", async () => {
		const root = document.createElement("div");
		document.body.appendChild(root);
		const ed = await mount(root, { deck: { format: "deckjson", version: 1, pages: [{ id: "p1", elements: [] }] }, lang: "zh", idPrefix: "t", zoom: 1, services: {} });
		const button = role(root, "page-bg-image");
		button?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
		await wait(20);
		expect(ed.deck.pages[0]).not.toHaveProperty("bgImage");
		ed.destroy();
	});

	it("W17 a file of another kind is refused with a notice, and a host with no notice service is not troubled", async () => {
		const h = await open();
		h.files.push(file("40x20", "a.gif", "image/gif"));
		await press(h, "page-bg-image");
		await wait(20);
		expect(h.notices).toEqual(["只能插入 PNG 或 JPEG 圖片"]);
		const root = document.createElement("div");
		document.body.appendChild(root);
		const quiet = await mount(root, { deck: { format: "deckjson", version: 1, pages: [{ id: "p1", elements: [] }] }, lang: "zh", idPrefix: "t", zoom: 1, services: { pickFile: () => Promise.resolve(file("40x20", "a.gif", "image/gif")) } });
		role(root, "page-bg-image")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
		await wait(20);
		expect(quiet.deck.pages[0]).not.toHaveProperty("bgImage");
		quiet.destroy();
	});

	it("W17 a picture that cannot be read says so and is not set, whatever the host does with notices", async () => {
		const h = await open();
		h.files.push(file("not a picture"));
		await press(h, "page-bg-image");
		await wait(20);
		expect(h.notices).toEqual(["這張圖片讀不出來，沒有設成背景"]);
		expect(pageOf(h.ed, 0)).not.toHaveProperty("bgImage");
		const root = document.createElement("div");
		document.body.appendChild(root);
		const quiet = await mount(root, { deck: { format: "deckjson", version: 1, pages: [{ id: "p1", elements: [] }] }, lang: "zh", idPrefix: "t", zoom: 1, services: { pickFile: () => Promise.resolve(file("not a picture")) } });
		role(root, "page-bg-image")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
		await wait(20);
		expect(quiet.deck.pages[0]).not.toHaveProperty("bgImage");
		quiet.destroy();
	});

	it("W17 the picture goes to the page that was open when the button was pressed, even if another is open when the file arrives", async () => {
		const h = await open();
		let arrive: (f: File) => void = () => undefined;
		(h.ed as unknown as { services: { pickFile: () => Promise<File> } }).services.pickFile = () => new Promise<File>((r) => void (arrive = r));
		await openPage(h, 2);
		await press(h, "page-bg-image");
		await openPage(h, 0);
		arrive(file("40x20"));
		await wait(30);
		expect(pageOf(h.ed, 0)).not.toHaveProperty("bgImage");
		expect(String(pageOf(h.ed, 2).bgImage)).toMatch(/^data:image\/png;base64,/);
	});

	it("W17 a file that arrives after the editor is closed, or after its page is gone, changes nothing and throws nothing", async () => {
		const stray: unknown[] = [];
		const onStray = (e: unknown): void => void stray.push(e);
		process.on("unhandledRejection", onStray);
		try {
			const closed = await open();
			let arrive: (f: File) => void = () => undefined;
			(closed.ed as unknown as { services: { pickFile: () => Promise<File> } }).services.pickFile = () => new Promise<File>((r) => void (arrive = r));
			await press(closed, "page-bg-image");
			closed.ed.destroy();
			arrive(file("40x20"));
			await wait(30);
			expect(pageOf(closed.ed, 0)).not.toHaveProperty("bgImage");

			const gone = await open();
			(gone.ed as unknown as { services: { pickFile: () => Promise<File> } }).services.pickFile = () => new Promise<File>((r) => void (arrive = r));
			await openPage(gone, 4);
			await press(gone, "page-bg-image");
			gone.ed.deck.pages.splice(4, 1);
			arrive(file("40x20"));
			await wait(30);
			expect(gone.ed.deck.pages.every((p) => !("bgImage" in p) || p.id === "p4")).toBe(true);
			await wait(10);
			expect(stray).toEqual([]);
		} finally {
			process.off("unhandledRejection", onStray);
		}
	});
});

describe("W17 the rest of the page panel", () => {
	it("W17 a blank section name on a page with no name falls back to the word for a section, in each language", async () => {
		for (const [lang, word] of [["zh", "章節"], ["en", "Section"]] as const) {
			const h = await open({ lang });
			await openPage(h, 4);
			pageChange(h.ed, field("page-section", "", true));
			await wait(20);
			const blank = field("page-section-name", " ");
			pageChange(h.ed, blank);
			await wait(20);
			expect(pageOf(h.ed, 4).section).toBe(word);
			expect(blank.value).toBe(word);
		}
	});

	it("W17 the duration box is named, and a duration typed where the page has no transition at all raises nothing", async () => {
		const stray: unknown[] = [];
		const onStray = (e: unknown): void => void stray.push(e);
		process.on("unhandledRejection", onStray);
		try {
			const h = await open();
			const list = role<HTMLSelectElement>(h.root, "page-transition") as HTMLSelectElement;
			list.value = "morph";
			list.dispatchEvent(new Event("change", { bubbles: true }));
			await wait(20);
			expect(role(h.root, "page-transition-dur")?.title).toBe("時長");
			const box = field("page-transition-dur", "250");
			await openPage(h, 1);
			pageChange(h.ed, box);
			await wait(30);
			expect(pageOf(h.ed, 1).transition ?? null).toBeNull();
			expect(box.value).toBe("250");
			expect(stray).toEqual([]);
		} finally {
			process.off("unhandledRejection", onStray);
		}
	});

	it("W17 the panel's buttons are taken (true) and anything else is not", async () => {
		const h = await open();
		expect(pagePressed(h.ed, "page-bg-clear")).toBe(true);
		expect(pagePressed(h.ed, "page-bg-image")).toBe(true);
		expect(pagePressed(h.ed, "nothing-here")).toBe(false);
	});
});
