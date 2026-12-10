// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { deckToBytes } from "../../src/core/io/container";
import { installFakeCanvas } from "../core/render-dom";
import { createDeckViewClass, type ObsidianApi } from "../../src/shell/deck-view";
import { createKit } from "../../src/shell/kit";
import { SettingsStore } from "../../src/shell/settings";
import { FakeModal, FakeNotice, flush, resetFakes } from "./dialog-fakes";
import { Vault, env } from "./memory-vault";

installFakeCanvas();

// W04: a deck tab gives its editor the shell's services, so what depends on them works in Obsidian: the
// reason a wrong page JSON is refused is shown (K38), a file the editor makes goes into the vault (K40), a
// question gets a dialog, and none of it is left waiting when the tab closes.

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

type Services = { notify(m: string): void; confirm(m: string): Promise<boolean>; saveFile(n: string, b: Blob): Promise<void> };
type Probe = { tab: { editor: { services: Services } } };

const open: { unload(): void }[] = [];
afterEach(() => {
	for (const v of open.splice(0)) v.unload();
	resetFakes();
});

async function openTab(vault = new Vault(), withKit = true) {
	const store = await SettingsStore.open({ load: () => Promise.resolve({ exportLocation: "beside" }), save: () => Promise.resolve() });
	const kit = createKit({ Modal: FakeModal as never, Notice: FakeNotice as never, app: {} as never, getLanguage: () => "zh-TW", vault: env(vault) });
	const api = { FileView, Scope, getLanguage: () => "zh-TW", settings: store, ...(withKit ? { kit } : {}) } as unknown as ObsidianApi;
	const View = createDeckViewClass(api);
	const u = await deckToBytes({ format: "deckjson", version: 1, pages: [{ id: "p1", elements: [{ id: "t1", type: "text", x: 40, y: 40, w: 160, h: 60, text: "t" }] }] });
	const bytes = u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength);
	const app = { scope: {}, vault: { readBinary: () => Promise.resolve(bytes) }, workspace: { getActiveViewOfType: () => null } };
	const view = new View({ app } as never);
	open.push(view);
	document.body.appendChild(view.containerEl);
	(view as unknown as { file: unknown }).file = { path: "Notes/talk.deck" };
	await view.onLoadFile({ path: "Notes/talk.deck" } as never);
	return { view, vault, services: (view as unknown as Probe).tab.editor.services };
}

const role = (view: { containerEl: HTMLElement }, r: string) => view.containerEl.querySelector(`[data-role="${r}"]`) as HTMLElement;
const pause = (ms = 60) => new Promise((r) => setTimeout(r, ms));

describe("W04 a deck tab and the editor's services", () => {
	it("W04 the editor is mounted with all seven services", async () => {
		const { services } = await openTab();
		for (const name of ["pickFile", "confirm", "prompt", "notify", "saveFile", "saveGrid", "rememberProfile"]) expect(typeof (services as unknown as Record<string, unknown>)[name], name).toBe("function");
	});

	it("W04 without the kit the tab still opens, with only the settings services (as in T02)", async () => {
		const { services } = await openTab(new Vault(), false);
		expect(Object.keys(services).sort()).toEqual(["rememberProfile", "saveGrid"]);
	});

	it("W04 K38: a page JSON that is not valid is refused and the reason is shown in a Notice", async () => {
		const { view } = await openTab();
		role(view, "page-json-open").click();
		await pause();
		const area = role(view, "page-json-area") as HTMLTextAreaElement;
		area.value = "{ this is not json";
		area.dispatchEvent(new Event("input", { bubbles: true }));
		role(view, "page-json-apply").click();
		await pause();
		expect(FakeNotice.made).toHaveLength(1);
		expect(FakeNotice.made[0]?.message).toMatch(/JSON/);
	});

	it("W04 K40: a file the editor makes is written into the vault beside the deck the tab shows", async () => {
		const { services, vault } = await openTab(new Vault(["Notes"]));
		await services.saveFile("talk 第1頁.png", new Blob([new Uint8Array([9, 8, 7])]));
		expect([...vault.files.keys()]).toEqual(["Notes/talk 第1頁.png"]);
		expect(FakeNotice.made.map((n) => n.message)).toEqual(["已存到「Notes/talk 第1頁.png」"]);
	});

	it("W04 closing the tab answers a question that was still open", async () => {
		const { view, services } = await openTab();
		const answer = services.confirm("要繼續嗎？");
		await flush();
		expect(document.querySelector(".modal-container")).not.toBeNull();
		await view.onClose();
		expect(await answer).toBe(false);
		expect(document.querySelector(".modal-container")).toBeNull();
	});

	it("W04 the tab moving to another file answers a question that was still open", async () => {
		const { view, services } = await openTab();
		const answer = services.confirm("要繼續嗎？");
		await flush();
		await view.onUnloadFile({ path: "Notes/talk.deck" } as never);
		expect(await answer).toBe(false);
	});
});
