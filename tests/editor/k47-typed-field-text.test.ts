// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { enterTyped } from "../../src/editor/index";
import { open, tick } from "./typed-field-helpers";

/* K47: text typed while the page is still being drawn. A draw waits for the one before it, and a chart makes each
 * take about a second, so the text block has to follow the deck without waiting for a draw. */

/** Opens the text of t1, types, and holds back every draw from then on, as a chart being drawn does. */
async function editing(part?: string) {
	const o = await open(["t1"], part ? undefined : "content");
	await (part ? o.edit("tb", part) : o.edit("t1"));
	o.typeText("XY");
	let release: () => void = () => undefined;
	const held = new Promise<void>((r) => (release = r));
	const inner = o.ed as unknown as { renderChain: Promise<void> };
	inner.renderChain = inner.renderChain.then(() => held);
	const done = async () => {
		release();
		await o.settle();
	};
	/** The draws asked for so far are over, with none after them. */
	const drawn = async () => {
		release();
		await o.ed.drawsDone();
	};
	return { ...o, done, drawn };
}

describe("K47 text typed before the draw of a saved field is over", () => {
	it("K47 text typed after a position was saved is kept", async () => {
		const o = await editing();
		o.showTab("layout");
		o.ed.setSelection(o.ed.selIds);
		const y = o.find("pos-y");
		o.type(y, "50");
		enterTyped(o.ed);
		await tick();
		o.typeText(" more");
		expect(o.words()).toBe("abXY more@24");
		await o.done();
		expect([o.words(), o.el().y]).toEqual(["abXY more@24", 50]);
	});

	it("K47 text typed after a size was saved has the size", async () => {
		const o = await editing();
		document.getSelection()?.selectAllChildren(o.block());
		o.ed.handleSelectionChange();
		o.type(o.find("font-size"), "30");
		enterTyped(o.ed);
		o.typeText("Z");
		expect(o.words()).toBe("abXYZ@30");
		await o.done();
		expect(o.words()).toBe("abXYZ@30");
	});

	it("K47 of two sizes saved before a draw the second one stays when text is typed", async () => {
		const o = await editing();
		document.getSelection()?.selectAllChildren(o.block());
		o.ed.handleSelectionChange();
		const size = o.find("font-size");
		for (const v of ["30", "40"]) {
			o.type(size, v);
			enterTyped(o.ed);
		}
		await tick();
		o.typeText("Z");
		expect(o.words()).toBe("abXYZ@40");
		await o.done();
		expect(o.words()).toBe("abXYZ@40");
	});

	it("K47 a size typed for the caret and saved half typed is the finished one, also when that is the old size", async () => {
		const o = await open(["t1"], "content");
		await o.edit("t1");
		o.typeText("X");
		const size = o.find("font-size");
		o.type(size, "2");
		await o.save();
		o.type(size, "24");
		o.press(o.block());
		o.typeText("Z");
		expect(o.words()).toBe("abXZ@24");
	});

	it("K47 text typed in a cell after its size was saved twice is kept, with the second size", async () => {
		const o = await editing('td[data-c="0"]');
		o.showTab("cells");
		document.getSelection()?.selectAllChildren(o.block());
		o.ed.handleSelectionChange();
		const size = o.find("font-size") ?? o.find("cell-size");
		for (const v of ["30", "40"]) {
			o.type(size, v);
			enterTyped(o.ed);
		}
		o.typeText("Z");
		await o.done();
		o.ed.setSelection([]);
		o.key("Escape");
		const cell = o.el("tb").cells[0]?.[0];
		expect(o.ed.currentDeck().pages[0]?.elements[2]).toMatchObject({ cells: [[{ text: "Item 1XYZ" }, {}]] });
		expect(cell?.runs?.map((r) => r.sizePt) ?? [cell?.sizePt]).toEqual([40]);
	});

	for (const part of [undefined, 'td[data-c="0"]']) {
		it(`K47 a press beside the ${part ? "cell" : "text"} being edited leaves the field, and the next key goes to the text`, async () => {
			const o = await editing(part);
			o.showTab("layout");
			o.type(o.find("pos-x"), "50");
			o.press(o.find("slide"));
			o.ed.focusEditor();
			o.key("m");
			expect(o.block().contains(document.activeElement)).toBe(true);
			await o.done();
		});
	}

	it("K47 a field left for the slide without a change gives the text the focus back, and the next press ends the edit", async () => {
		const o = await open(["t1"], "layout");
		await o.edit("t1");
		o.find("pos-x").focus();
		await tick();
		o.find("pos-x").blur();
		o.ed.focusEditor();
		await tick();
		expect(o.block().contains(document.activeElement)).toBe(true);
		o.ed.focusEditor();
		await tick();
		expect(o.ed.editing).toBeNull();
	});

	for (const part of [undefined, 'td[data-c="0"]']) {
		it(`K47 a key right after a press that ends the edit does not open the ${part ? "cell" : "text"} again`, async () => {
			const o = await editing(part);
			o.block().focus();
			await tick();
			o.ed.focusEditor();
			o.key("x");
			await tick();
			expect(o.ed.editing).toBeNull();
		});
	}

	for (const part of [undefined, 'td[data-c="0"]']) {
		it(`K47 a draw from before a field got the focus does not give it to the ${part ? "cell" : "text"} being edited`, async () => {
			const o = await editing(part);
			o.showTab("layout");
			const x = o.find("pos-x");
			o.type(x, "50");
			x.dispatchEvent(new Event("change", { bubbles: true }));
			const w = o.find("size-w");
			w.focus();
			await o.drawn();
			expect(o.el().x === 50 || o.el("tb").x === 50).toBe(true);
			expect((document.activeElement as HTMLElement).dataset.role).toBe("size-w");
		});
	}

	it("K47 a value typed after Enter in the same field is not replaced by the one before when that is drawn", async () => {
		const o = await open(["t1"], "layout");
		const y = o.find("pos-y");
		o.type(y, "170.4");
		y.dispatchEvent(new Event("change", { bubbles: true }));
		o.type(y, "1");
		await o.settle();
		expect([y.isConnected, y.value]).toEqual([true, "1"]);
		o.type(y, "165");
		await o.leave(y);
		expect(o.el().y).toBe(165);
	});

	it("K47 a composition in the text goes on while the page waits to be drawn", async () => {
		const o = await editing();
		void o.ed.render();
		const block = o.block();
		block.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
		o.typeText("ㄊ");
		const drawn = o.done();
		await tick();
		expect(o.block()).toBe(block);
		block.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true }));
		await drawn;
		expect(o.words()).toBe("abXYㄊ@24");
	});
});
