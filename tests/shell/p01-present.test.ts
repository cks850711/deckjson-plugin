// @vitest-environment happy-dom
/* P01 in the shell: the command, the keys taken from Obsidian, links handed to it, and a show that ends when the file is
 * changed outside, the tab is closed, or a question has to be asked. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { VIEW_TYPE_DECK, createDeckViewClass, type ObsidianApi } from "../../src/shell/deck-view";
import { createKit } from "../../src/shell/kit";
import { keyHolder, registerPresentCommand } from "../../src/shell/present-host";
import { SettingsStore } from "../../src/shell/settings";
import { installFakeCanvas } from "../core/render-dom";
import { FakeModal, FakeNotice, resetFakes } from "./dialog-fakes";
import { ManualTimers, MemCopies, bytesOf, deckWith, until } from "./doc-rig";
import { Vault, env } from "./memory-vault";

installFakeCanvas();

type Listener = (e: KeyboardEvent, ctx?: unknown) => unknown;
class Scope {
	readonly keys: [unknown, unknown, Listener][] = [];
	constructor(readonly parent?: unknown) {}
	register(mods: unknown, key: unknown, fn: Listener): object {
		this.keys.push([mods, key, fn]);
		return {};
	}
}
class FileView {
	file: unknown = null;
	scope: Scope | null = null;
	app: unknown;
	containerEl = document.createElement("div");
	contentEl = this.containerEl.appendChild(document.createElement("div"));
	constructor(readonly leaf: { app: unknown }) {
		this.app = leaf.app;
	}
	registerDomEvent(el: EventTarget, type: string, fn: (e: Event) => void): void {
		el.addEventListener(type, fn);
	}
	registerEvent(): void {}
	getDisplayText(): string {
		return "talk";
	}
	async onLoadFile(): Promise<void> {}
	async onUnloadFile(): Promise<void> {}
	async onClose(): Promise<void> {}
}

const show = () => document.querySelector('[data-role="present"]');

async function world() {
	const file = { bytes: await bytesOf(deckWith("one")) };
	const scopes: Scope[] = [];
	const keymap = { pushScope: (s: Scope) => void scopes.push(s), popScope: (s: Scope) => void scopes.splice(scopes.indexOf(s), 1) };
	const openLink = vi.fn<(url: string) => void>();
	const kit = createKit({ Modal: FakeModal as never, Notice: FakeNotice as never, app: {} as never, getLanguage: () => "zh-TW", vault: env(new Vault()), holdKeys: keyHolder({ keymap } as never, Scope as never), openLink });
	let active: unknown = null;
	const app = { scope: {}, keymap, vault: { readBinary: () => Promise.resolve(file.bytes), on: () => ({}) }, workspace: { getActiveViewOfType: () => active, on: () => ({}) } };
	const settings = await SettingsStore.open({ load: () => Promise.resolve({}), save: () => Promise.resolve() });
	const api = { FileView, Scope, getLanguage: () => "zh-TW", kit, settings, docs: { copies: new MemCopies(), timers: new ManualTimers() } } as unknown as ObsidianApi;
	const view = new (createDeckViewClass(api))({ app, updateHeader: () => undefined } as never);
	document.body.appendChild(view.containerEl);
	(view as unknown as { file: unknown }).file = { path: "Notes/talk.deck", basename: "talk" };
	await view.onLoadFile({ path: "Notes/talk.deck" } as never);
	active = view;
	const added: { id: string; name: string; hotkeys?: unknown; checkCallback(checking: boolean): boolean }[] = [];
	registerPresentCommand({ app, addCommand: (c: (typeof added)[number]) => void added.push(c) } as never, { FileView: FileView as never, kit }, VIEW_TYPE_DECK);
	const tab = (view as unknown as { tab: { onDiskChanged(): Promise<void>; editor: { services: { openLink?(url: string): void; confirm?(m: string, d: string): unknown; prompt?(m: string, d: string): unknown } } } }).tab;
	return { view, tab, file, scopes, openLink, command: added[0] as (typeof added)[number], setActive: (v: unknown) => void (active = v) };
}

afterEach(() => {
	document.body.replaceChildren();
	resetFakes();
});

describe("P01 the command", () => {
	it("P01 is there for a deck tab only, has no shortcut of its own, and starts the show", async () => {
		const w = await world();
		expect([w.command.id, w.command.name, w.command.hotkeys]).toEqual(["present", "放映", undefined]);
		w.setActive({ getViewType: () => "markdown" });
		expect(w.command.checkCallback(true)).toBe(false);
		w.setActive(null);
		expect(w.command.checkCallback(true)).toBe(false);
		w.setActive(w.view);
		expect([w.command.checkCallback(true), show()]).toEqual([true, null]);
		expect(w.command.checkCallback(false)).toBe(true);
		expect(show()).not.toBeNull();
		await w.view.onClose();
	});
});

describe("P01 the keys while a show is on", () => {
	it("P01 a scope without a parent takes all of them, and goes with the show", async () => {
		const w = await world();
		w.command.checkCallback(false);
		expect(w.scopes.length).toBe(1);
		expect(w.scopes[0]?.parent).toBeUndefined();
		const [mods, key, fn] = w.scopes[0]?.keys[0] as [unknown, unknown, Listener];
		expect([mods, key]).toEqual([null, null]);
		const press = (k: string, more: KeyboardEventInit = {}) => fn(new KeyboardEvent("keydown", { key: k, cancelable: true, ...more }));
		expect([press("s", { metaKey: true }), press("x"), press("q", { metaKey: true })]).toEqual([false, false, true]);
		expect(press("Escape")).toBe(false);
		expect([show(), w.scopes.length]).toEqual([null, 0]);
		await w.view.onClose();
	});
});

describe("P01 the show ends with its deck", () => {
	it("P01 when the tab is closed", async () => {
		const w = await world();
		w.command.checkCallback(false);
		await w.view.onClose();
		expect([show(), w.scopes.length]).toEqual([null, 0]);
	});

	it("P01 when the file was changed outside; not when it is the same", async () => {
		const w = await world();
		w.command.checkCallback(false);
		await w.tab.onDiskChanged();
		expect(show()).not.toBeNull();
		w.file.bytes = await bytesOf(deckWith("two"));
		await w.tab.onDiskChanged();
		expect([show(), w.scopes.length]).toEqual([null, 0]);
		await w.view.onClose();
	});

	it("P01 before the question whether to load a changed file, which the show would cover", async () => {
		const w = await world();
		(w.view.contentEl.querySelector('[data-role="add-text"]') as HTMLElement).click();
		await until(() => w.view.getDisplayText().startsWith("\u25CF"));
		w.command.checkCallback(false);
		w.file.bytes = await bytesOf(deckWith("two"));
		void w.tab.onDiskChanged();
		await until(() => FakeModal.made.length > 0);
		expect(show()).toBeNull();
	});
});

describe("P01 a question of the editor", () => {
	it.each(["confirm", "prompt"] as const)("P01 ends the show, which would cover it (%s)", async (ask) => {
		const w = await world();
		w.command.checkCallback(false);
		void w.tab.editor.services[ask]?.("Go on?", "");
		await until(() => FakeModal.made.length > 0);
		expect([show(), w.scopes.length]).toEqual([null, 0]);
		await w.view.onClose();
	});
});

describe("P01 links", () => {
	it("P01 the shell gets the address of a link that was pressed", async () => {
		const w = await world();
		w.tab.editor.services.openLink?.("https://example.com/");
		expect(w.openLink.mock.calls).toEqual([["https://example.com/"]]);
		await w.view.onClose();
	});
});
