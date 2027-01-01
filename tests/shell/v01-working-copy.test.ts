import { afterEach, describe, expect, it, vi } from "vitest";
import { deckFromBytes } from "../../src/core/io/container";
import { listCopies } from "../../src/shell/working-copy";
import { asBuffer, deckOf, elementsOf, fileOf, text, V1, V2, video, videoBytes, videosByElement, videosIn, type Rec } from "../core/v01-helpers";
import type { CopyFolder, Cut } from "./copy-folder";
import { DIR, Plugin, TimedFolder, videoFilesIn } from "./v01-rig";

// V01: a deck's videos and its working copy. The copy is written every few seconds, a video once; what is put back
// after a crash has its videos, wherever they still are.

const A = videoBytes(1);
const B = videoBytes(2, 7001);
const PATH = "Notes/a.deck";
const OTHER = "Notes/b.deck";
const quiet = () => vi.spyOn(console, "error").mockImplementation(() => undefined);
afterEach(() => void vi.restoreAllMocks());

const withOne = () => fileOf(deckOf([video("v", V1), text("t")]), { [V1]: A });
const withNone = () => fileOf(deckOf([text("t", "another file")]), {});
async function one(path = PATH, folder?: CopyFolder) {
	const plugin = new Plugin(folder);
	plugin.file(path, await withOne());
	return { plugin, tab: await plugin.open(path) };
}
const markers = (folder: CopyFolder) => [...folder.files.keys()].filter((k) => k.endsWith(".json"));
const markerAt = (folder: CopyFolder, key = markers(folder)[0] ?? ""): Rec => JSON.parse(folder.files.get(key) as string) as Rec;
const writesOfVideos = (folder: CopyFolder) => folder.steps.filter((s) => s.startsWith(`write ${DIR}/video-`)).length;

describe("V01 the working copy and its videos", () => {
	it("V01 many changes write the video once; the copy itself has none, and a deck without videos gets no such file", async () => {
		const { plugin, tab } = await one();
		for (const s of ["1", "2", "3", "4"]) await tab.type(s);
		expect(writesOfVideos(plugin.folder)).toBe(1);
		const copy = await plugin.copies.read(PATH);
		expect(videosIn(copy?.bytes as ArrayBuffer)).toEqual({});
		expect(elementsOf(await deckFromBytes(copy?.bytes as ArrayBuffer))[0]?.media).toBe(V1);
		expect(new Uint8Array(plugin.folder.files.get(videoFilesIn(plugin.folder)[0] ?? "") as ArrayBuffer)).toEqual(A);

		plugin.file(OTHER, await withNone());
		await (await plugin.open(OTHER)).type("x");
		expect(videoFilesIn(plugin.folder)).toHaveLength(1);
		expect(markers(plugin.folder).map((k) => "videos" in markerAt(plugin.folder, k)).sort()).toEqual([false, true]);
	});

	it("V01 a video that is there is not read again with every copy", async () => {
		const { plugin, tab } = await one();
		await tab.type("1");
		const read = plugin.folder.readBinary.bind(plugin.folder);
		const touched: string[] = [];
		plugin.folder.readBinary = (path) => (touched.push(path), read(path));
		for (const s of ["2", "3"]) await tab.type(s);
		expect(touched.filter((path) => path.includes("/video-"))).toEqual([]);
	});

	it("V01 after a restart the edits are put back and saved at once: the video is in the file, and the folder is empty", async () => {
		const { plugin, tab } = await one();
		await tab.type("edited");
		plugin.restart();
		const again = await plugin.open(PATH);
		expect(again.restored).toBe(true);
		expect(await again.doc.save()).toBe("saved");
		await again.doc.idle();
		expect(videosByElement(await deckFromBytes(again.file.bytes), again.file.bytes)).toEqual({ v: A });
		expect(again.textNow()).toBe("edited");
		expect([...plugin.folder.files.keys()]).toEqual([]);
		expect(again.ui.missing).toEqual([]);
	});

	it("V01 the .deck was replaced by a file without the video meanwhile: the copy still has it", async () => {
		const { plugin, tab } = await one();
		await tab.type("edited");
		plugin.restart();
		plugin.file(PATH, await withNone());
		const again = await plugin.open(PATH);
		again.ui.overwriteAnswer = true;
		expect(await again.doc.save()).toBe("saved");
		expect(videosIn(again.file.bytes)).toEqual({ [V1]: A });
	});

	it("V01 a video that was only pasted in, never saved, is put back too", async () => {
		const plugin = new Plugin();
		plugin.file(PATH, await withNone());
		const tab = await plugin.open(PATH);
		const name = await plugin.media.add(B, "webm");
		(tab.editor.deck.pages as { elements: Rec[] }[])[0]?.elements.push(video("new", name));
		await tab.look();
		plugin.restart();
		const again = await plugin.open(PATH);
		expect(await again.doc.save()).toBe("saved");
		expect(videosIn(again.file.bytes)).toEqual({ [String(name)]: B });
	});

	it("V01 the video kept with the copy is gone or cut short: the one in the .deck is used, and a whole one is written", async () => {
		quiet();
		for (const hurt of ["gone", "short", "other"]) {
			const { plugin, tab } = await one();
			await tab.type("edited");
			const at = videoFilesIn(plugin.folder)[0] ?? "";
			if (hurt === "gone") plugin.folder.files.delete(at);
			else plugin.folder.files.set(at, asBuffer(hurt === "short" ? A.slice(0, 2500) : videoBytes(9)));
			plugin.restart();
			const again = await plugin.open(PATH);
			expect(again.ui.missing).toEqual([]);
			await again.type("more");
			expect(new Uint8Array(plugin.folder.files.get(at) as ArrayBuffer), hurt).toEqual(A);
			expect(await again.doc.save()).toBe("saved");
			expect(videosIn(again.file.bytes), hurt).toEqual({ [V1]: A });
		}
	});

	it("V01 it is nowhere: what is put back says so once, and can be changed, kept and saved", async () => {
		quiet();
		const { plugin, tab } = await one();
		await tab.type("edited");
		plugin.folder.files.set(videoFilesIn(plugin.folder)[0] ?? "", asBuffer(A.slice(0, 10)));
		plugin.restart();
		plugin.file(PATH, await withNone());
		const again = await plugin.open(PATH);
		await again.type("more");
		await again.type("and more");
		again.ui.overwriteAnswer = true;
		expect(await again.doc.save()).toBe("saved");
		expect(again.ui.missing).toEqual([1]);
		expect(again.ui.copyFailures).toEqual([]);
		expect(elementsOf(await deckFromBytes(again.file.bytes))[0]?.media).toBe(V1);
	});

	it("V01 a video that cannot be read just now is not thrown away, and is in the file once it can be", async () => {
		quiet();
		const { plugin, tab } = await one();
		await tab.type("edited");
		plugin.restart();
		plugin.file(PATH, await withNone());
		plugin.folder.refuse = ".mp4";
		const again = await plugin.open(PATH);
		await again.type("more");
		expect(videoFilesIn(plugin.folder)).toHaveLength(1);
		plugin.folder.refuse = null;
		again.ui.overwriteAnswer = true;
		expect(await again.doc.save()).toBe("saved");
		expect(videosIn(again.file.bytes)).toEqual({ [V1]: A });
	});
});

describe("V01 a video that cannot be written beside the copy", () => {
	const full = (plugin: Plugin, on = true) => {
		const { folder } = plugin;
		const real = Object.getPrototypeOf(folder) as CopyFolder;
		folder.writeBinary = (path, data) => {
			if (!on || !path.includes("/video-")) return real.writeBinary.call(folder, path, data);
			folder.steps.push(`write ${path}`);
			folder.files.set(path, data.slice(0, 100));
			return Promise.reject(new Error("ENOSPC"));
		};
		return () => void (on = false);
	};

	it("V01 the text is kept all the same, the person is told once, and the video is tried again a minute later", async () => {
		quiet();
		const { plugin, tab } = await one();
		const room = full(plugin);
		await tab.type("1");
		await tab.type("2");
		expect(tab.ui.notKept).toEqual(["ENOSPC"]);
		expect(tab.ui.copyFailures).toEqual([]);
		expect(writesOfVideos(plugin.folder)).toBe(1);
		expect(videoFilesIn(plugin.folder)).toEqual([]);
		expect("videos" in markerAt(plugin.folder)).toBe(false);
		room();
		plugin.now += 61_000;
		await tab.type("3");
		expect(videoFilesIn(plugin.folder)).toHaveLength(1);
		expect(Object.keys(markerAt(plugin.folder).videos as Rec)).toEqual([V1]);
	});

	it("V01 after a restart the text is put back with the video of the .deck", async () => {
		quiet();
		const { plugin, tab } = await one();
		full(plugin);
		await tab.type("edited");
		plugin.restart();
		const again = await plugin.open(PATH);
		expect(again.textNow()).toBe("edited");
		expect(await again.doc.save()).toBe("saved");
		expect(videosIn(again.file.bytes)).toEqual({ [V1]: A });
	});
});

describe("V01 the program stops while a copy is written", () => {
	it.each(["before", "half", "after"] as Cut[])("V01 at any step, ending %s: a marker never names a video that is not whole, and the edits come back with it", async (how) => {
		quiet();
		const { plugin: start, tab: first } = await one();
		await first.type("first");
		expect(start.folder.steps.length).toBeGreaterThan(5);
		const wanted = new Set<string>();
		for (let step = 0; ; step++) {
			const { plugin, tab } = await one();
			plugin.folder.stopAt(step, how);
			await tab.type("first");
			if (!plugin.folder.stopped) break;
			for (const k of markers(plugin.folder)) {
				let marker: Rec;
				try {
					marker = markerAt(plugin.folder, k);
				} catch {
					continue; // the marker itself was cut: it is no copy
				}
				for (const file of Object.values((marker.videos ?? {}) as Record<string, string>)) expect(new Uint8Array(plugin.folder.files.get(`${DIR}/${file}`) as ArrayBuffer)).toEqual(A);
			}
			plugin.restart();
			const again = await plugin.open(PATH);
			wanted.add(String(again.textNow()));
			await again.type("later");
			expect(await again.doc.save()).toBe("saved");
			expect(videosIn(again.file.bytes), `step ${String(step)}`).toEqual({ [V1]: A });
		}
		expect([...wanted].sort()).toEqual(["first", "t"]);
	});

	it.each(["before", "half", "after"] as Cut[])("V01 one step fails, ending %s, and the program goes on: a minute later the copy has everything", async (how) => {
		quiet();
		for (let step = 0; ; step++) {
			const { plugin, tab } = await one();
			plugin.folder.stopAt(step, how, false);
			await tab.type("first");
			if (!plugin.folder.stopped) break;
			plugin.now += 61_000;
			await tab.type("second");
			plugin.restart();
			plugin.file(PATH, await withNone());
			const again = await plugin.open(PATH);
			again.ui.overwriteAnswer = true;
			expect(again.textNow()).toBe("second");
			expect(await again.doc.save()).toBe("saved");
			await again.doc.idle();
			expect(videosIn(again.file.bytes), `step ${String(step)}`).toEqual({ [V1]: A });
			expect([...plugin.folder.files.keys()], `step ${String(step)}`).toEqual([]);
		}
	});
});

describe("V01 videos no copy needs any more", () => {
	it("V01 two decks with the same video: the copy of one is cleared, the other is put back with it, then the file goes", async () => {
		const { plugin, tab } = await one();
		plugin.file(OTHER, await withOne());
		const second = await plugin.open(OTHER);
		await tab.type("1");
		await second.type("2");
		expect(videoFilesIn(plugin.folder)).toHaveLength(1);
		await tab.doc.discard();
		expect(videoFilesIn(plugin.folder)).toHaveLength(1);
		plugin.restart();
		plugin.file(OTHER, await withNone());
		const again = await plugin.open(OTHER);
		again.ui.overwriteAnswer = true;
		expect(await again.doc.save()).toBe("saved");
		await again.doc.idle();
		expect(videosIn(again.file.bytes)).toEqual({ [V1]: A });
		expect(videoFilesIn(plugin.folder)).toEqual([]);
	});

	it("V01 two decks with different videos under one name do not get each other's, also after a restart in the other order", async () => {
		const { plugin, tab } = await one();
		plugin.file(OTHER, await fileOf(deckOf([video("v", V1), text("t")]), { [V1]: B }));
		const second = await plugin.open(OTHER);
		await tab.type("1");
		await second.type("2");
		expect(videoFilesIn(plugin.folder)).toHaveLength(2);
		plugin.restart();
		for (const [path, bytes] of [[OTHER, B], [PATH, A]] as const) {
			plugin.file(path, await withNone());
			const again = await plugin.open(path);
			again.ui.overwriteAnswer = true;
			expect(await again.doc.save()).toBe("saved");
			expect(Object.values(videosIn(again.file.bytes)), path).toEqual([bytes]);
		}
	});

	it("V01 the element is deleted: the file goes with the next copy, and comes back when that is undone", async () => {
		const { plugin, tab } = await one();
		await tab.type("1");
		const undo = tab.remove("v");
		await tab.look();
		expect(videoFilesIn(plugin.folder)).toEqual([]);
		undo();
		await tab.type("2");
		plugin.restart();
		plugin.file(PATH, await withNone());
		const again = await plugin.open(PATH);
		again.ui.overwriteAnswer = true;
		expect(await again.doc.save()).toBe("saved");
		expect(videosIn(again.file.bytes)).toEqual({ [V1]: A });
	});

	it("V01 a deck is renamed: its copy goes along and still has the video", async () => {
		const { plugin, tab } = await one();
		await tab.type("1");
		await tab.doc.shutdown();
		await plugin.copies.move(PATH, OTHER);
		plugin.restart();
		plugin.file(OTHER, await withNone());
		const again = await plugin.open(OTHER);
		expect(await again.doc.save().then(() => again.ui.missing)).toEqual([]);
		expect(videoFilesIn(plugin.folder)).toHaveLength(1);
	});

	it("V01 a copy that was set aside keeps its video; nothing is removed while a marker cannot be read", async () => {
		quiet();
		for (const what of ["kept", "bad marker", "kept without a marker"]) {
			const { plugin, tab } = await one();
			await tab.type("1");
			plugin.file(OTHER, await withOne());
			const second = await plugin.open(OTHER);
			await second.type("2");
			const at = await plugin.copies.setAside(PATH);
			const marker = String(at).replace(".deck", ".json");
			if (what === "bad marker") plugin.folder.files.set(marker, "{");
			if (what === "kept without a marker") plugin.folder.files.delete(marker);
			await second.doc.discard();
			expect(videoFilesIn(plugin.folder), what).toHaveLength(1);
		}
	});
});

describe("V01 the folder as another computer's sync leaves it", () => {
	it("V01 video files are no working copies, and a video without a marker stays for a week", async () => {
		const folder = new TimedFolder();
		const { plugin, tab } = await one(PATH, folder);
		await tab.type("1");
		expect((await listCopies(folder, DIR)).map((c) => c.path)).toEqual([PATH]);
		const day = 24 * 60 * 60 * 1000;
		const names = { fresh: `${DIR}/video-5-abc.mp4`, old: `${DIR}/video-6-abc.webm`, alien: `${DIR}/video-7-abc (conflict).mp4`, note: `${DIR}/readme.txt` };
		for (const k of Object.values(names)) {
			folder.files.set(k, new ArrayBuffer(5));
			folder.times.set(k, plugin.now - 8 * day);
		}
		folder.times.set(names.fresh, plugin.now - 6 * day);
		const own = videoFilesIn(folder).find((k) => !Object.values(names).includes(k)) ?? "";
		folder.times.set(own, plugin.now - 30 * day);
		await plugin.copies.sweep();
		expect([own, names.fresh, names.alien, names.note].every((k) => folder.files.has(k))).toBe(true);
		expect(folder.files.has(names.old)).toBe(false);
	});

	it("V01 the video was taken away while the tab is open: the next copy writes it again", async () => {
		const { plugin, tab } = await one();
		await tab.type("1");
		plugin.folder.files.delete(videoFilesIn(plugin.folder)[0] ?? "");
		await tab.type("2");
		expect(videoFilesIn(plugin.folder)).toHaveLength(1);
	});

	it.each(["../../data.json", "../video-5-abc.mp4", "copy-1.deck", "video-5-abc.mp4/../../x", "video-5-abc.exe", 7, null, { a: 1 }])("V01 a marker that names %j as a video reaches nothing outside", async (said) => {
		quiet();
		const { plugin, tab } = await one();
		await tab.type("1");
		const key = markers(plugin.folder)[0] ?? "";
		plugin.folder.files.set(key, JSON.stringify({ ...markerAt(plugin.folder), videos: { [V1]: said, [V2]: "../../main.js", "../x": "video-5-abc.mp4" } }));
		plugin.restart();
		/* Whatever it points at is there, so that only the name can stop it. */
		for (const at of [typeof said === "string" ? said : "x", "../../main.js"]) if (!plugin.folder.files.has(`${DIR}/${at}`)) plugin.folder.files.set(`${DIR}/${at}`, asBuffer(B));
		const touched: string[] = [];
		const read = plugin.folder.readBinary.bind(plugin.folder);
		plugin.folder.readBinary = (path) => (touched.push(path), read(path));
		const again = await plugin.open(PATH);
		await again.type("2");
		await again.doc.discard();
		const asked = [...touched, ...plugin.folder.steps.flatMap((s) => s.split(" ").slice(1))];
		expect(asked.length).toBeGreaterThan(3);
		for (const path of asked) expect(path).toMatch(/^rec\/(?:copy-[0-9a-f]+(?:-2)?\.(?:deck|json)|video-\d+-[0-9a-f]+\.mp4)$/);
		expect(again.ui.missing).toEqual([]);
	});
});
