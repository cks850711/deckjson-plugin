// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { check, cleanUp, el, enter, open, pick, press, role, tab, tick, value } from "./layout-helpers";

cleanUp();

const SHADOW = ["shadow-toggle", "shadow-color", "shadow-blur", "shadow-offset", "shadow-angle", "shadow-opacity"];
const effects = async (id: string): Promise<{ root: HTMLDivElement; ed: Awaited<ReturnType<typeof open>>["ed"] }> => {
	const h = await open();
	await pick(h.root, id);
	await tab(h.root, "effects");
	return h;
};

describe("K16 the effects tab holds the link and the shadow of the whole object", () => {
	it("K16 a shape shows the link field and the shadow switch; the tooltip and the shadow fields wait for a link and a shadow", async () => {
		const { root } = await effects("s1");
		expect(role(root, "object-link")).not.toBeNull();
		expect(role(root, "object-link-tip")).toBeNull();
		expect(role(root, "shadow-toggle")).not.toBeNull();
		for (const r of SHADOW.slice(1)) expect(role(root, r), r).toBeNull();
		expect(role(root, "pos-x")).toBeNull();
	});

	it("K16 which kind of element has which: a text box only the shadow, a picture both, a line only the link", async () => {
		const have = async (id: string): Promise<string[]> => {
			const { root } = await effects(id);
			const r = ["object-link", "shadow-toggle"].filter((x) => role(root, x));
			root.remove();
			return r;
		};
		expect(await have("t1")).toEqual(["shadow-toggle"]);
		expect(await have("im1")).toEqual(["object-link", "shadow-toggle"]);
		expect(await have("l1")).toEqual(["object-link"]);
		expect(await have("s2")).toEqual(["object-link", "shadow-toggle"]);
	});
});

describe("K16 object link and tooltip", () => {
	it("K16 an address is set on the whole shape, and the field shows it", async () => {
		const { root, ed } = await effects("s1");
		await enter(root, "object-link", "https://example.com/page");
		expect(el(ed, "s1").link).toEqual({ url: "https://example.com/page" });
		expect(value(root, "object-link")).toBe("https://example.com/page");
		expect(role(root, "object-link-tip")).not.toBeNull();
	});

	it("K16 # and a number links to that page", async () => {
		const { root, ed } = await effects("s1");
		await enter(root, "object-link", "#3");
		expect(el(ed, "s1").link).toEqual({ slide: 3 });
		expect(value(root, "object-link")).toBe("#3");
	});

	it("K16 a tooltip is added to a link, kept when the link changes, removed alone and removed with the link", async () => {
		const { root, ed } = await effects("s1");
		await enter(root, "object-link", "https://example.com");
		await enter(root, "object-link-tip", "Tip");
		expect(el(ed, "s1").link).toEqual({ url: "https://example.com", tooltip: "Tip" });
		await enter(root, "object-link", "#2");
		expect(el(ed, "s1").link).toEqual({ slide: 2, tooltip: "Tip" });
		expect(value(root, "object-link-tip")).toBe("Tip");
		await enter(root, "object-link-tip", "");
		expect(el(ed, "s1").link).toEqual({ slide: 2 });
		await enter(root, "object-link-tip", "Again");
		await enter(root, "object-link", "");
		expect("link" in el(ed, "s1")).toBe(false);
		expect(role(root, "object-link-tip")).toBeNull();
	});

	it("K16 a link is one undo step", async () => {
		const { root, ed } = await effects("im1");
		await enter(root, "object-link", "https://example.com/img");
		ed.undo();
		await tick();
		expect("link" in el(ed, "im1")).toBe(false);
	});
});

describe("K16 the native shadow", () => {
	it("K16 the switch writes the default and shows its fields; switching off removes it", async () => {
		const { root, ed } = await effects("s1");
		await check(root, "shadow-toggle", true);
		expect(el(ed, "s1").shadow).toEqual({ blur: 8, offset: 4, angle: 270, color: "808080", opacity: 0.5 });
		expect([value(root, "shadow-blur"), value(root, "shadow-offset"), value(root, "shadow-angle"), value(root, "shadow-opacity")]).toEqual(["8", "4", "270", "50"]);
		await enter(root, "shadow-blur", "20");
		await check(root, "shadow-toggle", false);
		expect("shadow" in el(ed, "s1")).toBe(false);
		expect(role(root, "shadow-blur")).toBeNull();
	});

	it("K16 blur, offset, direction and opacity typed are written, the opacity as 0 to 1", async () => {
		const { root, ed } = await effects("s1");
		await check(root, "shadow-toggle", true);
		await enter(root, "shadow-blur", "20");
		await enter(root, "shadow-offset", "12");
		await enter(root, "shadow-angle", "45");
		await enter(root, "shadow-opacity", "30");
		expect(el(ed, "s1").shadow).toEqual({ blur: 20, offset: 12, angle: 45, color: "808080", opacity: 0.3 });
	});

	it("K16 values out of range are held to it, and the field shows the held value", async () => {
		const { root, ed } = await effects("s1");
		await check(root, "shadow-toggle", true);
		await enter(root, "shadow-blur", "500");
		await enter(root, "shadow-opacity", "250");
		await enter(root, "shadow-angle", "400");
		expect(el(ed, "s1").shadow).toMatchObject({ blur: 100, opacity: 1, angle: 359 });
		expect([value(root, "shadow-blur"), value(root, "shadow-opacity"), value(root, "shadow-angle")]).toEqual(["100", "100", "359"]);
		const f = role<HTMLInputElement>(root, "shadow-blur");
		expect([f?.min, f?.max]).toEqual(["0", "100"]);
	});

	it("K16 the colour comes from the palette that opens under the colour button", async () => {
		const { root, ed } = await effects("s1");
		await check(root, "shadow-toggle", true);
		await press(root, "shadow-color");
		expect(role(root, "palette-swatch")).not.toBeNull();
		await press(root, "palette-swatch", ["data-color", "1F3A5F"]);
		expect(el(ed, "s1").shadow).toMatchObject({ color: "1F3A5F" });
		expect(role(root, "palette-swatch")).toBeNull();
	});

	it("K16 a text box and a picture can have a shadow, and the drawn box shows it", async () => {
		const a = await effects("t1");
		await check(a.root, "shadow-toggle", true);
		await enter(a.root, "shadow-offset", "6");
		expect(el(a.ed, "t1").shadow).toMatchObject({ offset: 6 });
		expect(a.root.querySelector<HTMLElement>('.el[data-id="t1"]')?.style.filter).toContain("drop-shadow");
		a.root.remove();
		const b = await effects("im1");
		await check(b.root, "shadow-toggle", true);
		await enter(b.root, "shadow-angle", "90");
		expect(el(b.ed, "im1").shadow).toMatchObject({ angle: 90 });
	});

	it("K16 each change of the shadow is one undo step", async () => {
		const { root, ed } = await effects("s1");
		await check(root, "shadow-toggle", true);
		await enter(root, "shadow-blur", "20");
		ed.undo();
		await tick();
		expect(el(ed, "s1").shadow).toMatchObject({ blur: 8 });
		ed.undo();
		await tick();
		expect("shadow" in el(ed, "s1")).toBe(false);
	});
});

describe("K16 the layout and effects tabs in English", () => {
	it("K16 no Chinese is left on either tab for a shape", async () => {
		const { root } = await open("en");
		await pick(root, "s1");
		const props = role(root, "props") as HTMLElement;
		await check(root, "ratio-lock", true);
		expect(props.textContent).not.toMatch(/[㐀-鿿]/);
		await tab(root, "effects");
		await enter(root, "object-link", "#2");
		await check(root, "shadow-toggle", true);
		expect(props.textContent).not.toMatch(/[㐀-鿿]/);
		for (const n of Array.from(props.querySelectorAll("[title], [placeholder], [aria-label]"))) {
			for (const a of ["title", "placeholder", "aria-label"]) expect(n.getAttribute(a) ?? "", a).not.toMatch(/[㐀-鿿]/);
		}
	});
});
