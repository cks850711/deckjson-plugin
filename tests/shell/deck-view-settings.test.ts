// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { deckToBytes } from "../../src/core/io/container";
import { GRID_DEFAULTS } from "../../src/core/model/grid";
import { createDeckViewClass, type ObsidianApi } from "../../src/shell/deck-view";
import { SettingsStore, type SettingsPersist } from "../../src/shell/settings";

// T02: a deck tab starts the editor from the plugin's stored settings and hands what the editor changes
// (the grid, K30) back to be stored, so they hold across tabs and across restarts of Obsidian.

class Component {
	registerDomEvent(el: EventTarget, type: string, fn: (e: Event) => void): void {
		el.addEventListener(type, fn);
	}
}
class Scope {
	constructor(readonly parent?: unknown) {}
	register(): object {
		return {};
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
	unload(): void {}
}

function memory(initial: unknown): SettingsPersist & { saved: Record<string, unknown>[] } {
	const saved: Record<string, unknown>[] = [];
	return { saved, load: () => Promise.resolve(initial), save: (d) => (saved.push(JSON.parse(JSON.stringify(d)) as Record<string, unknown>), Promise.resolve()) };
}

const open: { unload(): void }[] = [];
afterEach(() => {
	for (const v of open.splice(0)) v.unload();
	document.body.replaceChildren();
});

async function openTab(store: SettingsStore | undefined) {
	const api = { FileView, Scope, getLanguage: () => "en", ...(store ? { settings: store } : {}) } as unknown as ObsidianApi;
	const View = createDeckViewClass(api);
	const u = await deckToBytes({ format: "deckjson", version: 1, pages: [{ id: "p1", elements: [] }] });
	const bytes = u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength);
	const app = { scope: {}, vault: { readBinary: () => Promise.resolve(bytes) }, workspace: { getActiveViewOfType: () => null } };
	const view = new View({ app } as never);
	open.push(view);
	document.body.appendChild(view.containerEl);
	(view as unknown as { file: unknown }).file = { path: "a" };
	await view.onLoadFile({ path: "a" } as never);
	return view;
}

const click = (view: { containerEl: HTMLElement }, role: string) => (view.containerEl.querySelector(`[data-role="${role}"]`) as HTMLElement).click();
const gridOf = (view: { containerEl: HTMLElement }) => view.containerEl.querySelector('[data-role="grid-layer"]') !== null;

describe("T02 a deck tab and the plugin's stored settings", () => {
	it("T02 the editor starts from the stored grid settings", async () => {
		const store = await SettingsStore.open(memory({ grid: { on: true, size: 30 } }));
		expect(gridOf(await openTab(store))).toBe(true);
		const none = await SettingsStore.open(memory(null));
		expect(gridOf(await openTab(none))).toBe(false);
	});

	it("T02 a grid change made in one tab is stored and the next tab starts from it", async () => {
		const persist = memory(null);
		const store = await SettingsStore.open(persist);
		const first = await openTab(store);
		click(first, "grid-toggle");
		await store.idle();
		expect(persist.saved.at(-1)).toMatchObject({ grid: { ...GRID_DEFAULTS, on: true } });
		expect(gridOf(await openTab(store))).toBe(true);
	});

	it("T02 without settings the tab still opens and the editor has no services to report to", async () => {
		const view = await openTab(undefined);
		expect(view.containerEl.querySelector('[data-role="slide"]')).not.toBeNull();
		click(view, "grid-toggle");
		expect(gridOf(view)).toBe(true);
	});
});
