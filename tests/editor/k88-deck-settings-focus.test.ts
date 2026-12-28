// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { mount } from "../../src/editor/index";
import { open, tick, type Field, type Opened } from "./typed-field-helpers";

/* K88: a field of the whole-deck settings that is changed and left with Tab or the mouse. The browser has chosen the
 * control that gets the focus, or is in the middle of a click on it, when the change arrives: that control has to be
 * the same one afterwards. */
const W = '[data-role="deck-stage-w"]';
const H = '[data-role="deck-stage-h"]';
const LANG = '[data-role="deck-lang"]';
const MODE = '[data-role="deck-font-mode"]';
const PAGENUM = '[data-role="deck-hf-on"][data-hf="pageNum"]';
const STRIKE = '[data-role="deck-md-syntax"][data-key="strike"]';
const font = (slot: string) => `[data-role="deck-font"][data-slot="${slot}"]`;
const info = (key: string) => `[data-role="deck-info"][data-key="${key}"]`;

const inDialog = (o: Opened) => (sel: string) => o.root.querySelector(sel) as Field;
const dialog = async () => {
	const o = await open();
	o.find("deck-open").click();
	return { ...o, get: inDialog(o) };
};
const change = (n: HTMLElement) => n.dispatchEvent(new Event("change", { bubbles: true }));
const microtasks = async () => {
	for (let i = 0; i < 50; i++) await Promise.resolve();
};
const flip = (n: Field) => {
	n.focus();
	n.checked = !n.checked;
	change(n);
};
const undoKey = (o: Opened) => o.ed.handleKey(new KeyboardEvent("keydown", { key: "z", metaKey: true, cancelable: true }));

describe("K88 Tab in the whole-deck settings", () => {
	const MOVES: [string, string, string, string, string][] = [
		["Tab from the width to the height", W, "1000", H, "1000"],
		["Shift+Tab from the height to the width", H, "600", W, "600"],
		["Tab from a width out of range", W, "50", H, "160"],
		["Tab from a font to the next one", font("ea"), "Font A", font("latin"), "Font A"],
		["Tab from the last font to the language", font("tableLatin"), "Font B", LANG, "Font B"],
		["Tab from a refused language to the font before it", LANG, "en_US", font("tableLatin"), "zh-TW"],
		["Tab from a refused empty font name", font("latin"), "", font("tableLatin"), "Arial"],
		["Tab from the author to the company", info("author"), " Ada ", info("company"), " Ada "],
		["Tab from the height to a button", H, "600", '[data-role="deck-date-fmt"], [data-role="deck-zone-add"]', "600"],
		["Tab from the width to a list", W, "1000", MODE, "1000"],
		["Tab from the width to a checkbox", W, "1000", STRIKE, "1000"],
	];
	for (const [name, from, typed, to, shown] of MOVES) {
		it(`K88 ${name}`, async () => {
			const o = await dialog();
			const n = o.get(from);
			const next = o.get(to);
			o.type(n, typed);
			change(n);
			await microtasks();
			expect(next.isConnected).toBe(true);
			next.focus();
			await o.settle();
			expect(document.activeElement).toBe(o.get(to));
			expect(o.get(from).value).toBe(shown);
		});
	}

	it("K88 several fields in a row each keep their value, one undo step each", async () => {
		const o = await dialog();
		for (const [sel, v, next] of [[W, "1000", H], [H, "700", font("ea")], [font("ea"), "Font A", font("latin")]] as const) {
			const n = o.get(sel);
			o.type(n, v);
			change(n);
			o.get(next).focus();
			await o.settle();
		}
		expect([o.ed.deck.stage.w, o.ed.deck.stage.h, o.ed.deck.fonts.ea]).toEqual([1000, 700, "Font A"]);
		expect(o.steps()).toBe(3);
	});
});

describe("K88 the mouse in the whole-deck settings", () => {
	/* The press leaves the field, the browser sends `change` before the release, and the click follows. */
	const mouse = async (o: Opened, from: Field, to: Field) => {
		o.press(to);
		change(from);
		to.focus();
		await o.settle();
		await tick();
		expect(to.isConnected).toBe(true);
		o.release(to);
	};

	it("K88 a click on a preset after typing a width counts, and starts from what was typed", async () => {
		const o = await dialog();
		const n = o.get(font("ea"));
		const preset = o.get('[data-role="deck-size-preset"][data-preset="4:3"]');
		o.type(n, "Font A");
		await mouse(o, n, preset);
		preset.click();
		await o.settle();
		expect(o.ed.deck.fonts.ea).toBe("Font A");
		expect([o.ed.deck.stage.w, o.ed.deck.stage.h]).toEqual([960, 720]);
	});

	it("K88 a list and a checkbox pressed after typing are the same ones at the release", async () => {
		for (const to of [MODE, STRIKE]) {
			const o = await dialog();
			const n = o.get(W);
			o.type(n, "1000");
			await mouse(o, n, o.get(to));
			expect(document.activeElement).toBe(o.get(to));
			expect(o.ed.deck.stage.w).toBe(1000);
		}
	});

	it("K88 a refused value left with the mouse goes back to the value of the deck", async () => {
		const o = await dialog();
		const n = o.get(LANG);
		o.type(n, "en_US");
		await mouse(o, n, o.get(font("ea")));
		await o.settle();
		expect(o.get(LANG).value).toBe("zh-TW");
		expect(o.steps()).toBe(0);
	});
});

describe("K88 Escape, Enter and Done while a field is being typed in", () => {
	it("K88 Escape keeps what was typed and closes the dialog", async () => {
		const o = await dialog();
		o.type(o.get(W), "1000");
		expect(o.key("Escape")).toBe(true);
		await o.settle();
		expect(o.find("deck-modal").hidden).toBe(true);
		expect(o.ed.deck.stage.w).toBe(1000);
		expect(o.steps()).toBe(1);
	});

	it("K88 Escape with a palette open closes the palette at once, keeps what was typed and the field", async () => {
		const o = await dialog();
		o.find("deck-md-highlight").click();
		o.type(o.get(W), "1000");
		o.key("Escape");
		expect([o.root.querySelector('[data-role="palette"]'), o.find("deck-modal").hidden, o.ed.deck.stage.w]).toEqual([null, false, 1000]);
		expect(document.activeElement).toBe(o.get(W));
	});

	it("K88 Enter stays in the field and shows the value of the deck", async () => {
		const o = await dialog();
		const n = o.get(W);
		o.type(n, "50");
		change(n);
		await o.settle();
		expect([document.activeElement === o.get(W), o.get(W).value, o.ed.deck.stage.w]).toEqual([true, "160", 160]);
	});

	it("K88 Done after typing keeps the value", async () => {
		const o = await dialog();
		o.type(o.get(info("author")), "Ada");
		const ok = o.find("deck-ok");
		o.press(ok);
		change(o.get(info("author")));
		await o.settle();
		o.release(ok);
		ok.click();
		expect([o.find("deck-modal").hidden, o.ed.deck.author]).toEqual([true, "Ada"]);
	});
});

describe("K88 a list or a checkbox keeps the focus after it was changed", () => {
	it("K88 a checkbox that brings rows, and one that does not", async () => {
		for (const sel of [PAGENUM, STRIKE]) {
			const o = await dialog();
			flip(o.get(sel));
			await o.settle();
			expect(document.activeElement).toBe(o.get(sel));
		}
	});

	it("K88 a list", async () => {
		const o = await dialog();
		const n = o.get(MODE);
		n.focus();
		n.value = "inherit";
		change(n);
		await o.settle();
		expect([document.activeElement === o.get(MODE), o.get(MODE).value, o.ed.deck.fontMode]).toEqual([true, "inherit", "inherit"]);
	});

	it("K88 Cmd+Z still undoes the deck with the focus there, and stays with a text box", async () => {
		const o = await dialog();
		flip(o.get(PAGENUM));
		await o.settle();
		expect(undoKey(o)).toBe(true);
		/* At once: a page with a chart takes a second to draw, and Space would turn a stale tick. */
		expect([o.ed.deck.pageNum, o.get(PAGENUM).checked]).toEqual([undefined, false]);
		o.type(o.get(W), "1000");
		expect(undoKey(o)).toBe(false);
	});

	it("K88 the tick of a checkbox follows undo and redo when no rows come or go", async () => {
		const o = await dialog();
		const n = o.get(STRIKE);
		const was = n.checked;
		flip(n);
		await o.settle();
		const shown: boolean[] = [n.checked];
		for (const shiftKey of [false, true, false]) {
			expect(o.ed.handleKey(new KeyboardEvent("keydown", { key: "z", metaKey: true, shiftKey, cancelable: true }))).toBe(true);
			shown.push(n.checked);
		}
		expect(shown).toEqual([!was, was, !was, was]);
		// The control itself stayed: a new one would have the right tick anyway
		expect(o.get(STRIKE)).toBe(n);
	});

	it("K88 a colour chosen in the palette leaves the focus on its button", async () => {
		const o = await dialog();
		o.find("deck-md-highlight").focus();
		o.find("deck-md-highlight").click();
		const swatch = o.root.querySelector<HTMLElement>('[data-role="palette-swatch"]') as HTMLElement;
		swatch.focus();
		swatch.click();
		await o.settle();
		expect(document.activeElement).toBe(o.find("deck-md-highlight"));
	});
});

it("K88 two open editors do not take each other's focus", async () => {
	const o = await dialog();
	const root = document.createElement("div");
	document.body.appendChild(root);
	const other = await mount(root, { deck: { format: "deckjson", version: 1, pages: [{ id: "q1", elements: [] }] }, lang: "zh-TW", idPrefix: "u", zoom: 1 });
	root.querySelector<HTMLElement>('[data-role="deck-open"]')?.click();
	const box = root.querySelector(W) as Field;
	const n = o.get(W);
	o.type(n, "1000");
	change(n);
	box.focus();
	await o.settle();
	await tick();
	expect(document.activeElement).toBe(box);
	expect([o.ed.deck.stage.w, other.deck.stage.w]).toEqual([1000, 1280]);
	other.destroy();
});
