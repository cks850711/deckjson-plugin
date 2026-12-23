// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";
import { installFakeCanvas } from "../core/render-dom";

/* K47: the steps of the shape editor are not in the deck until its OK. The save button must not look as if
 * all were saved, and says what is missing. */

installFakeCanvas();

const deck = {
	format: "deckjson",
	version: 1,
	lang: "zh-TW",
	pages: [{ id: "p1", elements: [{ id: "r1", type: "shape", shape: "rect", x: 100, y: 80, w: 140, h: 105 }] }],
};

const opened: EditorInstance[] = [];
afterEach(() => {
	for (const ed of opened.splice(0)) ed.destroy();
	document.body.replaceChildren();
});

async function open(lang: "zh" | "en") {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const ed = await mount(root, { deck: structuredClone(deck), lang, idPrefix: "t", zoom: 1, services: { save: () => undefined, confirm: () => Promise.resolve(true) } });
	opened.push(ed);
	const role = <T extends HTMLElement = HTMLButtonElement>(r: string) => root.querySelector<T>(`[data-role="${r}"]`) as T;
	const press = async (r: string) => {
		role(r).click();
		for (let i = 0; i < 2; i++) await new Promise((done) => setTimeout(done, 0));
		await ed.render();
	};
	ed.setSelection(["r1"]);
	await press("geom-convert");
	const save = () => ({ grey: role("tb-save").disabled, tip: role("tb-save").title });
	return { ed, press, save };
}

describe("K47 the save button while the shape editor holds steps", () => {
	it.each([
		["zh", "存檔（Cmd/Ctrl+S）", "圖形編輯器裡的改動要先按「確定」"],
		["en", "Save (Cmd/Ctrl+S)", "Changes in the shape editor need OK first"],
	] as const)("K47 it is not grey and says to press OK first (%s)", async (lang, tip, note) => {
		const o = await open(lang);
		expect(o.save()).toEqual({ grey: true, tip });
		await o.press("geom-clear");
		expect(o.save()).toEqual({ grey: false, tip: `${tip}\n${note}` });
		await o.press("geom-undo");
		expect(o.save()).toEqual({ grey: true, tip });
	});

	it("K47 OK or cancel takes the note away", async () => {
		for (const end of ["geom-ok", "geom-cancel"]) {
			const o = await open("zh");
			await o.press("geom-clear");
			await o.press(end);
			expect(o.save().tip).toBe("存檔（Cmd/Ctrl+S）");
		}
	});
});
