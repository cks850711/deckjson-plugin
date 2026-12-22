// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { translator } from "../../src/editor/i18n";
import { mount } from "../../src/editor/index";
import { layerLabel } from "../../src/editor/layers";
import { cleanUp, deck, role, tab } from "./text-panel-helpers";

// Chinese uses one word, "text", both for a text block and for the colour of the text; English has two.

cleanUp();

async function panel(lang: string) {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const ed = await mount(root, { deck: structuredClone(deck), lang, idPrefix: "t", zoom: 1 });
	ed.setSelection(["t1"]);
	await tab(root, "content");
	const label = (role(root, "text-color")?.closest(".dje-prop-row")?.querySelector("label")?.textContent ?? "").trim();
	return { ed, root, tabName: role(root, "prop-tab", ["data-tab", "content"])?.textContent, label };
}

describe("the word for text in the two languages", () => {
	it("I02 in English the tab of a text block is Text and the row of its colour is Color", async () => {
		const { ed, tabName, label } = await panel("en");
		expect(tabName).toBe("Text");
		expect(label).toBe("Color");
		/* The layers list names an element with no text of its own by its type. */
		expect(layerLabel(ed, { id: "x", type: "text", x: 0, y: 0, w: 1, h: 1 })).toBe("Text");
		ed.destroy();
	});

	it("I02 in Chinese both stay the same word", async () => {
		const { ed, tabName, label } = await panel("zh-TW");
		expect(tabName).toBe("文字");
		expect(label).toBe("文字");
		ed.destroy();
	});

	it("I02 a key may carry a note on which meaning it is, which Chinese does not show", () => {
		expect(translator("zh")("文字\u0004color")).toBe("文字");
		expect(translator("en")("文字\u0004color")).toBe("Color");
	});
});
