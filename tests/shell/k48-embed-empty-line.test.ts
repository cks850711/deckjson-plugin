// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { EmbedView } from "../../src/shell/embed-view";
import { stringsFor } from "../../src/shell/i18n";
import { installFakeCanvas } from "../core/render-dom";

installFakeCanvas();

describe("K48 the note embed", () => {
	it("K48 draws an empty line as tall as its size", async () => {
		const parent = document.body.appendChild(document.createElement("div"));
		const view = new EmbedView(parent, { idPrefix: "t", lang: "en", strings: stringsFor("en"), sizeAlias: () => ({}), math: () => () => undefined });
		const paras = ["one", "", "three"].map((text) => ({ align: "left", runs: [{ text, sizePt: 28 }] }));
		await view.show({ format: "deckjson", version: 1, pages: [{ id: "p1", elements: [{ id: "t1", type: "text", x: 0, y: 0, w: 300, h: 200, paras }] }] }, 1);
		const empty = view.host.shadowRoot?.querySelector<HTMLElement>('[data-p="1"]');
		expect(parseFloat(empty?.style.lineHeight || "NaN")).toBeCloseTo(((28 * 96) / 72) * 1.2, 3);
		parent.remove();
	});
});
