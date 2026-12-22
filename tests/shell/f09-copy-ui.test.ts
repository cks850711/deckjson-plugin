// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { docUi } from "../../src/shell/doc-ui";
import { EditorTab, type TabDocs, type TabHost } from "../../src/shell/editor-tab";
import { createKit } from "../../src/shell/kit";
import { leftoverUi } from "../../src/shell/leftover-ui";
import { remindLeftovers, type LeftoverDeps, type LeftoverInfo } from "../../src/shell/leftovers";
import type { WorkingCopy } from "../../src/shell/working-copy";
import { FakeModal, FakeNotice, resetFakes } from "./dialog-fakes";
import { bytesOf, deckWith, rig, until } from "./doc-rig";
import { Vault, env } from "./memory-vault";

// F09: what the person is told and asked, the start-up question for a kept deck too large to become a file, and a
// restore whose deck cannot be shown.

const open: EditorTab[] = [];
afterEach(() => {
	for (const t of open.splice(0)) t.close();
	resetFakes();
});

const kitFor = (lang: string) =>
	createKit({ Modal: FakeModal as never, Notice: FakeNotice as never, app: {} as never, getLanguage: () => lang, vault: env(new Vault()) });
const ui = (lang: string) => docUi(kitFor(lang), () => "Notes/talk.deck", () => ({ doc: document }));
const modal = (): FakeModal => FakeModal.made[FakeModal.made.length - 1] as FakeModal;

describe("F09 the words", () => {
	it("F09 a save refused for size says it is about saving, the ceiling, that the edits are there and what to do", () => {
		ui("zh-TW").saveFailed("This file unpacks to more than 256 MiB, so it was not opened", false, "256 MiB");
		ui("en").saveFailed("This file unpacks to more than 256 MiB, so it was not opened", false, "256 MiB");
		const [zh, en] = FakeNotice.made.map((n) => n.message);
		for (const part of ["無法儲存「talk」", "256 MiB", "改動還在分頁裡", "圖片"]) expect(zh).toContain(part);
		for (const part of ["Could not save “talk”", "256 MiB", "still in the tab", "pictures"]) expect(en).toContain(part);
		expect(zh).not.toContain("opened");
		expect(en).not.toContain("was not opened");
	});

	it("F09 a copy moved aside is told in a dialog with where it is, in both languages", async () => {
		ui("zh-TW").copyUnreadable({ at: "rec/kept-1.deck", moved: true });
		await until(() => FakeModal.made.length === 1);
		expect(modal().shown.lines.join()).toContain("「rec/kept-1.deck」");
		expect(modal().shown.lines.join()).toContain("不會蓋掉它");
		expect(modal().shown.buttons).toEqual(["確定"]);
		modal().button("確定").click();
		ui("en").copyUnreadable({ at: "rec/kept-1.deck", moved: true });
		await until(() => FakeModal.made.length === 2);
		expect(modal().shown.lines.join()).toContain("“rec/kept-1.deck”");
		expect(modal().shown.lines.join()).toContain("do not overwrite it");
		expect(FakeNotice.made).toHaveLength(0);
	});

	it("F09 a copy that could not be moved says no copy is made meanwhile and to save", async () => {
		ui("zh-TW").copyUnreadable({ at: "rec/copy-1.deck", moved: false });
		await until(() => FakeModal.made.length === 1);
		expect(modal().shown.lines.join()).toContain("不做工作副本");
		expect(modal().shown.lines.join()).toContain("Cmd/Ctrl+S");
		modal().close();
		ui("en").copyUnreadable({ at: "rec/copy-1.deck", moved: false });
		await until(() => FakeModal.made.length === 2);
		expect(modal().shown.lines.join()).toContain("no working copy");
		expect(modal().shown.lines.join()).toContain("rec/copy-1.deck");
	});

	it("F09 a kept deck too large to become a file: no button to make one, and how to get it back", async () => {
		const info: LeftoverInfo = { path: "Notes/old.deck", savedAt: 1, missing: true, tooBig: true };
		const a = leftoverUi(kitFor("zh-TW"), () => document).ask(info);
		await until(() => FakeModal.made.length === 1);
		expect(modal().shown.buttons).toEqual(["丟掉副本", "稍後"]);
		expect(modal().shown.lines.join()).toContain("還原");
		modal().close();
		expect(await a).toBe("later");
		const b = leftoverUi(kitFor("en"), () => document).ask(info);
		await until(() => FakeModal.made.length === 2);
		expect(modal().shown.buttons).toEqual(["Discard the copy", "Later"]);
		expect(modal().shown.lines.join()).toContain("Restore");
		modal().close();
		await b;
	});

	it("F09 the start-up notice of an unreadable copy says where it still is", () => {
		leftoverUi(kitFor("zh-TW"), () => document).unreadable("a.deck", "rec/copy-1.deck");
		leftoverUi(kitFor("en"), () => document).unreadable("a.deck", "rec/copy-1.deck");
		leftoverUi(kitFor("en"), () => document).unreadable("a.deck");
		const [zh, en, bare] = FakeNotice.made.map((n) => n.message);
		expect(zh).toContain("「rec/copy-1.deck」");
		expect(en).toContain("“rec/copy-1.deck”");
		expect(bare).not.toContain("rec/");
	});
});

describe("F09 the start-up question", () => {
	const SMALL = { jsonMax: 4000, totalMax: 4000 };
	const BIG = { jsonMax: 100_000, totalMax: 100_000 };

	async function world(bytes: ArrayBuffer, fileThere: boolean, answer: "recover" | "discard" | "later" = "later") {
		const copy: WorkingCopy = { path: "old.deck", savedAt: 0, baseHash: "h", bytes };
		const log: string[] = [];
		const asked: LeftoverInfo[] = [];
		const deps: LeftoverDeps = {
			list: () => Promise.resolve([copy]),
			read: () => Promise.resolve(copy),
			clear: () => (log.push("clear"), Promise.resolve()),
			exists: () => fileThere,
			openPaths: () => [],
			now: () => 1_800_000_000_000,
			openDeck: () => (log.push("open"), Promise.resolve()),
			recover: () => (log.push("recover"), Promise.resolve("new.deck")),
			location: (p) => `rec/${p}`,
			limits: { open: SMALL, copy: BIG },
			ui: {
				ask: (info) => (asked.push(info), Promise.resolve(answer)),
				unreadable: (p, at) => void log.push(`unreadable ${p} ${String(at)}`),
				recovered: () => void log.push("recovered"),
			},
		};
		await remindLeftovers(deps);
		return { log, asked, deps };
	}

	it("F09 a grown deck whose file is gone is asked about as too large, and is never made into a file", async () => {
		const w = await world(await bytesOf(deckWith("x".repeat(20_000))), false, "recover");
		expect(w.asked.map((a) => [a.missing, a.tooBig])).toEqual([[true, true]]);
		expect(w.log).toEqual([]);
	});

	it("F09 one whose file is still there is offered to be opened as usual", async () => {
		const w = await world(await bytesOf(deckWith("x".repeat(20_000))), true);
		expect(w.asked.map((a) => [a.missing, a.tooBig])).toEqual([[false, false]]);
		expect(w.log).toEqual([]);
	});

	it("F09 a small one whose file is gone can still be saved as a new file", async () => {
		const w = await world(await bytesOf(deckWith("a")), false, "recover");
		expect(w.asked[0]?.tooBig).toBe(false);
		expect(w.log).toEqual(["recover", "clear", "recovered", "open"]);
	});

	it("F09 one over the ceiling for copies, or whose marker breaks while read, is told with its place and left", async () => {
		const huge = await world(await bytesOf(deckWith("x".repeat(200_000))), false, "discard");
		expect(huge.log).toEqual(["unreadable old.deck rec/old.deck"]);
		const w = await world(await bytesOf(deckWith("a")), false);
		w.log.length = 0;
		w.deps.read = () => Promise.reject(new SyntaxError("cut short"));
		await remindLeftovers(w.deps);
		expect(w.log).toEqual(["unreadable old.deck rec/old.deck"]);
	});
});

describe("F09 a restore that cannot be shown", () => {
	async function tab(copy: ArrayBuffer, canMove: boolean) {
		const r = await rig(deckWith("on disk"));
		r.copies.copy = { path: "Notes/talk.deck", savedAt: 1, baseHash: "h", bytes: copy };
		const moved: string[] = [];
		if (canMove) {
			Object.assign(r.copies, {
				setAside: () => (moved.push("aside"), (r.copies.copy = null), Promise.resolve("rec/kept.deck")),
			});
		}
		const root = document.body.appendChild(document.createElement("div"));
		const host: TabHost = { lang: "en", idPrefix: "t", isActive: () => true, readFile: () => Promise.resolve(r.file.bytes) };
		const docs: TabDocs = r.deps;
		const t = new EditorTab(root, host, undefined, docs);
		open.push(t);
		await t.open();
		await t.settled;
		return { ...r, t, root, moved };
	}
	/** Reads back as JSON, but no editor can be made of it. */
	const unshowable = () => bytesOf({ format: "deckjson", version: 1, pages: [5] });

	it("F09 the copy is kept aside and the tab shows the file, ready for new changes", async () => {
		const w = await tab(await unshowable(), true);
		expect(w.moved).toEqual(["aside"]);
		expect(w.ui.restoreAsked).toHaveLength(1);
		expect(w.t.failed).toBe(false);
		expect(w.root.textContent).toContain("on disk");
		expect(w.t.hasUnsaved).toBe(false);
	});

	it("F09 when it cannot be moved the tab says why, once, and the copy stays", async () => {
		const w = await tab(await unshowable(), false);
		expect(w.t.failed).toBe(true);
		expect(w.ui.restoreAsked).toHaveLength(1);
		expect(w.copies.copy).not.toBeNull();
		await w.t.shutdown();
		expect(w.copies.writes + w.copies.clears).toBe(0);
	});
});
