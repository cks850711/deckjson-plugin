// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { cleanUp, deck } from "./text-panel-helpers";
import { mount } from "../../src/editor/index";
import { role, tab } from "./text-panel-helpers";

cleanUp();

const han = /[㐀-鿿]/;

describe("the text panel in English", () => {
	it("K15 no Chinese is left on any tab of the text panel", async () => {
		const root = document.createElement("div");
		document.body.appendChild(root);
		const ed = await mount(root, { deck: structuredClone(deck), lang: "en", idPrefix: "t", zoom: 1 });
		ed.setSelection(["t1"]);
		await tab(root, "paragraph");
		role(root, "text-outline")?.click();
		role(root, "bullet-type", ["data-type", "number"])?.click();
		const seen: string[] = [];
		for (const name of ["content", "paragraph", "layout", "effects"]) {
			await tab(root, name);
			const props = role(root, "props") as HTMLElement;
			const words = [props.textContent ?? "", ...Array.from(props.querySelectorAll("[title], [placeholder], option")).flatMap((n) => [n.getAttribute("title") ?? "", n.getAttribute("placeholder") ?? "", n.tagName === "OPTION" ? (n.textContent ?? "") : ""])];
			seen.push(...words.filter((w) => han.test(w)));
		}
		expect(seen).toEqual([]);
		ed.destroy();
	});
});
