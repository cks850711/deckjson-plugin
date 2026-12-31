// @vitest-environment happy-dom
/* T13: the shell tells the editor whether its tab is in a pop-out window, as it is at the moment of the question. */
import { Window } from "happy-dom";
import { expect, it } from "vitest";
import { createKit } from "../../src/shell/kit";
import { editorServices } from "../../src/shell/services";

const kitWith = (mainDoc?: () => Document) =>
	createKit({ Modal: class {} as never, Notice: class {} as never, app: {} as never, getLanguage: () => "zh-TW", vault: {} as never, ...(mainDoc ? { mainDoc } : {}) });

it("T13 the answer follows the tab from the main window to another and back", () => {
	let doc: Document = document;
	const { services } = editorServices(undefined, kitWith(() => document), { doc: () => doc, deckPath: () => null });
	expect(services.inPopout?.()).toBe(false);
	doc = new Window().document as unknown as Document;
	expect(services.inPopout?.()).toBe(true);
	doc = document;
	expect(services.inPopout?.()).toBe(false);
});

it("T13 without a main window to compare with there is no such service", () => {
	expect(editorServices(undefined, kitWith(), { doc: () => document, deckPath: () => null }).services).not.toHaveProperty("inPopout");
});
