// @vitest-environment happy-dom
// S09: the notice of a finished export has one more line with the number of links that point to a file
// on another computer or use a protocol besides http, https, mailto and tel. A deck without such links
// gets the notice it had before; a path on this computer is not counted.
import { describe, expect, it } from "vitest";
import { dialogStringsFor } from "../../src/shell/dialog-i18n";
import { exportDeck, type ExportJob } from "../../src/shell/export-pptx";
import { Vault, env } from "./memory-vault";

const shape = (id: string, link: unknown) => ({ id, type: "shape", shape: "rect", x: 1, y: 1, w: 9, h: 9, link });
const deckWith = (...links: unknown[]) => ({ format: "deckjson", version: 1, pages: [{ id: "p1", elements: links.map((l, i) => shape(`e${String(i)}`, l)) }] });

const NONE = { charts: 0, equations: 0, videos: 0, unknown: 0 };

async function run(deck: unknown, lang = "zh-TW"): Promise<string[]> {
	const notes: string[] = [];
	const job: ExportJob = {
		kit: { notice: (m: string) => void notes.push(m), lang: () => lang, vault: env(new Vault()) },
		setting: { exportLocation: "folder", exportFolder: "Exports" },
		deckPath: "Notes/talk.deck",
		doc: document,
		deck,
		run: () => Promise.resolve({ bytes: new Uint8Array([0x50, 0x4b, 1, 2]), problems: [] }),
	};
	await exportDeck(job);
	return notes;
}

describe("S09 the export notice carries the link line", () => {
	it("S09 the text of the notice has one more line when there are links to remind about, in Chinese", () => {
		expect(dialogStringsFor("zh-TW").exported("a.pptx", NONE, 2)).toBe("已匯出到「a.pptx」（庫的最上層）\n指向別台電腦的檔案或使用特殊協定的連結：2 個（照原樣匯出）");
	});

	it("S09 the same in English", () => {
		expect(dialogStringsFor("en").exported("a.pptx", NONE, 2)).toBe("Exported to a.pptx (top level of the vault)\nLinks to a file on another computer or with an unusual protocol: 2 (exported as they are)");
	});

	it("S09 the link line comes after the line about what could not be written as it is", () => {
		expect(dialogStringsFor("zh-TW").exported("a.pptx", { ...NONE, charts: 1 }, 3)).toBe("已匯出到「a.pptx」（庫的最上層）\n注意：圖表退成圖片 1 處\n指向別台電腦的檔案或使用特殊協定的連結：3 個（照原樣匯出）");
		expect(dialogStringsFor("en").exported("a.pptx", { ...NONE, charts: 1 }, 3)).toBe("Exported to a.pptx (top level of the vault)\nNote: 1 chart became a picture\nLinks to a file on another computer or with an unusual protocol: 3 (exported as they are)");
	});

	it("S09 with no such links, or without the count, the notice is what it was", () => {
		expect(dialogStringsFor("zh-TW").exported("a.pptx", NONE, 0)).toBe("已匯出到「a.pptx」（庫的最上層）");
		expect(dialogStringsFor("en").exported("a.pptx", NONE)).toBe("Exported to a.pptx (top level of the vault)");
	});

	it("S09 exporting a deck with links to another computer and unusual protocols says how many", async () => {
		const notes = await run(deckWith({ url: "\\\\server\\share\\a.pdf" }, { url: "file://server/x" }, { url: "ftp://a.example/b" }, { url: "https://ok.example" }));
		expect(notes).toEqual(["已匯出到「Exports/talk.pptx」\n指向別台電腦的檔案或使用特殊協定的連結：3 個（照原樣匯出）"]);
	});

	it("S09 the exported notice is in English when Obsidian is", async () => {
		const notes = await run(deckWith({ url: "smb://host/share" }), "en");
		expect(notes).toEqual(["Exported to Exports/talk.pptx\nLinks to a file on another computer or with an unusual protocol: 1 (exported as they are)"]);
	});

	it("S09 a deck with web, mail, phone, page and local path links gets the notice without the line", async () => {
		const notes = await run(deckWith({ url: "https://a.example" }, { url: "mailto:a@b.example" }, { url: "tel:+1" }, { slide: 2 }, { url: "C:\\Files\\a.pdf" }, { url: "資料/報告.pdf" }));
		expect(notes).toEqual(["已匯出到「Exports/talk.pptx」"]);
	});

	it("S09 a deck that is not an object or has no pages exports without the line and without an error", async () => {
		expect(await run(null)).toEqual(["已匯出到「Exports/talk.pptx」"]);
		expect(await run({ pages: 5 })).toEqual(["已匯出到「Exports/talk.pptx」"]);
	});
});
