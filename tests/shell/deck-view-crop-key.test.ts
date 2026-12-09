// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { deckToBytes } from "../../src/core/io/container";
import { createDeckViewClass, type ObsidianApi } from "../../src/shell/deck-view";
import { click, imageTab, role, tick } from "../editor/crop-helpers";

// K34: Return ends crop mode in a real Obsidian tab. The editor's own tests hand a key straight to
// handleKey(); in Obsidian a key reaches the editor only if the tab's Scope has a handler for it. This
// file presses keys the way the Scope does: a keydown (key and code as Chromium sends them) that the
// Scope matches against its registered handlers by key and modifiers; with no match, nothing happens.

class Component {
	registerDomEvent(el: EventTarget, type: string, fn: (e: Event) => void): void {
		el.addEventListener(type, fn);
	}
	unload(): void {}
}
class Scope {
	handlers: { mods: string[]; key: string; func: (e: KeyboardEvent) => unknown }[] = [];
	constructor(readonly parent?: unknown) {}
	register(mods: string[], key: string, func: (e: KeyboardEvent) => unknown): object {
		const h = { mods, key, func };
		this.handlers.push(h);
		return h;
	}
}
class FileView extends Component {
	file: unknown = null;
	navigation = false;
	scope: Scope | null = null;
	app: unknown;
	containerEl = document.createElement("div");
	contentEl = this.containerEl.appendChild(document.createElement("div"));
	constructor(readonly leaf: { app: unknown }) {
		super();
		this.app = leaf.app;
	}
	async onLoadFile(): Promise<void> {}
	async onUnloadFile(): Promise<void> {}
	async onClose(): Promise<void> {}
}
const api = { FileView, Scope, getLanguage: () => "zh-TW" } as unknown as ObsidianApi;
const DeckEditorView = createDeckViewClass(api);
type View = InstanceType<typeof DeckEditorView>;

const PNG = "data:image/png;base64,AAAA";
const picture = { id: "a", type: "image", x: 100, y: 100, w: 360, h: 240, natW: 1200, natH: 800, dataUrl: PNG };
const views: View[] = [];
afterEach(() => {
	for (const v of views.splice(0)) (v as unknown as { unload(): void }).unload();
	document.body.replaceChildren();
});

async function openCropping(): Promise<View> {
	const u = await deckToBytes({ format: "deckjson", version: 1, pages: [{ id: "p1", elements: [picture] }] });
	const bytes = u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength);
	let active: unknown = null;
	const app = { scope: {}, vault: { readBinary: () => Promise.resolve(bytes) }, workspace: { getActiveViewOfType: () => active } };
	const v = new DeckEditorView({ app } as never);
	views.push(v);
	document.body.appendChild(v.containerEl);
	(v as unknown as { file: unknown }).file = { path: "a" };
	await v.onLoadFile({ path: "a" } as never);
	active = v;
	const ed = editorOf(v);
	ed.setSelection(["a"]);
	imageTab(v.contentEl);
	click(role(v.contentEl, "img-crop"));
	await tick();
	expect(ed.debugState().cropping).toBe("a");
	return v;
}

const editorOf = (v: View) => (v as unknown as { tab: { editor: { setSelection(ids: string[]): void; debugState(): { cropping: string | null } } } }).tab.editor;

/** A real key press: the Scope's handler for this key runs if there is one; true when it used the key. */
function press(v: View, key: string, code: string): { taken: boolean; prevented: boolean } {
	const e = new KeyboardEvent("keydown", { key, code, bubbles: true, cancelable: true });
	const scope = v.scope as unknown as Scope;
	const hit = scope.handlers.find((h) => h.key === key && h.mods.length === 0);
	const taken = hit ? hit.func(e) === false : false;
	return { taken, prevented: e.defaultPrevented };
}

describe("K34 Return in an Obsidian deck tab", () => {
	it("K34 the Return key (main keyboard) pressed in crop mode ends crop mode", async () => {
		const v = await openCropping();
		const r = press(v, "Enter", "Enter");
		await tick();
		expect(r.taken).toBe(true);
		expect(r.prevented).toBe(true);
		expect(editorOf(v).debugState().cropping).toBeNull();
	});

	it("K34 the Enter key of the number pad (code NumpadEnter) ends crop mode too", async () => {
		const v = await openCropping();
		const r = press(v, "Enter", "NumpadEnter");
		await tick();
		expect(r.taken).toBe(true);
		expect(editorOf(v).debugState().cropping).toBeNull();
	});

	it("K34 Return with nothing in crop mode is left to Obsidian and the browser", async () => {
		const v = await openCropping();
		press(v, "Escape", "Escape");
		await tick();
		expect(editorOf(v).debugState().cropping).toBeNull();
		const r = press(v, "Enter", "Enter");
		expect(r.taken).toBe(false);
		expect(r.prevented).toBe(false);
	});
});
