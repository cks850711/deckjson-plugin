// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { deckFromBytes } from "../../src/core/io/container";
import { dialogStringsFor } from "../../src/shell/dialog-i18n";
import { hashBytes, hashText } from "../../src/shell/hash";
import { FolderCopyStore, listCopies } from "../../src/shell/working-copy";
import { CopyFolder } from "./copy-folder";
import { FakeModal, FakeNotice, resetFakes } from "./dialog-fakes";
import { bytesOf, deckWith, settle, until } from "./doc-rig";
import { pluginClass, type LoadedPlugin } from "./load-main";

// F12 in the plugin as main.ts puts it together: the vault says a deck was renamed, and its working copy goes along.

const DIR = "conf/plugins/deckjson/recovery";
const A = "Notes/a.deck";
const B = "Notes/b.deck";
const loaded: LoadedPlugin[] = [];
afterEach(() => {
	for (const plugin of loaded.splice(0)) for (const fn of plugin.undo.reverse()) fn();
	resetFakes();
	vi.restoreAllMocks();
});

/** The plugin, loaded on a vault with these files; `before` puts copies into its folder first. */
async function load(paths: string[], before: (store: FolderCopyStore) => Promise<void>) {
	const folder = new CopyFolder();
	await before(new FolderCopyStore(folder, DIR));
	const files = await Promise.all(paths.map(async (path) => ({ path, bytes: await bytesOf(deckWith(`file ${path}`)) })));
	const listeners: ((file: { path: string }, old: string) => void)[] = [];
	const at = (path: string) => files.find((f) => f.path === path) ?? null;
	const app = {
		vault: {
			adapter: folder, configDir: "conf",
			on: (name: string, fn: never) => (name === "rename" && listeners.push(fn), {}),
			getAbstractFileByPath: at, getFileByPath: at, readBinary: (f: { bytes: ArrayBuffer }) => Promise.resolve(f.bytes),
		},
		workspace: { on: () => ({}), onLayoutReady: (fn: () => void) => fn(), layoutReady: true, activeLeaf: null, iterateAllLeaves: () => undefined, getLeavesOfType: () => [], containerEl: document.body },
	};
	const DeckPlugin = await pluginClass();
	const plugin = new DeckPlugin(app, { id: "deckjson", dir: "conf/plugins/deckjson" });
	loaded.push(plugin);
	await plugin.onload();
	const move = vi.spyOn(FolderCopyStore.prototype, "move");
	return {
		folder, files,
		/** Renames a file as Obsidian does and waits for what follows; the plugin's own store. */
		rename: async (from: string, to: string): Promise<FolderCopyStore> => {
			const file = at(from) as { path: string };
			file.path = to;
			for (const fn of listeners) fn(file, from);
			await Promise.all(move.mock.results.map((r) => (r.value as Promise<void>).catch(() => undefined)));
			return move.mock.contexts[0] as FolderCopyStore;
		},
		all: async () => {
			const store = new FolderCopyStore(folder, DIR);
			const texts = (await listCopies(folder, DIR)).map(async ({ path }) => {
				const deck = (await deckFromBytes((await store.read(path))?.bytes as ArrayBuffer)) as { pages: { elements: { text: string }[] }[] };
				return `${path}: ${String(deck.pages[0]?.elements[0]?.text)}`;
			});
			return (await Promise.all(texts)).sort();
		},
	};
}
const put = async (store: FolderCopyStore, path: string, text: string, baseHash = "h") => store.write({ path, savedAt: Date.now(), baseHash, bytes: await bytesOf(deckWith(text)) });

describe("F12 the plugin as it is loaded", () => {
	it("F12 a deck is renamed: its copy is under the new name, and one that was there is under a free one", async () => {
		const p = await load([A, "Notes/b (1).deck"], async (store) => {
			await put(store, A, "one");
			await put(store, B, "two");
		});
		const store = await p.rename(A, B);
		expect(await p.all()).toEqual(["Notes/b (2).deck: two", `${B}: one`]);
		/* A tab that finds another deck's copy in its way: the plugin's store knows the vault's files too. */
		await store.clear("Notes/b (2).deck");
		await put(store, "Notes/x.deck", "x");
		await store.write({ path: B, savedAt: 1, baseHash: "h", bytes: await bytesOf(deckWith("three")) }, {});
		expect(await p.all()).toEqual(["Notes/b (2).deck: three", `${B}: one`, "Notes/x.deck: x"].sort());
	});

	it("F12 a damaged copy in the way is kept aside, and a notice says where", async () => {
		const p = await load([A], (store) => put(store, B, "two"));
		p.folder.files.set(`${DIR}/copy-${hashText(B)}.deck`, new Uint8Array([1]).buffer);
		FakeNotice.made.length = 0;
		await p.rename(A, B);
		const at = [...p.folder.files.keys()].find((k) => k.includes("/kept-") && k.endsWith(".deck"));
		expect(at).toBeDefined();
		const said = FakeNotice.made.map((n) => JSON.stringify(n)).join();
		expect(said).toContain(B);
		expect(said).toContain(at);
	});

	it("F12 another program renamed the deck and it gets its name back in Obsidian: the copy is still under it", async () => {
		const own = hashBytes(await bytesOf(deckWith("file Notes/other.deck")));
		for (const [base, kept] of [[own, `${A}: one`], ["h", "Notes/a (1).deck: one"]] as const) {
			const p = await load(["Notes/other.deck"], (store) => put(store, A, "one", base));
			await p.rename("Notes/other.deck", A);
			expect(await p.all()).toEqual([kept]);
		}
	});

	it("F12 the same, but the deck cannot be read just now: the copy is taken for another one's and still kept", async () => {
		const own = hashBytes(await bytesOf(deckWith("file Notes/other.deck")));
		const p = await load(["Notes/other.deck"], (store) => put(store, A, "one", own));
		(p.files[0] as { bytes: unknown }).bytes = Promise.reject(new Error("EBUSY"));
		await p.rename("Notes/other.deck", A);
		expect(await p.all()).toEqual(["Notes/a (1).deck: one"]);
	});

	it("F12 the same with the deck open in a tab, which was not asked about that copy: it is not the tab's to write over", async () => {
		const own = hashBytes(await bytesOf(deckWith("file Notes/other.deck")));
		const p = await load(["Notes/other.deck", "Notes/y.deck"], (store) => put(store, A, "one", own));
		const store = await p.rename("Notes/y.deck", "Notes/z.deck");
		await store.read("Notes/other.deck", {});
		await p.rename("Notes/other.deck", A);
		expect(await p.all()).toEqual(["Notes/a (1).deck: one"]);
	});

	const answer = async () => {
		FakeModal.made[0]?.button(dialogStringsFor("zh-TW").leftoverDiscard).click();
		await settle();
	};

	it("F12 the start-up question is answered after another deck got the path: that deck's copy stays", async () => {
		const p = await load([A], async (store) => {
			await put(store, A, "one");
			await put(store, B, "two");
		});
		await until(() => FakeModal.made.length > 0);
		await p.rename(A, B);
		await answer();
		expect(await p.all()).toEqual(["Notes/b (1).deck: two", `${B}: one`]);
	});

	it("F12 the start-up question is answered while a tab has that copy: it is left to the tab", async () => {
		for (const tab of [{}, undefined]) {
			resetFakes();
			const p = await load(["Notes/y.deck"], (store) => put(store, B, "two"));
			await until(() => FakeModal.made.length > 0);
			const store = await p.rename("Notes/y.deck", "Notes/z.deck");
			await store.read(B, tab);
			await answer();
			expect(await p.all()).toEqual(tab ? [`${B}: two`] : []);
			vi.restoreAllMocks();
		}
	});
});
