// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { DASH_KINDS } from "../../src/core/model/constants";
import { adjSliders } from "../../src/core/model/shape-props";
import { LINE_KINDS, SHAPES } from "../../src/core/model/shapes";
import { click, role } from "./chart-helpers";
import { cleanUp, open as openDeck, type Harness, type Rec } from "./deck-helpers";
import { all, chinese, HAN, seen } from "./i18n-helpers";
import { pick, slide, tab } from "./layout-helpers";

cleanUp();

/* I02: the names the core leaves to the editor (shape and category names in the gallery, the names of the
 * yellow dots, the line styles) are English in the English interface and Chinese in the Chinese one. The
 * chart reasons and the shell messages are in editor-i18n-reasons.test.ts. */

describe("I02 the shape gallery", () => {
	async function gallery(lang: string): Promise<{ h: Harness; g: HTMLElement }> {
		const h = await openDeck({ lang });
		click(role(h.root, "add-shape"));
		return { h, g: role(h.root, "shape-gallery") as HTMLElement };
	}
	const heads = (g: HTMLElement): string[] => Array.from(g.querySelectorAll(".dje-gallery-head")).map((n) => n.textContent ?? "");
	/** The name a gallery button shows: its title without the note about yellow dots. */
	const nameOf = (b: HTMLElement): string => b.title.replace(/\s*[(（][^)）]*[)）]$/, "");

	it("I02 the English gallery has no Chinese: every category heading, shape name and tooltip", async () => {
		const { g } = await gallery("en");
		expect(all(g, "shape-option")).toHaveLength(183);
		expect(heads(g)).toHaveLength(10);
		expect(chinese(g)).toEqual([]);
	});

	it("I02 every English shape has its own name, not the preset key, and the names differ from each other", async () => {
		const { g } = await gallery("en");
		const opts = all(g, "shape-option");
		const names = opts.map(nameOf);
		const keys = opts.map((o) => o.dataset.shape ?? "");
		expect(names.filter((n, i) => n === keys[i] || n.trim() === "")).toEqual([]);
		expect(names.filter((n) => !/^[A-Za-z0-9][A-Za-z0-9 ,:'’()-]*$/.test(n))).toEqual([]);
		expect(new Set(names).size).toBeGreaterThan(170);
	});

	it("I02 the English category headings are the eight categories, the lines and the custom geometry, in English", async () => {
		const { g } = await gallery("en");
		const hs = heads(g);
		expect(hs[0]).toMatch(/^Lines? \(6\)$/);
		expect(hs.at(-1)).toMatch(/^Custom geometry \(1\)$/);
		const mid = hs.slice(1, -1).map((s) => s.replace(/ \(\d+\)$/, ""));
		expect(mid).toHaveLength(8);
		expect(new Set(mid).size).toBe(8);
		for (const m of mid) expect(m).toMatch(/^[A-Za-z][A-Za-z ,&]*$/);
	});

	it("I02 the English tooltip of a shape with a yellow dot says so in English", async () => {
		const { g } = await gallery("en");
		const round = all(g, "shape-option").find((o) => o.dataset.shape === "roundRect") as HTMLElement;
		const plain = all(g, "shape-option").find((o) => o.dataset.shape === "rect") as HTMLElement;
		expect(round.title).toContain("Rounded Rectangle");
		expect(round.title).toMatch(/yellow/i);
		expect(plain.title).not.toMatch(/yellow/i);
	});

	it("I02 the Chinese gallery names every shape, line and category in Chinese, never by its preset key", async () => {
		const { g } = await gallery("zh");
		const opts = all(g, "shape-option");
		expect(opts).toHaveLength(183);
		const bad = opts.filter((o) => !HAN.test(nameOf(o)) || nameOf(o) === o.dataset.shape).map((o) => `${o.dataset.shape ?? ""}: ${o.title}`);
		expect(bad).toEqual([]);
		const hs = heads(g);
		expect(hs).toHaveLength(10);
		expect(hs.filter((s) => !HAN.test(s))).toEqual([]);
		expect(new Set(opts.map(nameOf)).size).toBeGreaterThan(170);
	});

	it("I02 the line kinds are named in both languages", async () => {
		const names = (g: HTMLElement): string[] => all(g, "shape-option").filter((o) => (o.dataset.shape ?? "") in LINE_KINDS).map(nameOf);
		const en = names((await gallery("en")).g);
		const zh = names((await gallery("zh")).g);
		expect(en).toHaveLength(Object.keys(LINE_KINDS).length);
		expect(en.filter((n) => HAN.test(n))).toEqual([]);
		expect(zh.filter((n) => !HAN.test(n))).toEqual([]);
		expect(en).toContain("Line");
		expect(zh).toContain("直線");
	});
});

/** Every preset with a yellow dot, each as an element of its own on one page. */
const adjustable = Object.keys(SHAPES).filter((k) => adjSliders({ shape: k, w: 200, h: 120 }).length > 0);
const dotDeck = (): Rec => ({
	format: "deckjson",
	version: 1,
	title: "dots",
	lang: "zh-TW",
	stage: { w: 1280, h: 720 },
	pages: [
		{
			id: "p1",
			elements: [
				...adjustable.map((k) => ({ id: `s-${k}`, type: "shape", shape: k, x: 100, y: 100, w: 200, h: 120, fill: "4D9DE0" })),
				{ id: "e1", type: "shape", shape: "elbow", x: 400, y: 300, w: 240, h: 60, lineColor: "333333", linePt: 2 },
				{ id: "e2", type: "shape", shape: "elbowArrow", x: 400, y: 400, w: 240, h: 60, lineColor: "333333", linePt: 2 },
			],
		},
	],
});

describe("I02 the names of the yellow dots", () => {
	it("I02 the deck covers many presets with yellow dots (guards against testing nothing)", () => {
		expect(adjustable.length).toBeGreaterThan(80);
	});

	/** For one shape: the labels of its sliders and the tooltips of its slider and of the dots drawn on the slide. */
	async function labels(h: Harness, id: string): Promise<{ names: string[]; tips: string[]; sliders: number }> {
		await pick(h.root, id);
		await tab(h.root, "content");
		const sliders = all<HTMLInputElement>(h.root, "adj-slider");
		const names = sliders.map((s) => s.closest(".dje-prop-row")?.querySelector("label")?.textContent ?? "");
		const dots = all(h.root, "adj-handle");
		return { names, tips: [...sliders.map((s) => s.title), ...dots.map((d) => d.title)], sliders: sliders.length };
	}

	it("I02 in the English interface every yellow dot of every shape has an English name and tooltip", async () => {
		const h = await openDeck({ deck: dotDeck(), lang: "en" });
		const bad: string[] = [];
		let total = 0;
		const seenNames = new Set<string>();
		for (const k of adjustable) {
			const r = await labels(h, `s-${k}`);
			total += r.sliders;
			expect(r.sliders, k).toBeGreaterThan(0);
			for (const n of r.names) {
				seenNames.add(n);
				if (HAN.test(n) || n.trim() === "") bad.push(`${k}: label ${n}`);
			}
			for (const t of r.tips) if (HAN.test(t) || t === "") bad.push(`${k}: tooltip ${t}`);
			bad.push(...chinese(h.root.querySelector('[data-role="props"]') ?? h.root).map((s) => `${k}: panel ${s}`));
		}
		expect(bad).toEqual([]);
		expect(total).toBeGreaterThan(100);
		expect(seenNames.has("Corner radius")).toBe(true);
		expect(seenNames.has("Tail X")).toBe(true);
		expect(Array.from(seenNames).some((n) => /^Adjust \d+$/.test(n))).toBe(true);
	});

	it("I02 in the English interface the dots of an elbow line say they bend the line", async () => {
		const h = await openDeck({ deck: dotDeck(), lang: "en" });
		for (const id of ["e1", "e2"]) {
			const r = await labels(h, id);
			expect(r.tips.length, id).toBeGreaterThan(0);
			expect(r.tips.filter((t) => HAN.test(t) || t === "")).toEqual([]);
			expect(r.tips.every((t) => /bend|corner|elbow|adjust/i.test(t))).toBe(true);
		}
	});

	it("I02 in the Chinese interface every yellow dot of every shape is named in Chinese", async () => {
		const h = await openDeck({ deck: dotDeck(), lang: "zh" });
		const bad: string[] = [];
		const seenNames = new Set<string>();
		for (const k of adjustable) {
			const r = await labels(h, `s-${k}`);
			for (const n of r.names) {
				seenNames.add(n);
				if (!HAN.test(n)) bad.push(`${k}: label ${n}`);
			}
			for (const t of r.tips) if (!HAN.test(t)) bad.push(`${k}: tooltip ${t}`);
		}
		expect(bad).toEqual([]);
		expect(seenNames.has("圓角")).toBe(true);
		expect(seenNames.has("尾標 X")).toBe(true);
		expect(seenNames.has("調整 1")).toBe(true);
	});

	it("I02 the slider is still the one tied to the yellow dot after the labels are read (a drag works in the English interface)", async () => {
		const h = await openDeck({ deck: dotDeck(), lang: "en" });
		await pick(h.root, "s-roundRect");
		await tab(h.root, "content");
		await slide(h.root, "adj-slider", 20000);
		const el = h.ed.elements().find((e) => e.id === "s-roundRect") as unknown as { adjs?: number[] };
		expect(el.adjs?.[0]).toBe(20000);
	});
});

describe("I02 the line styles", () => {
	const OPTIONS = ["line-arrow", "dash-style"] as const;
	async function dropdowns(lang: string, id: string): Promise<Record<string, string[]>> {
		const h = await openDeck({ deck: dotDeckWithLines(), lang });
		await pick(h.root, id);
		await tab(h.root, "content");
		const out: Record<string, string[]> = {};
		for (const r of OPTIONS) out[r] = Array.from(role(h.root, r)?.querySelectorAll("option") ?? []).map((o) => o.textContent ?? "");
		return out;
	}
	function dotDeckWithLines(): Rec {
		return {
			format: "deckjson",
			version: 1,
			lang: "zh-TW",
			stage: { w: 1280, h: 720 },
			pages: [{ id: "p1", elements: [
				{ id: "ln", type: "shape", shape: "line", x: 20, y: 20, w: 240, h: 0, lineColor: "333333", linePt: 2, dash: "dash" },
				{ id: "bx", type: "shape", shape: "rect", x: 20, y: 100, w: 160, h: 100, fill: "4D9DE0", lineColor: "333333", linePt: 2 },
			] }],
		};
	}

	it("I02 the line style list of a line has one English option for each of the styles and no Chinese", async () => {
		const d = await dropdowns("en", "ln");
		expect(d["dash-style"]).toHaveLength(DASH_KINDS.length);
		expect(d["dash-style"]?.filter((o) => HAN.test(o) || o.trim() === "")).toEqual([]);
		expect(d["dash-style"]?.some((o) => DASH_KINDS.some((k) => k.key === o))).toBe(false);
		expect(new Set(d["dash-style"]).size).toBe(DASH_KINDS.length);
		expect(d["dash-style"]).toContain("Solid");
		expect(d["dash-style"]).toContain("Dash");
	});

	it("I02 the arrow list of a line is English too", async () => {
		const d = await dropdowns("en", "ln");
		expect(d["line-arrow"]).toHaveLength(4);
		expect(d["line-arrow"]?.filter((o) => HAN.test(o))).toEqual([]);
	});

	it("I02 the outline style list of a shape is English in the English interface and its row label too", async () => {
		const h = await openDeck({ deck: dotDeckWithLines(), lang: "en" });
		await pick(h.root, "bx");
		await tab(h.root, "content");
		const list = role(h.root, "dash-style");
		expect(list?.querySelectorAll("option")).toHaveLength(DASH_KINDS.length);
		expect(chinese(h.root.querySelector('[data-role="props"]') ?? h.root)).toEqual([]);
	});

	it("I02 in the Chinese interface every style and arrow option is Chinese, and none is the key", async () => {
		for (const id of ["ln", "bx"]) {
			const d = await dropdowns("zh", id);
			expect(d["dash-style"]).toHaveLength(DASH_KINDS.length);
			expect(d["dash-style"]?.filter((o) => !HAN.test(o))).toEqual([]);
			expect(new Set(d["dash-style"]).size).toBe(DASH_KINDS.length);
		}
		expect((await dropdowns("zh", "ln"))["line-arrow"]?.filter((o) => !HAN.test(o))).toEqual([]);
		expect((await dropdowns("zh", "ln"))["dash-style"]).toContain("實線");
	});
});

describe("I02 the page panel and its dropdowns", () => {
	it("I02 the English page panel has no Chinese in any text, tooltip or dropdown option", async () => {
		const h = await openDeck({ deck: dotDeck(), lang: "en" });
		const panel = h.root.querySelector('[data-role="props"]') as HTMLElement;
		expect(seen(panel).length).toBeGreaterThan(5);
		expect(chinese(panel)).toEqual([]);
		for (const o of Array.from(panel.querySelectorAll("option"))) expect(o.textContent).not.toMatch(HAN);
	});

	/* K44: the transition list and the Morph box. A Morph page shows the duration box and the note too. */
	const morphDeck = (): Rec => ({ format: "deckjson", version: 1, lang: "zh-TW", pages: [{ id: "p1", transition: { type: "morph", dur: 900 }, elements: [] }] });
	const transitionTexts = (root: HTMLElement): string[] => [
		...Array.from(root.querySelectorAll<HTMLOptionElement>('[data-role="page-transition"] option')).map((o) => `${o.value}=${o.textContent ?? ""}`),
		...[root.querySelector('[data-role="page-transition-dur"]')?.parentElement?.textContent ?? "", root.querySelector('[data-role="page-transition-note"]')?.textContent ?? ""],
	];

	it("I02 the English transition list, its label, the Duration box and the Morph note are English", async () => {
		const h = await openDeck({ deck: morphDeck(), lang: "en" });
		const panel = h.root.querySelector('[data-role="props"]') as HTMLElement;
		expect(transitionTexts(panel)).toEqual([
			"=None",
			"morph=Morph",
			"fade=Fade",
			"push=Push",
			"wipe=Wipe",
			"Durationms",
			"Morph matches elements with the same id on the previous slide, which is why “Duplicate this slide” keeps ids. PowerPoint versions too old for Morph fall back to a fade.",
		]);
		expect(seen(panel)).toContain("Transition");
		expect(chinese(panel)).toEqual([]);
	});

	it("I02 the Chinese transition list, its label, the duration box and the Morph note are Chinese", async () => {
		const h = await openDeck({ deck: morphDeck(), lang: "zh" });
		const panel = h.root.querySelector('[data-role="props"]') as HTMLElement;
		expect(transitionTexts(panel).slice(0, 6)).toEqual(["=無", "morph=平滑（Morph）", "fade=淡出", "push=推入", "wipe=擦去", "時長ms"]);
		expect(seen(panel)).toContain("轉場");
		expect(transitionTexts(panel)[6]).toMatch(/^Morph 是看元素 id/);
	});
});
