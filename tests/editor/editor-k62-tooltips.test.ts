// @vitest-environment happy-dom
/* A control whose face is only a sign has to say what it is: one tooltip on hover, and a name a screen
 * reader can read. Obsidian shows its own tooltip for the closest ancestor that has an aria-label (in the
 * main window and in popout windows alike), unless --no-tooltip computes to "true" there; the browser shows
 * the nearest title. Both at once are two boxes. The whole interface is opened state by state and swept
 * with the shipped style sheet in place. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cleanUp, open, role, tick } from "./view-helpers";

cleanUp();

const css = readFileSync("src/editor/editor.css", "utf8");
const PNG = "data:image/png;base64,AAAA";
const box = (id: string, type: string, more: Record<string, unknown>) => ({ id, type, x: 100, y: 100, w: 300, h: 200, ...more });

/** One of each kind of object, so that every section of the property panel gets drawn. */
const EVERYTHING = [
	box("text", "text", { paras: [{ runs: [{ text: "a", link: { url: "file://server/a" } }] }] }),
	box("shape", "shape", { shape: "roundRect", grad: { type: "linear", angle: 0, stops: [{ pos: 0, color: "000000" }, { pos: 50, color: "888888" }, { pos: 100, color: "FFFFFF" }] } }),
	box("path", "shape", { shape: "custGeom", custGeom: { w: 10, h: 10, paths: [{ d: "M0 0 L10 10 L0 10 Z" }] } }),
	box("image", "image", { natW: 400, natH: 200, dataUrl: PNG }),
	box("table", "table", { colW: [150, 150], rowH: [40, 40], cells: [[{ text: "a" }, { text: "b" }], [{ text: "c" }, { text: "d" }]] }),
	box("chart", "chart", { option: { xAxis: { type: "category", data: ["a"] }, yAxis: {}, series: [{ type: "bar", data: [1] }] } }),
	box("video", "video", { mode: "local", src: { name: "clip.mp4", durationSec: 5, natW: 640, natH: 480 }, cover: PNG }),
];

/** The buttons of the toolbar and of the view bar that open something over the editor. */
const OPENERS: [string, string?][] = [
	["add-shape", "shape-close"], ["layers-toggle", "layers-close"], ["deck-open", "deck-close"], ["json-open", "json-close"],
	["snap-open", "snap-close"], ["add-video", "video-close"], ["help-open"], ["grid-more"],
];

/** The element whose title the browser would show over `el`; null for none. */
const native = (el: Element): Element | null => {
	const named = el.closest("[title]");
	return named?.getAttribute("title") ? named : null;
};
/** The element whose name Obsidian would pop up over `el`; null for none. */
const popped = (el: Element): Element | null => {
	const named = el.closest("[aria-label]");
	if (!named?.getAttribute("aria-label")) return null;
	return getComputedStyle(named).getPropertyValue("--no-tooltip").trim() === "true" ? null : named;
};
/** A face with no word and no number on it: no Chinese character, no digit and at most one letter (B, ×, ⤒, a colour). */
const signOnly = (b: Element): boolean => !/[\p{Script=Han}0-9]/u.test(b.textContent ?? "") && (b.textContent?.match(/\p{Script=Latin}/gu)?.length ?? 0) < 2;
/** The text a screen reader takes a name from, which wins over a title: what is not hidden from it. */
function spoken(node: Node): string {
	if (node instanceof Element && node.getAttribute("aria-hidden") === "true") return "";
	return node.childNodes.length ? Array.from(node.childNodes).map(spoken).join("") : (node.nodeType === 3 ? (node.textContent ?? "") : "");
}
const named = (b: Element): boolean => !!b.getAttribute("aria-label") || (!spoken(b).trim() && !!b.getAttribute("title"));
const describeEl = (el: Element): string => `${el.tagName.toLowerCase()}[${el.getAttribute("data-role") ?? el.className}] ${(el.textContent ?? "").slice(0, 12)}`;

interface Found {
	twice: Set<string>;
	mute: Set<string>;
	signs: Set<string>;
}
function sweep(found: Found): void {
	for (const el of Array.from(document.body.querySelectorAll("*"))) if (native(el) && popped(el)) found.twice.add(describeEl(el));
	for (const b of Array.from(document.body.querySelectorAll("button"))) {
		if (!signOnly(b)) continue;
		found.signs.add(b.getAttribute("data-role") ?? b.className);
		if (!named(b) || (!native(b) && !popped(b))) found.mute.add(describeEl(b));
	}
}

async function press(root: Element, r: string): Promise<void> {
	/* a button of the property panel may be on another of its tabs */
	for (const tab of Array.from(root.querySelectorAll<HTMLElement>('[data-role="prop-tab"]')).map((t) => t.dataset.tab ?? "")) {
		if (role(root, r) ?? document.body.querySelector(`[data-role="${r}"]`)) break;
		root.querySelector<HTMLElement>(`[data-role="prop-tab"][data-tab="${tab}"]`)?.click();
		await tick();
	}
	const b = role<HTMLElement>(root, r) ?? document.body.querySelector<HTMLElement>(`[data-role="${r}"]`);
	if (!b) throw new Error(`no button ${r}`);
	b.click();
	await tick();
}

async function everyState(lang: string): Promise<Found> {
	const style = document.createElement("style");
	style.textContent = css;
	document.head.replaceChildren(style);
	const found: Found = { twice: new Set(), mute: new Set(), signs: new Set() };
	const { ed, root } = await open({ lang });
	ed.deck.pages[0]?.elements.push(...(structuredClone(EVERYTHING) as never[]));
	const show = async (ids: string[]): Promise<void> => {
		ed.selIds = ids;
		await ed.render();
		await tick();
		sweep(found);
		const tabs = Array.from(root.querySelectorAll<HTMLElement>('[data-role="prop-tab"]')).map((t) => t.dataset.tab ?? "");
		for (const tab of tabs) {
			root.querySelector<HTMLElement>(`[data-role="prop-tab"][data-tab="${tab}"]`)?.click();
			await tick();
			sweep(found);
		}
	};
	await show([]);
	for (const el of EVERYTHING) await show([el.id]);
	await show(["text", "shape"]);
	await show(["g1", "g2"]);
	for (const [opener, closer] of OPENERS) {
		await show([]);
		await press(root, opener);
		sweep(found);
		if (closer) await press(root, closer);
	}
	for (const [id, opener, closer] of [["chart", "chart-edit", "chart-close"], ["path", "geom-open", "geom-close"]] as const) {
		await show([id]);
		await press(root, opener);
		sweep(found);
		await press(root, closer);
	}
	await show(["shape"]);
	(root.querySelector(".dje-prop-swatch") as HTMLElement).click();
	await tick();
	sweep(found);
	await show([]);
	await press(root, "page-json-open");
	sweep(found);
	await press(root, "page-json-close");
	await press(root, "template-open");
	sweep(found);
	await press(root, "template-close");
	expect(role(root, "slide")).toBeTruthy();
	return found;
}

/* what the sweep has to have met, or it did not look at the whole interface */
const MET = ["order-front", "order-back", "flip-h", "page-duplicate", "page-delete", "layer-eye", "layer-lock", "layers-close", "shape-option", "shape-close",
	"palette-swatch", "fill-color", "text-color", "grid-more", "json-close", "deck-close", "snap-close", "video-close", "chart-close", "geom-close", "geom-undo", "page-json-close", "template-close", "grad-stop-delete"];

/* opening every state takes a while: once per language, read by both tests */
const seen = new Map<string, Promise<Found>>();
const swept = (lang: string): Promise<Found> => seen.get(lang) ?? (seen.set(lang, everyState(lang)), seen.get(lang) as Promise<Found>);

describe("K62 buttons with only a sign", () => {
	for (const lang of ["zh", "en"]) {
		it(`K62 (${lang}) nowhere in the interface do two tooltips come up at once`, async () => {
			expect([...(await swept(lang)).twice]).toEqual([]);
		}, 180_000);
		it(`K62 (${lang}) each one shows a tooltip and has a name to read out`, async () => {
			const found = await swept(lang);
			expect([...found.mute]).toEqual([]);
			expect(MET.filter((r) => !found.signs.has(r))).toEqual([]);
		}, 180_000);
	}
});

describe("K62 the chart window", () => {
	it("K62 coming back from the JSON tab starts at the top; a redraw on the visual tab keeps its place", async () => {
		const { ed, root } = await open();
		ed.deck.pages[0]?.elements.push(structuredClone(EVERYTHING.find((e) => e.id === "chart")) as never);
		ed.selIds = ["chart"];
		await ed.render();
		await press(root, "chart-edit");
		const vis = root.querySelector<HTMLElement>(".dje-chart-vis") as HTMLElement;
		const tab = (name: string): HTMLElement => root.querySelector<HTMLElement>(`[data-role="chart-tab"][data-tab="${name}"]`) as HTMLElement;
		vis.scrollTop = 240;
		tab("vis").click();
		await tick();
		expect(vis.scrollTop).toBe(240);
		tab("json").click();
		await tick();
		tab("vis").click();
		await tick();
		expect(vis.scrollTop).toBe(0);
	});
});
