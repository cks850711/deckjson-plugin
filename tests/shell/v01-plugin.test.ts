// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dialogStringsFor } from "../../src/shell/dialog-i18n";
import { docUi } from "../../src/shell/doc-ui";
import { createKit } from "../../src/shell/kit";
import { FolderCopyStore } from "../../src/shell/working-copy";
import { asBuffer, deckOf, fileOf, text, V1, video, videoBytes, videosIn } from "../core/v01-helpers";
import { CopyFolder } from "./copy-folder";
import { FakeModal, FakeNotice, resetFakes } from "./dialog-fakes";
import { until } from "./doc-rig";
import { pluginClass, type LoadedPlugin } from "./load-main";

// V01 in the plugin as main.ts puts it together: a working copy whose deck is gone becomes a new file with its video.

const DIR = "conf/plugins/deckjson/recovery";
const PATH = "Notes/gone.deck";
const A = videoBytes(1);
const loaded: LoadedPlugin[] = [];
afterEach(() => {
	for (const plugin of loaded.splice(0)) for (const fn of plugin.undo.reverse()) fn();
	resetFakes();
	vi.restoreAllMocks();
});

async function load(hurt: (folder: CopyFolder) => void | Promise<void> = () => undefined) {
	const folder = new CopyFolder();
	const copy = { path: PATH, savedAt: Date.now(), baseHash: "h", bytes: asBuffer(await fileOf(deckOf([video("v", V1), text("t")]), {})) };
	await new FolderCopyStore(folder, DIR).write(copy, undefined, { videos: [{ name: V1, blob: new Blob([A as BlobPart]) }], failed: () => undefined });
	await hurt(folder);
	const made = new Map<string, ArrayBuffer>();
	const app = {
		vault: {
			adapter: folder, configDir: "conf", on: () => ({}), getAbstractFileByPath: (p: string) => (p === "Notes" || made.has(p) ? {} : null), getFileByPath: () => null,
			createBinary: (p: string, bytes: ArrayBuffer) => (made.set(p, bytes), Promise.resolve()),
		},
		workspace: { on: () => ({}), onLayoutReady: (fn: () => void) => fn(), layoutReady: true, activeLeaf: null, iterateAllLeaves: () => undefined, getLeavesOfType: () => [], containerEl: document.body },
	};
	const DeckPlugin = await pluginClass();
	const plugin = new DeckPlugin(app, { id: "deckjson", dir: "conf/plugins/deckjson" });
	loaded.push(plugin);
	await plugin.onload();
	await until(() => FakeModal.made.length > 0);
	return { folder, made };
}
const s = dialogStringsFor("zh-TW");

describe("V01 a working copy whose deck is gone", () => {
	it("V01 is made a new file that has the video, and then goes with its video", async () => {
		const { folder, made } = await load();
		FakeModal.made[0]?.button(s.leftoverRecover).click();
		await until(() => folder.files.size === 0);
		expect(videosIn(made.get(PATH) as ArrayBuffer)).toEqual({ [V1]: A });
		expect([...folder.files.keys()]).toEqual([]);
	});

	it("V01 is thrown away with its video", async () => {
		const { folder, made } = await load();
		FakeModal.made[0]?.button(s.leftoverDiscard).click();
		await until(() => folder.files.size === 0);
		expect([...folder.files.keys()]).toEqual([]);
		expect(made.size).toBe(0);
	});

	it("V01 is made a new file while its video is not whole: what there is of it stays, for the new file", async () => {
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		const isVideo = (k: string) => k.endsWith(".mp4");
		const { folder, made } = await load((f) => {
			for (const k of [...f.files.keys()].filter(isVideo)) f.files.set(k, asBuffer(A.slice(0, 10)));
		});
		const at = [...folder.files.keys()].find(isVideo) ?? "";
		FakeModal.made[0]?.button(s.leftoverRecover).click();
		await until(() => FakeNotice.made.length > 0);
		expect(videosIn(made.get(PATH) as ArrayBuffer)).toEqual({});
		expect(folder.files.has(at)).toBe(true);
		const markers = [...folder.files].filter(([k]) => k.endsWith(".json")).map(([, v]) => JSON.parse(v as string) as unknown);
		expect(markers).toMatchObject([{ path: PATH, saved: true, lacks: { [V1]: at.split("/").pop() } }]);
	});

	it("V01 the new file gets a path another deck's copy is kept for: that copy is not written over, and this one stays", async () => {
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		const other = { path: "Notes/gone (1).deck", savedAt: Date.now() + 1000, baseHash: "other", bytes: asBuffer(await fileOf(deckOf([text("t", "other")]), {})) };
		const { folder, made } = await load(async (f) => {
			for (const k of [...f.files.keys()].filter((name) => name.endsWith(".mp4"))) f.files.set(k, asBuffer(A.slice(0, 10)));
			await new FolderCopyStore(f, DIR).write(other);
		});
		made.set(PATH, new ArrayBuffer(0)); // the deck is back while the question is open
		FakeModal.made[0]?.button(s.leftoverRecover).click();
		await until(() => made.has(other.path) && FakeNotice.made.length > 0);
		const store = new FolderCopyStore(folder, DIR);
		expect(await store.read(other.path)).toMatchObject({ baseHash: "other" });
		expect(await store.read(PATH)).toMatchObject({ baseHash: "h" });
	});

	it("V01 a copy that is only there for a video says so, and not that changes would be lost", async () => {
		const path = "Notes/only.deck";
		await load(async (f) => {
			f.files.clear();
			const copy = { path, savedAt: 1, baseHash: "h", bytes: asBuffer(await fileOf(deckOf([video("v", V1)]), {})), saved: true };
			await new FolderCopyStore(f, DIR).write(copy, undefined, { videos: [{ name: V1, blob: new Blob([A as BlobPart]) }], failed: () => undefined });
		});
		const said = FakeModal.made[0]?.contentEl.textContent ?? "";
		for (const line of s.leftoverVideosBody(path, new Date(1).toLocaleString("zh-TW"))) expect(said).toContain(line);
	});

	it("V01 stays when the video cannot be read just now, and that is told", async () => {
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		const { folder, made } = await load((f) => void (f.refuse = ".mp4"));
		const before = [...folder.files.keys()];
		FakeModal.made[0]?.button(s.leftoverRecover).click();
		await until(() => FakeNotice.made.length > 0);
		expect(made.size).toBe(0);
		expect([...folder.files.keys()]).toEqual(before);
		expect(before).toHaveLength(3);
	});
});

describe("V01 how main.ts connects it", () => {
	it("V01 the tabs and the start-up question have the same store of videos", () => {
		/* Read as text: nothing else would notice it missing before a video is lost. */
		const lines = readFileSync("src/shell/main.ts", "utf8").split("\n").map((line) => line.trim());
		expect(lines.filter((line) => line.includes("new MediaStore("))).toEqual(["const media = new MediaStore();"]);
		expect(lines).toContain("registerDeckView(this, { FileView, Scope, getLanguage, settings, kit, docs: { copies, timers, media }, tabs, claimsExtension: true });");
		expect(lines).toContain("startLeftovers(this, kit, recoveryDir, copies, media);");
	});

	it.each(["zh-TW", "en"])("V01 what is told about videos is a notice, in %s", (lang) => {
		const kit = createKit({ Modal: FakeModal as never, Notice: FakeNotice as never, app: {} as never, getLanguage: () => lang, vault: {} as never });
		const ui = docUi(kit, () => PATH, () => ({ doc: document }));
		ui.videosMissing?.(2);
		ui.videoNotKept?.("ENOSPC");
		const [missing, kept] = FakeNotice.made.map((n) => n.message);
		expect(missing).toContain("2");
		expect(kept).toContain("ENOSPC");
		expect([missing, kept].every((m) => /[㐀-鿿]/.test(String(m)) === (lang === "zh-TW"))).toBe(true);
	});
});
