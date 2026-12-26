// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { deckFromBytes } from "../../src/core/io/container";
import { normProfile, FALLBACK_PROFILE_DEFAULTS } from "../../src/core/model/profile";
import { createDeck, registerNewDeck, type NewDeckDeps } from "../../src/shell/new-deck";
import { DEFAULT_SETTINGS, type PluginSettings } from "../../src/shell/settings";
import { Vault, bytesAt, env } from "./memory-vault";

// F10: a deck can be made inside Obsidian: from the menu of a folder in the file explorer and from the
// command "New deck". It is one blank slide with the settings remembered as the default for new decks, it
// opens at once, and it never takes the place of a file that is there.

type Rec = Record<string, unknown>;

function rig(vault: Vault, over: { lang?: string; profile?: unknown; open?: (path: string) => Promise<void> } = {}) {
	const notes: string[] = [];
	const opened: string[] = [];
	const value: PluginSettings = { ...DEFAULT_SETTINGS, profile: over.profile ? normProfile(over.profile, FALLBACK_PROFILE_DEFAULTS) : null };
	const deps: NewDeckDeps = {
		kit: { notice: (m) => void notes.push(m), lang: () => over.lang ?? "zh-TW", vault: env(vault) },
		settings: { value },
		win: window,
		open: over.open ?? ((path) => (opened.push(path), Promise.resolve())),
	};
	return { notes, opened, deps };
}
const readDeck = async (v: Vault, path: string) => (await deckFromBytes(v.files.get(path) as ArrayBuffer)) as Rec;

describe("F10 the new deck", () => {
	it("F10 is written into the folder as one blank slide, and opened", async () => {
		const v = new Vault(["Talks"]);
		const { deps, opened, notes } = rig(v);
		expect(await createDeck(deps, "Talks")).toBe("Talks/未命名簡報.deck");
		expect(opened).toEqual(["Talks/未命名簡報.deck"]);
		expect(notes).toEqual([]);
		const deck = await readDeck(v, "Talks/未命名簡報.deck");
		expect(deck).toMatchObject({ format: "deckjson", version: 1, title: "未命名簡報", fontMode: "locked", stage: { w: 1280, h: 720 }, zones: [] });
		expect(deck.pages).toHaveLength(1);
		expect((deck.pages as Rec[])[0]).toMatchObject({ bg: "FFFFFF", elements: [] });
		expect(v.files.size).toBe(1);
	});

	it("F10 in the top level of the vault, with the English name when the interface is not Chinese", async () => {
		const v = new Vault();
		const { deps } = rig(v, { lang: "en" });
		expect(await createDeck(deps, "")).toBe("Untitled deck.deck");
		expect((await readDeck(v, "Untitled deck.deck")).title).toBe("Untitled deck");
	});

	it("F10 never overwrites: a name that is taken, also in other letters, gets a number and the file there stays", async () => {
		const v = new Vault(["Talks"], ["Talks/untitled DECK.deck"]);
		const { deps } = rig(v, { lang: "en" });
		expect(await createDeck(deps, "Talks")).toBe("Talks/Untitled deck 1.deck");
		expect(await createDeck(deps, "Talks")).toBe("Talks/Untitled deck 2.deck");
		expect(bytesAt(v, "Talks/untitled DECK.deck")).toEqual([0, 0, 0]);
	});

	it("F10 a name taken between the look and the write gets the next number", async () => {
		const v = new Vault(["Talks"]);
		v.racer = "Talks/Untitled deck.deck";
		const { deps } = rig(v, { lang: "en" });
		expect(await createDeck(deps, "Talks")).toBe("Talks/Untitled deck 1.deck");
		expect(bytesAt(v, "Talks/Untitled deck.deck")).toEqual([9, 9, 9]);
	});

	it("F10 a folder whose name the export setting would refuse is still a folder of the vault", async () => {
		const v = new Vault(["Why?"]);
		const { deps } = rig(v, { lang: "en" });
		expect(await createDeck(deps, "Why?")).toBe("Why?/Untitled deck.deck");
	});

	it("F10 takes the size, reserved zones, fonts and language remembered as the default for new decks", async () => {
		const profile = { format: "deckjson-profile", name: "Brand", stage: { w: 960, h: 720 }, zones: [{ name: "Logo", x: 1, y: 2, w: 30, h: 40 }], fonts: { ea: "A", latin: "B", tableLatin: "C" }, lang: "ja-JP" };
		const v = new Vault();
		const { deps } = rig(v, { profile });
		const deck = await readDeck(v, (await createDeck(deps, "")) as string);
		expect(deck).toMatchObject({ profileName: "Brand", stage: { w: 960, h: 720 }, zones: [{ name: "Logo", x: 1, y: 2, w: 30, h: 40 }], fonts: { ea: "A", latin: "B", tableLatin: "C" }, lang: "ja-JP" });
	});

	it("F10 a write that fails is told with the reason, opens nothing and leaves nothing", async () => {
		const v = new Vault(["Talks"]);
		v.failFile = true;
		const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
		const { deps, notes, opened } = rig(v);
		expect(await createDeck(deps, "Talks")).toBeNull();
		expect(notes).toEqual(["無法新增簡報：disk full"]);
		expect(opened).toEqual([]);
		expect(v.files.size).toBe(0);
		log.mockRestore();
	});

	it("F10 a deck that was made but could not be opened is told with its path", async () => {
		const v = new Vault(["Talks"]);
		const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
		const { deps, notes } = rig(v, { open: () => Promise.reject(new Error("no tab")) });
		expect(await createDeck(deps, "Talks")).toBe("Talks/未命名簡報.deck");
		expect(notes).toEqual(["已新增「Talks/未命名簡報.deck」，但打不開：no tab"]);
		log.mockRestore();
	});
});

describe("F10 where it is asked for", () => {
	function host(v: Vault, active: string | null = null) {
		const commands: { id: string; name: string; callback: () => void }[] = [];
		const items: { title: string; icon: string; section: string; click: () => void }[] = [];
		let onMenu: (menu: unknown, file: unknown) => void = () => undefined;
		const asked: unknown[][] = [];
		const opened: string[] = [];
		const app = {
			vault: { getFileByPath: (path: string) => (v.files.has(path) ? { path } : null) },
			fileManager: { getNewFileParent: (...a: unknown[]) => (asked.push(a), { path: "/", isRoot: () => true }) },
			workspace: {
				getActiveFile: () => (active === null ? null : { path: active }),
				getLeaf: (kind: unknown) => ({ openFile: (f: { path: string }) => (asked.push(["leaf", kind]), opened.push(f.path), Promise.resolve()) }),
				on: (name: string, fn: typeof onMenu) => ((onMenu = fn), { name }),
			},
		};
		const plugin = { app, addCommand: (c: (typeof commands)[number]) => void commands.push(c), registerEvent: vi.fn() };
		const { deps } = rig(v);
		registerNewDeck(plugin as never, deps);
		const menu = {
			addItem(build: (item: unknown) => void) {
				const it = { title: "", icon: "", section: "", click: (): void => undefined };
				const item = {
					setTitle: (t: string) => ((it.title = t), item),
					setIcon: (i: string) => ((it.icon = i), item),
					setSection: (s: string) => ((it.section = s), item),
					onClick: (fn: () => void) => ((it.click = fn), item),
				};
				build(item);
				items.push(it);
				return menu;
			},
		};
		return { commands, items, opened, asked, plugin, rightClick: (file: unknown) => onMenu(menu, file) };
	}
	const settle = () => vi.waitFor(() => new Promise<void>((r) => setTimeout(r, 20)));

	it("F10 the menu of a folder has the item, next to Obsidian's own new items, and it makes the deck in that folder", async () => {
		const v = new Vault(["Talks"]);
		const h = host(v);
		h.rightClick({ path: "Talks", children: [], isRoot: () => false });
		expect(h.items.map((i) => [i.title, i.section])).toEqual([["新增簡報", "action-primary"]]);
		h.items[0]?.click();
		await vi.waitFor(() => expect(h.opened).toEqual(["Talks/未命名簡報.deck"]));
		expect(h.plugin.registerEvent).toHaveBeenCalledTimes(1);
	});

	it("F10 the empty part of the file explorer is the top level; a file has no such item", async () => {
		const v = new Vault();
		const h = host(v);
		h.rightClick({ path: "a.md" });
		expect(h.items).toEqual([]);
		h.rightClick({ path: "/", children: [], isRoot: () => true });
		h.items[0]?.click();
		await vi.waitFor(() => expect(h.opened).toEqual(["未命名簡報.deck"]));
	});

	it("F10 the command makes it where Obsidian puts new notes, asked with the open file, in the current tab", async () => {
		const v = new Vault();
		const h = host(v, "Notes/a.md");
		expect(h.commands.map((c) => [c.id, c.name])).toEqual([["new-deck", "新增簡報"]]);
		h.commands[0]?.callback();
		await vi.waitFor(() => expect(h.opened).toEqual(["未命名簡報.deck"]));
		expect(h.asked).toEqual([["Notes/a.md", "未命名簡報.deck"], ["leaf", false]]);
		await settle();
		expect(v.files.size).toBe(1);
	});
});
