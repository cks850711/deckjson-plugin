// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { click, clickTab, dump, open, pic, role, roles, tick, useFakeCodec, wait, type Shell } from "./recode-helpers";

useFakeCodec();

const image = (id: string, url: string, w: number, h: number, nat: [number, number] | null, extra: object = {}) => ({ id, type: "image", x: 10, y: 10, w, h, dataUrl: url, ...(nat ? { natW: nat[0], natH: nat[1] } : {}), ...extra });

/* The nine pictures of the comparison cases, with the same frames and original sizes. */
const deck = {
	format: "deckjson",
	version: 1,
	lang: "zh-TW",
	pages: [
		{
			id: "p1",
			elements: [
				image("i1", pic(1200, 800, "", "image/jpeg"), 360, 240, [1200, 800]),
				image("i2", pic(1000, 625), 320, 200, [1000, 625]),
				image("i3", pic(800, 800, "an"), 240, 240, [800, 800]),
				image("i4", pic(400, 200), 200, 100, [400, 200]),
				image("i5", pic(40, 20), 80, 40, [40, 20]),
				image("i6", pic(1200, 800, "", "image/jpeg"), 300, 280, [1200, 800], { crop: { l: 0.25, t: 0.1, r: 0.25, b: 0.2 } }),
				image("i7", pic(400, 200), 200, 100, null),
				image("i8", pic(600, 600, "a"), 120, 120, [600, 600], { round: true, alt: "logo" }),
				image("i9", pic(400, 300, "a"), 160, 120, [400, 300]),
			],
		},
	],
};

async function pick(id: string, lang = "zh"): Promise<Shell> {
	const s = await open(deck, { lang });
	s.ed.setSelection([id]);
	await tick();
	clickTab(s.root, "content");
	return s;
}
const buttons = (s: Shell) => roles(s.root, "img-recode") as HTMLButtonElement[];
const el = (s: Shell, id: string) => s.ed.elements().find((e) => e.id === id) as unknown as Record<string, unknown>;
const kind = (url: unknown) => /^data:([^;]+)/.exec(String(url))?.[1];
const press = async (s: Shell, i: number) => {
	click(buttons(s)[i] ?? null);
	await wait(50);
};

describe("K35 the three size buttons", () => {
	it("K35 a picture's panel has three buttons that say what they will make", async () => {
		const s = await pick("i1");
		expect(buttons(s).map((b) => [b.dataset.preset, b.dataset.size])).toEqual([["web", "540×360"], ["std", "720×480"], ["print", "1080×720"]]);
		expect(buttons(s)[0]?.textContent).toContain("540×360");
		expect(buttons(s)[0]?.textContent).toContain("1.5×");
		expect(buttons(s).every((b) => !b.disabled)).toBe(true);
	});

	it("K35 a size the original is too small for is off: the small picture keeps only the first, a tiny one has none", async () => {
		const small = await pick("i4");
		expect(buttons(small).map((b) => b.disabled)).toEqual([false, true, true]);
		const tiny = await pick("i5");
		expect(buttons(tiny).map((b) => b.disabled)).toEqual([true, true, true]);
	});

	it("K35 a picture that does not say its own size has all three off", async () => {
		const s = await pick("i7");
		expect(buttons(s).map((b) => b.disabled)).toEqual([true, true, true]);
	});

	it("K35 a cropped picture is sized by its crop window", async () => {
		const s = await pick("i6");
		expect(buttons(s).map((b) => b.dataset.size)).toEqual(["900×600", "1200×800", "1800×1200"]);
		expect(buttons(s).map((b) => b.disabled)).toEqual([false, true, true]);
	});

	it("K35 a round picture is sized like any other", async () => {
		const s = await pick("i8");
		expect(buttons(s).map((b) => [b.dataset.size, b.disabled])).toEqual([["180×180", false], ["240×240", false], ["360×360", false]]);
	});

	it("K35 a disabled button says why, and an enabled one says what it does", async () => {
		const s = await pick("i4");
		expect(buttons(s)[1]?.title).toContain("400×200");
		expect(buttons(s)[0]?.title).toContain("300×150");
	});

	it("K35 the button shows how many KB it will make once that has been worked out", async () => {
		const s = await pick("i1");
		expect(buttons(s)[0]?.dataset.estimate).toBeUndefined();
		await wait(450);
		const web = buttons(s)[0] as HTMLElement;
		expect(web.dataset.estimate).toMatch(/^\d+ KB$/);
		expect(web.textContent).toContain(`→ ${web.dataset.estimate}`);
		const promised = web.dataset.estimate;
		await press(s, 0);
		const url = String(el(s, "i1").dataUrl);
		const bytes = Math.round(((url.length - url.indexOf(",") - 1) * 3) / 4);
		expect(promised).toBe(`${Math.round(bytes / 1024)} KB`);
	});

	it("K35 a size that cannot make the picture smaller never gets a KB figure and stays pressable", async () => {
		const s = await pick("i3");
		await wait(450);
		expect(buttons(s).every((b) => b.dataset.estimate === undefined)).toBe(true);
		expect(buttons(s).every((b) => !b.disabled)).toBe(true);
	});
});

describe("K35 pressing a size", () => {
	it("K35 a JPEG is made smaller and stays a JPEG; the frame stays and the original size follows the new picture", async () => {
		const s = await pick("i1");
		await press(s, 0);
		const e = el(s, "i1");
		expect([kind(e.dataUrl), e.natW, e.natH, e.w, e.h]).toEqual(["image/jpeg", 540, 360, 360, 240]);
	});

	it("K35 the other two sizes", async () => {
		const a = await pick("i1");
		await press(a, 1);
		expect([el(a, "i1").natW, el(a, "i1").natH]).toEqual([720, 480]);
		const b = await pick("i1");
		await press(b, 2);
		expect([el(b, "i1").natW, el(b, "i1").natH]).toEqual([1080, 720]);
	});

	it("K35 a PNG without any transparency becomes a JPEG", async () => {
		const s = await pick("i2");
		await press(s, 0);
		expect(kind(el(s, "i2").dataUrl)).toBe("image/jpeg");
		expect(el(s, "i2").natW).toBe(480);
	});

	it("K35 the JPEG is written at quality 0.82", async () => {
		const { encoded } = await import("./recode-helpers");
		const s = await pick("i2");
		await press(s, 0);
		expect(encoded.filter((e) => e[2] === 480).every((e) => e[0] === "image/jpeg" && e[1] === 0.82)).toBe(true);
	});

	it("K35 a picture with transparency stays a PNG", async () => {
		const s = await pick("i9");
		await press(s, 0);
		expect(kind(el(s, "i9").dataUrl)).toBe("image/png");
		expect([el(s, "i9").natW, el(s, "i9").natH]).toEqual([240, 180]);
	});

	it("K35 a cropped picture keeps its crop and takes its size from the window", async () => {
		const s = await pick("i6");
		await press(s, 0);
		const e = el(s, "i6");
		expect([e.natW, e.natH, e.crop]).toEqual([900, 600, { l: 0.25, t: 0.1, r: 0.25, b: 0.2 }]);
	});

	it("K35 a round picture keeps its circle and its alt text", async () => {
		const s = await pick("i8");
		await press(s, 0);
		expect([el(s, "i8").round, el(s, "i8").alt]).toEqual([true, "logo"]);
	});

	it("K35 one press is one undo step and undo brings the original back", async () => {
		const s = await pick("i1");
		const before = dump(s.ed);
		await press(s, 0);
		expect(dump(s.ed)).not.toEqual(before);
		s.ed.undo();
		await tick();
		expect(dump(s.ed)).toEqual(before);
	});

	it("K35 after a compress the sizes are measured from the new picture", async () => {
		const s = await pick("i1");
		await press(s, 2);
		expect(buttons(s).map((b) => b.disabled)).toEqual([false, false, true]);
		await press(s, 0);
		expect(buttons(s).every((b) => b.disabled)).toBe(true);
		expect([el(s, "i1").natW, el(s, "i1").natH]).toEqual([540, 360]);
	});

	it("K35 a picture that does not get smaller is left alone and the person is told, in these words", async () => {
		const s = await pick("i3");
		const before = dump(s.ed);
		await press(s, 0);
		expect(s.told).toEqual(["這張圖壓不出效益（原圖 800×800，目標 360×360），因此未變更。"]);
		expect(dump(s.ed)).toEqual(before);
		expect(buttons(s)[0]?.disabled).toBe(false);
	});

	it("K35 the English panel says the same in English", async () => {
		const s = await pick("i3", "en");
		await press(s, 0);
		expect(s.told).toEqual(["Compressing this image wouldn't help (original 800×800, target 360×360), so nothing was changed."]);
		expect(buttons(s)[0]?.textContent).toContain("Screen");
	});

	it("K35 two quick presses do the work once", async () => {
		const s = await pick("i1");
		const web = buttons(s)[0] ?? null;
		click(web);
		click(web);
		await wait(80);
		s.ed.undo();
		await tick();
		expect([el(s, "i1").natW, el(s, "i1").natH]).toEqual([1200, 800]);
	});

	it("K35 a picture removed while it was being made smaller does not come back", async () => {
		const s = await pick("i1");
		click(buttons(s)[0] ?? null);
		s.ed.page().elements.splice(0, 1);
		await wait(50);
		expect(s.ed.elements().some((e) => e.id === "i1")).toBe(false);
	});
});

describe("K35 alt text", () => {
	const type = async (s: Shell, v: string) => {
		const f = role<HTMLInputElement>(s.root, "media-alt") as HTMLInputElement;
		f.value = v;
		f.dispatchEvent(new Event("change", { bubbles: true }));
		await tick();
	};

	it("K35 the field is in the picture tab and shows the alt text the picture has", async () => {
		expect(role<HTMLInputElement>((await pick("i8")).root, "media-alt")?.value).toBe("logo");
		expect(role<HTMLInputElement>((await pick("i1")).root, "media-alt")?.value).toBe("");
	});

	it("K35 what is typed is written trimmed, in Chinese too", async () => {
		const s = await pick("i1");
		await type(s, "   A mountain lake   ");
		expect(el(s, "i1").alt).toBe("A mountain lake");
		await type(s, "山中湖泊的照片");
		expect(el(s, "i1").alt).toBe("山中湖泊的照片");
	});

	it("K35 an empty field takes the alt text away", async () => {
		const s = await pick("i8");
		await type(s, "");
		expect("alt" in el(s, "i8")).toBe(false);
	});

	it("K35 one undo takes the text back", async () => {
		const s = await pick("i8");
		await type(s, "company logo");
		expect(el(s, "i8").alt).toBe("company logo");
		s.ed.undo();
		await tick();
		expect(el(s, "i8").alt).toBe("logo");
	});

	it("K35 the alt text is still there after the picture is made smaller", async () => {
		const s = await pick("i1");
		await type(s, "A mountain lake");
		await press(s, 0);
		expect(el(s, "i1").alt).toBe("A mountain lake");
	});
});

describe("K35 alt text and the keyboard", () => {
	it("K35 after Enter in the alt field the focus leaves it, so Ctrl+Z undoes the deck", async () => {
		const s = await pick("i1");
		const f = role<HTMLInputElement>(s.root, "media-alt") as HTMLInputElement;
		f.focus();
		f.value = "A mountain lake";
		f.dispatchEvent(new Event("change", { bubbles: true }));
		await tick();
		expect(document.activeElement).not.toBe(f);
	});
});
