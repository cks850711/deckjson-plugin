// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { bundleStyles } from "../../scripts/bundle-styles.mjs";
import { deckToBytes } from "../../src/core/io/container";
import { VIEW_TYPE_DECK, createDeckViewClass, registerDeckView, type ObsidianApi } from "../../src/shell/deck-view";

// The Obsidian side of a deck tab, with stand-ins for the parts of the Obsidian API it uses (the
// "obsidian" package has no code to load in Node). Registered DOM events belong to the view and go
// away with it; a Scope listener that returns false has used the key.

class Component {
	private offs: (() => void)[] = [];
	registerDomEvent(el: EventTarget, type: string, fn: (e: Event) => void): void {
		el.addEventListener(type, fn);
		this.offs.push(() => el.removeEventListener(type, fn));
	}
	unload(): void {
		for (const off of this.offs.splice(0)) off();
	}
}
class Scope {
	handlers: { mods: string[] | null; key: string | null; func: (e: KeyboardEvent) => unknown }[] = [];
	constructor(readonly parent?: unknown) {}
	register(mods: string[] | null, key: string | null, func: (e: KeyboardEvent) => unknown): object {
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

const deck = (id: string) => ({ format: "deckjson", version: 1, pages: [{ id: "p1", elements: [{ id, type: "text", x: 40, y: 40, w: 160, h: 60, text: id }] }] });

async function fakeApp() {
	const calls: string[] = [];
	const bytes = new Map<string, ArrayBufferLike>();
	for (const name of ["a", "b"]) {
		const u = await deckToBytes(deck(name));
		bytes.set(name, u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength));
	}
	const target: Record<string, unknown> = { readBinary: (f: { path: string }) => (calls.push(`readBinary ${f.path}`), Promise.resolve(bytes.get(f.path))) };
	const vault = new Proxy(target, {
		get: (o, k) => (k in o ? o[k as string] : (calls.push(`vault.${String(k)}`), () => Promise.reject(new Error("not allowed")))),
	});
	let activeView: unknown = null;
	const app = { scope: {}, vault, workspace: { getActiveViewOfType: () => activeView } };
	return { app, calls, setActive: (v: unknown) => (activeView = v) };
}

type View = InstanceType<typeof DeckEditorView>;
const views: View[] = [];
afterEach(() => {
	for (const v of views.splice(0)) (v as unknown as { unload(): void }).unload();
	document.body.replaceChildren();
});

async function openView(env: Awaited<ReturnType<typeof fakeApp>>, name: string): Promise<View> {
	const v = new DeckEditorView({ app: env.app } as never);
	views.push(v);
	document.body.appendChild(v.containerEl);
	(v as unknown as { file: unknown }).file = { path: name };
	await v.onLoadFile({ path: name } as never);
	return v;
}

const press = (key: string, init: KeyboardEventInit = {}) => new KeyboardEvent("keydown", { key, cancelable: true, ...init });
const fire = (v: View, key: string, mods: string[] = [], init: KeyboardEventInit = {}): unknown => {
	const e = press(key, init);
	const h = v.scope as unknown as { handlers: { mods: string[]; key: string; func: (e: KeyboardEvent) => unknown }[] };
	const hit = h.handlers.find((x) => x.key === key && x.mods.slice().sort().join() === mods.slice().sort().join());
	if (!hit) throw new Error(`no scope handler for ${mods.join("+")}+${key}`);
	return hit.func(e);
};

describe("the deck view", () => {
	it("T05 the plugin registers the editor view and the .deck extension", () => {
		const views: Record<string, unknown> = {};
		const extensions: [string[], string][] = [];
		registerDeckView({ registerView: (t: string, c: unknown) => (views[t] = c), registerExtensions: (e: string[], t: string) => extensions.push([e, t]) } as never, api);
		expect(Object.keys(views)).toEqual([VIEW_TYPE_DECK]);
		expect(extensions).toEqual([[["deck"], VIEW_TYPE_DECK]]);
	});

	it("T05 an extension Obsidian already has is reported and does not stop the plugin loading", () => {
		const errors: unknown[][] = [];
		const spy = console.error;
		console.error = (...a: unknown[]) => void errors.push(a);
		try {
			registerDeckView({ registerView: () => undefined, registerExtensions: () => { throw new Error("exists"); } } as never, api);
		} finally {
			console.error = spy;
		}
		expect(errors.length).toBe(1);
	});

	it("T05 a deck view only accepts .deck files and shows the editor with the file's pages", async () => {
		const env = await fakeApp();
		const v = await openView(env, "a");
		expect(v.canAcceptExtension("deck")).toBe(true);
		expect(v.canAcceptExtension("md")).toBe(false);
		for (const r of ["toolbar", "page-panel", "slide", "props"]) expect(v.contentEl.querySelector(`[data-role="${r}"]`), r).not.toBeNull();
		expect(v.contentEl.querySelector("[data-id=a]")).not.toBeNull();
	});

	it("T05 two views each have their own editor, drawn from their own file", async () => {
		const env = await fakeApp();
		const a = await openView(env, "a");
		const b = await openView(env, "b");
		expect(a.contentEl.querySelector("[data-id=a]")).not.toBeNull();
		expect(a.contentEl.querySelector("[data-id=b]")).toBeNull();
		expect(b.contentEl.querySelector("[data-id=b]")).not.toBeNull();
		expect(a.scope).not.toBe(b.scope);
	});

	it("T05 opening, editing and closing a deck view never write: the vault is only read", async () => {
		const env = await fakeApp();
		const v = await openView(env, "a");
		env.setActive(v);
		(v.contentEl.querySelector('[data-role="add-text"]') as HTMLElement).click();
		fire(v, "z", ["Mod"], { metaKey: true });
		await v.onUnloadFile({ path: "a" } as never);
		await v.onClose();
		expect(env.calls).toEqual(["readBinary a"]);
		expect(v.contentEl.childElementCount).toBe(0);
	});

	it("T05 the view's Scope takes Mod+Z, Mod+Shift+Z, Mod+D, Delete, arrows, Esc, Mod+B and Mod+I", async () => {
		const env = await fakeApp();
		const v = await openView(env, "a");
		const keys = (v.scope as unknown as { handlers: { mods: string[]; key: string }[] }).handlers.map((h) => `${h.mods.slice().sort().join("+")}|${h.key}`);
		for (const k of ["Mod|z", "Mod+Shift|z", "Mod|d", "|Delete", "|Backspace", "|Escape", "Mod|b", "Mod|i", "|ArrowLeft", "|ArrowRight", "|ArrowUp", "|ArrowDown", "Shift|ArrowLeft", "Shift|ArrowRight", "Shift|ArrowUp", "Shift|ArrowDown"]) {
			expect(keys, k).toContain(k);
		}
	});

	it("T05 a key the editor uses ends the Scope's search (false); one it does not use passes through", async () => {
		const env = await fakeApp();
		const v = await openView(env, "a");
		env.setActive(v);
		const ed = (v as unknown as { tab: { editor: { setSelection(ids: string[]): void; debugState(): { deck: { pages: { elements: { x: number }[] }[] } } } } }).tab.editor;
		expect(fire(v, "ArrowRight")).not.toBe(false);
		ed.setSelection(["a"]);
		expect(fire(v, "ArrowRight")).toBe(false);
		expect(ed.debugState().deck.pages[0]?.elements[0]?.x).toBe(41);
		expect(fire(v, "Escape")).toBe(false);
		expect(fire(v, "Escape")).not.toBe(false);
	});

	it("T05 selectionchange on the document reaches the active view's editor only", async () => {
		const env = await fakeApp();
		const a = await openView(env, "a");
		const b = await openView(env, "b");
		const seen: string[] = [];
		for (const [name, v] of [["a", a], ["b", b]] as const) {
			const ed = (v as unknown as { tab: { editor: { handleSelectionChange(): void } } }).tab.editor;
			ed.handleSelectionChange = () => void seen.push(name);
		}
		env.setActive(b);
		document.dispatchEvent(new Event("selectionchange"));
		expect(seen).toEqual(["b"]);
	});

	it("T05 the view passes Obsidian's full language code to the editor", async () => {
		const env = await fakeApp();
		const v = await openView(env, "a");
		expect((v as unknown as { tab: { editor: { envLang: string } } }).tab.editor.envLang).toBe("zh-TW");
	});
});

describe("the shipped stylesheet", () => {
	it("T05 styles.css holds the editor's stylesheet as well as the embed and tab rules", () => {
		const root = `${process.cwd()}/`; // vitest runs from the repo root
		const css = bundleStyles(root);
		expect(css).toContain(readFileSync(`${root}src/editor/editor.css`, "utf8"));
		expect(css).toContain(".internal-embed.deckjson-embed-host");
		expect(css).toContain(".view-content.deckjson-view");
		expect(css).toContain(".deckjson-editor .dje-pages");
	});
});
