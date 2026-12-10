// @vitest-environment happy-dom
import { Window } from "happy-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createKit, type KitApi } from "../../src/shell/kit";
import { editorServices } from "../../src/shell/services";
import { SettingsStore } from "../../src/shell/settings";
import { FakeModal, FakeNotice, flush, resetFakes, stubFileWindow } from "./dialog-fakes";
import { Vault, bytesAt, env } from "./memory-vault";

// W04: what the shell hands the editor as `services` (notify, confirm, prompt, pickFile, saveFile, and the two
// that W03 connected, saveGrid and rememberProfile): they are put together from Obsidian's Notice and
// Modal, a hidden file input and the vault, and they read the tab's window and file when they are
// called, not when the tab was opened.

let lang = "zh-TW";
const persisted: unknown[] = [];

async function setup(opts: { vault?: Vault; location?: "attachment" | "beside" | "folder"; folder?: string; deck?: string | null; doc?: () => Document } = {}) {
	const vault = opts.vault ?? new Vault();
	const store = await SettingsStore.open({ load: () => Promise.resolve({ exportLocation: opts.location ?? "folder", exportFolder: opts.folder ?? "Exports" }), save: (d) => (persisted.push(d), Promise.resolve()) });
	const api: KitApi = { Modal: FakeModal as never, Notice: FakeNotice as never, app: {} as never, getLanguage: () => lang, vault: env(vault) };
	const kit = createKit(api);
	const ctx = { doc: opts.doc ?? (() => document), deckPath: () => (opts.deck === undefined ? "Notes/talk.deck" : opts.deck) };
	const made = editorServices(store, kit, ctx);
	return { vault, store, kit, ...made };
}
const told = () => FakeNotice.made.map((n) => n.message);
const png = (bytes: number[]) => new Blob([new Uint8Array(bytes)], { type: "image/png" });

afterEach(() => {
	lang = "zh-TW";
	persisted.length = 0;
	resetFakes();
});

describe("W04 the services the editor gets", () => {
	it("W04 all seven are there when the plugin has settings and the shell kit", async () => {
		const { services } = await setup();
		for (const name of ["pickFile", "confirm", "prompt", "notify", "saveFile", "saveGrid", "rememberProfile"] as const) expect(typeof services[name], name).toBe("function");
	});

	it("W04 without the kit only the two for the settings are given, and without the settings store only the five for the shell", async () => {
		const withKit = await setup();
		expect(Object.keys(editorServices(undefined, withKit.kit, { doc: () => document, deckPath: () => null }).services).sort()).toEqual(["confirm", "notify", "pickFile", "prompt", "saveFile"]);
		expect(Object.keys(editorServices(withKit.store, undefined, { doc: () => document, deckPath: () => null }).services).sort()).toEqual(["rememberProfile", "saveGrid"]);
	});
});

describe("W04 notify", () => {
	it("W04 notify shows the message in an Obsidian Notice, as it is", async () => {
		const { services } = await setup();
		services.notify?.("option JSON 解析失敗：第 3 行\n請檢查逗號");
		expect(told()).toEqual(["option JSON 解析失敗：第 3 行\n請檢查逗號"]);
	});

	it("W04 a long message stays on screen longer than a short one, and none for less than the default", async () => {
		const { services } = await setup();
		services.notify?.("短");
		services.notify?.("很長的說明".repeat(40));
		const [short, long] = FakeNotice.made;
		expect(short?.duration).toBeGreaterThanOrEqual(4000);
		expect(long?.duration).toBeGreaterThan(short?.duration ?? 0);
		expect(long?.duration).toBeLessThanOrEqual(20000);
	});
});

describe("W04 saveFile", () => {
	it("W04 writes the bytes into the vault and says where", async () => {
		const { services, vault } = await setup();
		await services.saveFile?.("snap.png", png([1, 2, 3, 250]));
		expect(bytesAt(vault, "Exports/snap.png")).toEqual([1, 2, 3, 250]);
		expect(told()).toEqual(["已存到「Exports/snap.png」"]);
	});

	it("W04 says it in English when Obsidian is", async () => {
		lang = "en";
		const { services } = await setup();
		await services.saveFile?.("snap.png", png([1]));
		expect(told()).toEqual(["Saved to Exports/snap.png"]);
	});

	it("W04 a second file with the same name does not replace the first and the message names the new one", async () => {
		const { services, vault } = await setup();
		await services.saveFile?.("snap.png", png([1]));
		await services.saveFile?.("snap.png", png([2]));
		expect(bytesAt(vault, "Exports/snap.png")).toEqual([1]);
		expect(bytesAt(vault, "Exports/snap 1.png")).toEqual([2]);
		expect(told()[1]).toBe("已存到「Exports/snap 1.png」");
	});

	it("W04 follows the setting as it is when called: the location and the folder can change while the tab stays open", async () => {
		const { services, store, vault } = await setup();
		await store.update({ exportLocation: "beside" });
		await services.saveFile?.("a.png", png([1]));
		await store.update({ exportLocation: "folder", exportFolder: "Other" });
		await services.saveFile?.("b.png", png([2]));
		expect([...vault.files.keys()]).toEqual(["Notes/a.png", "Other/b.png"]);
	});

	it("W04 a failed write is told and the call still ends normally (the editor does not catch it everywhere)", async () => {
		const { services, vault } = await setup();
		const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
		vault.failFile = true;
		await expect(Promise.resolve(services.saveFile?.("snap.png", png([1])))).resolves.toBeUndefined();
		expect(told()).toEqual(["無法存檔「snap.png」：disk full"]);
		err.mockRestore();
	});

	it("W04 a refused folder setting says why and writes nothing", async () => {
		const { services, vault } = await setup({ folder: "a:b" });
		await services.saveFile?.("snap.png", png([1]));
		expect(vault.calls).toEqual([]);
		expect(told()).toEqual(["無法存檔「snap.png」：資料夾名稱不能含 :。"]);
	});

	it("W04 a tab with no file cannot be saved beside, and the message says so", async () => {
		const { services, vault } = await setup({ location: "beside", deck: null });
		await services.saveFile?.("snap.png", png([1]));
		expect(vault.calls).toEqual([]);
		expect(told()).toEqual(["無法存檔「snap.png」：這個分頁沒有開啟的檔案，不知道存到哪裡。"]);
	});

	it("W04 a name with a path in it is written as one file name, and the message shows the name used", async () => {
		const { services, vault } = await setup();
		await services.saveFile?.("../../x.png", png([1]));
		expect([...vault.files.keys()]).toEqual(["Exports/--..-x.png"]);
		expect(told()).toEqual(["已存到「Exports/--..-x.png」"]);
	});
});

describe("W04 the dialogs and the file picker use the window of the tab as it is when they are asked", () => {
	it("W04 confirm and prompt open in the tab's current document", async () => {
		const pop = new Window().document as unknown as Document;
		let current: Document = document;
		const { services } = await setup({ doc: () => current });
		current = pop;
		const a = services.confirm?.("q");
		await flush();
		expect(pop.querySelector(".modal-container")).not.toBeNull();
		(FakeModal.made[0] as FakeModal).button("確定").click();
		expect(await a).toBe(true);
		current = document;
		const b = services.prompt?.("n", "x");
		await flush();
		expect(document.querySelector(".modal-container")).not.toBeNull();
		(FakeModal.made[1] as FakeModal).button("取消").click();
		expect(await b).toBeNull();
	});

	it("W04 pickFile opens the input in the tab's document and tells which kinds are taken when another kind is chosen", async () => {
		const pop = new Window();
		const doc = pop.document as unknown as Document;
		const { clicks, restore } = stubFileWindow(pop);
		const { services } = await setup({ doc: () => doc });
		const p = services.pickFile?.("image/png,image/jpeg");
		const input = clicks[0] as HTMLInputElement;
		expect(input.ownerDocument).toBe(doc);
		Object.defineProperty(input, "files", { value: [new File(["x"], "n.txt", { type: "text/plain" })] });
		input.dispatchEvent(new Event("change"));
		expect(await p).toBeNull();
		expect(told()).toEqual(["「n.txt」不是可選的檔案類型，只收：image/png、image/jpeg。"]);
		restore();
	});
});

describe("W04 a tab that goes away leaves nothing waiting", () => {
	it("W04 dispose answers an open dialog and a pending pick, and the services work again afterwards", async () => {
		const { restore } = stubFileWindow(window);
		try {
			const { services, dispose } = await setup();
			const ask = services.prompt?.("n", "x");
			const pick = services.pickFile?.("image/png");
			await flush();
			dispose();
			expect(await ask).toBeNull();
			expect(await pick).toBeNull();
			expect(document.querySelector(".modal-container")).toBeNull();
			const again = services.confirm?.("q");
			await flush();
			(FakeModal.made.at(-1) as FakeModal).button("確定").click();
			expect(await again).toBe(true);
		} finally {
			restore();
		}
	});

	it("W04 the plugin unloading (kit.dispose) closes every open dialog", async () => {
		const { services, kit } = await setup();
		const a = services.confirm?.("q");
		await flush();
		kit.dispose();
		expect(await a).toBe(false);
	});
});

describe("W04 the settings services stay connected", () => {
	it("W04 saveGrid and rememberProfile still reach the store (W03)", async () => {
		const { services, store } = await setup();
		services.saveGrid?.({ on: true, size: 24, snap: true, color: "000000", alpha: 0.2 } as never);
		await store.idle();
		expect(store.value.grid).not.toBeNull();
		expect(await services.rememberProfile?.(null)).toBe(true);
	});
});
