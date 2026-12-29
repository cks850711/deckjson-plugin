// @vitest-environment happy-dom
import { Window } from "happy-dom";
import type { App } from "obsidian";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mount } from "../../src/editor/index";
import { draggedImages, MOST_BYTES } from "../../src/shell/dragged-image";
import { createKit } from "../../src/shell/kit";
import { editorServices } from "../../src/shell/services";
import { installFakeCanvas } from "../core/render-dom";
import { FakeModal, FakeNotice, resetFakes } from "./dialog-fakes";
import { Vault, env } from "./memory-vault";

installFakeCanvas();

// K90: what the shell says about a drag out of Obsidian's file list. Obsidian keeps what is being dragged in
// app.dragManager.draggable, {type: "file", file} or {type: "files", files}, and puts one obsidian:// address per
// file into the drag (read in 1.13.7's code and in the running program, 2026-12-30). The file read is always the
// vault's own object that is being dragged; an address is only compared, never followed.

interface FakeFile { path: string; extension: string; stat: { size: number } }
const entry = (path: string, size = 8): FakeFile => ({ path, extension: path.slice(path.lastIndexOf(".") + 1), stat: { size } });
const folder = (path: string) => ({ path, name: path, children: [] });
const address = (path: string, vault = "v") => `obsidian://open?vault=${vault}&file=${encodeURIComponent(path)}`;

function world(inVault: FakeFile[]) {
	const reads: string[] = [];
	const app = {
		dragManager: { draggable: null as unknown },
		vault: {
			getFileByPath: (path: string) => inVault.find((f) => f.path === path) ?? null,
			readBinary: (f: FakeFile) => (reads.push(f.path), Promise.resolve(new TextEncoder().encode(f.path).buffer)),
		},
	};
	const ask = draggedImages(app as unknown as App, () => true);
	const event = (type: string, text: string, keys: object = {}) =>
		Object.assign(new Event(type), { shiftKey: false, altKey: false, dataTransfer: { getData: (t: string) => (t === "text/plain" ? text : "") }, ...keys }) as unknown as DragEvent;
	/** Obsidian's file list starts a drag of `items` (one row, or several that are selected). */
	const drag = (...items: { path: string }[]) => {
		app.dragManager.draggable = items.length === 1 ? { type: "stat" in (items[0] as object) ? "file" : "folder", file: items[0] } : { type: "files", files: items };
		return items.filter((i) => "stat" in i).map((i) => address(i.path)).join("\n");
	};
	const over = (keys?: object) => ask(event("dragover", "", keys), document);
	const drop = (text: string, keys?: object, doc = document) => ask(event("drop", text, keys), doc);
	return { app, reads, drag, over, drop, ask };
}

afterEach(() => {
	resetFakes();
	vi.restoreAllMocks();
});

describe("K90 which drags are a picture", () => {
	it("K90 a PNG or JPEG of this vault is, over the slide and when dropped, and becomes a file of its kind with its bytes", async () => {
		for (const [path, type] of [["a b/圖 #1.png", "image/png"], ["p.JPG", "image/jpeg"], ["p.jpeg", "image/jpeg"]] as const) {
			const f = entry(path);
			const w = world([f]);
			const text = w.drag(f);
			expect(w.over(), path).not.toBeNull();
			const got = await w.drop(text)?.read();
			expect(got?.type, path).toBe(type);
			expect(got?.name, path).toBe(path.slice(path.lastIndexOf("/") + 1));
			expect(await got?.text(), path).toBe(path);
		}
	});

	it("K90 nothing is read while it is only dragged over", () => {
		const f = entry("a.png");
		const w = world([f]);
		w.drag(f);
		w.over();
		expect(w.reads).toEqual([]);
	});

	it("K90 a note, a deck, other pictures, a folder and a file without a kind are not", () => {
		for (const item of [entry("n.md"), entry("d.deck"), entry("a.gif"), entry("a.svg"), entry("a.webp"), { ...entry("png"), extension: "" }, folder("pics.png"), folder("pics")]) {
			const w = world("stat" in item ? [item] : []);
			const text = w.drag(item);
			expect(w.over(), item.path).toBeNull();
			expect(w.drop(text), item.path).toBeNull();
		}
	});

	it("K90 of several the first PNG or JPEG is taken; what is inside a dragged folder is not looked at", async () => {
		const files = [entry("n.md"), entry("b.jpg"), entry("a.png")];
		const w = world(files);
		expect((await w.drop(w.drag(folder("pics"), ...files))?.read())?.name).toBe("b.jpg");
		expect(w.reads).toEqual(["b.jpg"]);
		expect(w.drop(w.drag(folder("pics"), entry("n.md")))).toBeNull();
	});

	it("K90 with the key held that opens a dragged file in this tab, the drag is left to Obsidian", () => {
		const f = entry("a.png");
		const mac = world([f]);
		const text = mac.drag(f);
		expect(mac.over({ shiftKey: true })).toBeNull();
		expect(mac.drop(text, { shiftKey: true })).toBeNull();
		expect(mac.over({ altKey: true })).not.toBeNull();
		const other = draggedImages(mac.app as unknown as App, () => false);
		const e = (keys: object) => Object.assign(new Event("dragover"), { shiftKey: false, altKey: false, ...keys }) as unknown as DragEvent;
		expect(other(e({ altKey: true }), document)).toBeNull();
		expect(other(e({ shiftKey: true }), document)).not.toBeNull();
	});
});

describe("K90 nothing but the file being dragged can be read", () => {
	it("K90 an address alone reads nothing, whatever it names", () => {
		const w = world([entry("a.png")]);
		for (const text of [address("a.png"), address("a.png", "other"), address("../../secret.png"), "obsidian://open?path=%2Fetc%2Fa.png", "file:///etc/a.png"]) {
			expect(w.drop(text), text).toBeNull();
		}
		expect(w.reads).toEqual([]);
	});

	it("K90 a file object that is not the vault's own is refused", () => {
		const real = entry("a.png");
		const w = world([real]);
		for (const fake of [entry("../a.png"), entry("/etc/a.png"), entry("%2e%2e/a.png"), entry("a.png")]) {
			expect(w.drop(w.drag(fake)), fake.path).toBeNull();
		}
		expect(w.reads).toEqual([]);
	});

	it("K90 a drag from elsewhere, dropped while Obsidian still holds the last one, inserts nothing", () => {
		const f = entry("pics/a.png");
		const w = world([f, entry("a.png")]);
		w.drag(f);
		for (const text of ["", "some text", address("other.png"), address("a.png"), address("more/pics/a.png")]) expect(w.drop(text), text).toBeNull();
		expect(w.reads).toEqual([]);
	});

	it("K90 when Obsidian has no such property, or it holds something else, nothing happens and nothing is thrown", () => {
		const f = entry("a.png");
		const w = world([f]);
		const odd: unknown[] = [undefined, null, 5, "file", {}, { type: "file" }, { type: "file", file: null }, { type: "file", file: "a.png" }, { type: "file", file: { path: 5 } }, { type: "files", files: 3 }, { type: "files", files: [null, 1, "a.png"] }, { type: "link", file: f, linktext: "a.png" }];
		for (const d of odd) {
			w.app.dragManager.draggable = d;
			expect(w.over(), JSON.stringify(d)).toBeNull();
			expect(w.drop(address("a.png")), JSON.stringify(d)).toBeNull();
		}
		for (const manager of [undefined, null, 7]) {
			const app = { ...w.app, dragManager: manager } as unknown as App;
			expect(draggedImages(app, () => true)(new Event("dragover") as DragEvent, document)).toBeNull();
		}
	});
});

describe("K90 reading it", () => {
	it("K90 a file too large for any picture the editor can hold is refused by its size, without being read", async () => {
		const f = entry("huge.png", MOST_BYTES + 1);
		const w = world([f]);
		expect(await w.drop(w.drag(f))?.read()).toBeNull();
		expect(w.reads).toEqual([]);
		const g = entry("large.png", MOST_BYTES);
		const v = world([g]);
		expect(await v.drop(v.drag(g))?.read()).not.toBeNull();
	});

	it("K90 the limit is what one text of the browser can hold as base64, so no file is refused that a drop from outside takes", () => {
		const longest = 2 ** 29 - 24;
		expect(MOST_BYTES).toBeGreaterThanOrEqual(Math.floor(longest / 4) * 3);
	});

	it("K90 a file that cannot be read (deleted meanwhile) gives none", async () => {
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		const f = entry("a.png");
		const w = world([f]);
		const dropped = w.drop(w.drag(f));
		w.app.vault.readBinary = () => Promise.reject(new Error("ENOENT"));
		expect(await dropped?.read()).toBeNull();
	});

	it("K90 the file belongs to the window the tab is in", async () => {
		const pop = new Window();
		const f = entry("a.png");
		const w = world([f]);
		const got = await w.drop(w.drag(f), undefined, pop.document as unknown as Document)?.read();
		expect(got).toBeInstanceOf(pop.File);
	});
});

describe("K90 the tab's services", () => {
	const kitOf = (w: ReturnType<typeof world>) =>
		createKit({ Modal: FakeModal as never, Notice: FakeNotice as never, app: {} as never, getLanguage: () => "zh-TW", vault: env(new Vault()), draggedImage: w.ask });

	it("K90 the editor is given the question, asked with the tab's window as it is then", async () => {
		const f = entry("a.png");
		const w = world([f]);
		const pop = new Window();
		let doc: Document = document;
		const { services } = editorServices(undefined, kitOf(w), { doc: () => doc, deckPath: () => null });
		const text = w.drag(f);
		doc = pop.document as unknown as Document;
		const e = Object.assign(new Event("drop"), { shiftKey: false, altKey: false, dataTransfer: { getData: () => text } }) as unknown as DragEvent;
		expect(await services.draggedImage?.(e)?.read()).toBeInstanceOf(pop.File);
	});

	it("K90 a picture dragged from the file list onto the slide of a mounted editor ends up in the deck; bytes that are none give one notice", async () => {
		const f = entry("a.png");
		const w = world([f]);
		const { services } = editorServices(undefined, kitOf(w), { doc: () => document, deckPath: () => null });
		const root = document.body.appendChild(document.createElement("div"));
		const ed = await mount(root, { deck: { format: "deckjson", version: 1, pages: [{ id: "p1", elements: [] }] }, lang: "zh", zoom: 1, services });
		const image = window.Image;
		const decoded = vi.fn();
		class Decoder {
			naturalWidth = 40;
			naturalHeight = 20;
			onload: (() => void) | null = null;
			onerror: (() => void) | null = null;
			set src(url: string) {
				decoded(url);
				setTimeout(() => (decoded.mock.calls.length === 1 ? this.onload : this.onerror)?.(), 0);
			}
		}
		Object.defineProperty(window, "Image", { value: Decoder, configurable: true, writable: true });
		try {
			for (let i = 0; i < 2; i++) {
				const text = w.drag(f);
				const e = Object.assign(new Event("drop", { bubbles: true, cancelable: true }), { shiftKey: false, altKey: false, clientX: 30, clientY: 40, dataTransfer: { files: [], types: ["text/plain"], getData: () => text } });
				root.querySelector('[data-role="slide"]')?.dispatchEvent(e);
				/* Obsidian forgets the drag as soon as the drop has bubbled to the window. */
				w.app.dragManager.draggable = null;
				await new Promise((r) => setTimeout(r, 100));
			}
			expect(ed.elements()).toHaveLength(1);
			expect(ed.elements()[0]).toMatchObject({ type: "image", x: 30, y: 40, natW: 40, dataUrl: `data:image/png;base64,${btoa("a.png")}` });
			expect(FakeNotice.made.map((n) => n.message)).toEqual(["這張圖片讀不出來，沒有插入"]);
		} finally {
			Object.defineProperty(window, "Image", { value: image, configurable: true, writable: true });
			ed.destroy();
		}
	});
});
