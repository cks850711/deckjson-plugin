// @vitest-environment happy-dom
import { Window } from "happy-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Dialogs } from "../../src/shell/dialogs";
import { FakeModal, flush, resetFakes, world } from "./dialog-fakes";

// W04: confirm() and prompt() of the editor's services are Obsidian Modals. Whatever ends the dialog (a
// button, Escape, the close button, the tab going away, the plugin unloading) ends the promise too; the
// dialog is drawn in the window the tab is in, and the page-wide window.prompt, confirm and alert are
// never used.

const make = (lang = "zh-TW") => new Dialogs({ Modal: FakeModal as never, app: {} as never, lang: () => lang });
const where = (doc: Document = document, signal?: AbortSignal) => ({ doc, ...(signal ? { signal } : {}) });
const last = (): FakeModal => FakeModal.made[FakeModal.made.length - 1] as FakeModal;
const click = (el: HTMLElement) => el.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
const key = (el: HTMLElement, k: string, init: object = {}) => el.dispatchEvent(new window.KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...init }));

afterEach(resetFakes);

describe("W04 confirm", () => {
	it("W04 confirm shows the question and answers true on OK and false on Cancel", async () => {
		const d = make();
		const yes = d.confirm(where(), "要套用嗎？\n第二行");
		await flush();
		expect(last().shown).toEqual({ title: "DeckJSON", lines: ["要套用嗎？", "第二行"], buttons: ["確定", "取消"] });
		click(last().button("確定"));
		expect(await yes).toBe(true);
		const no = d.confirm(where(), "再問一次");
		await flush();
		click(last().button("取消"));
		expect(await no).toBe(false);
		expect(document.querySelector(".modal-container")).toBeNull();
	});

	it("W04 closing the dialog any other way (Escape, the close button, a press outside) answers false, and a second close changes nothing", async () => {
		const d = make();
		const p = d.confirm(where(), "q");
		await flush();
		last().close();
		last().close();
		expect(await p).toBe(false);
	});

	it("W04 the words follow the interface language", async () => {
		const d = make("en");
		const p = d.confirm(where(), "Apply?");
		await flush();
		expect(last().shown.buttons).toEqual(["OK", "Cancel"]);
		click(last().button("OK"));
		await p;
	});

	it("W04 the OK button is the one with the focus and the call to action style, so Enter confirms", async () => {
		const d = make();
		const p = d.confirm(where(), "q");
		await flush();
		const ok = last().button("確定");
		expect(ok.classList.contains("mod-cta")).toBe(true);
		expect(document.activeElement).toBe(ok);
		click(ok);
		await p;
	});
});

describe("W04 prompt", () => {
	it("W04 prompt fills in the default, selects it, and answers what was typed", async () => {
		const d = make();
		const p = d.prompt(where(), "地圖名稱：", "taiwan");
		await flush();
		const input = last().input as HTMLInputElement;
		expect(last().shown.lines).toEqual(["地圖名稱："]);
		expect(input.value).toBe("taiwan");
		expect(input.selectionStart).toBe(0);
		expect(input.selectionEnd).toBe(6);
		expect(document.activeElement).toBe(input);
		input.value = "twn";
		click(last().button("確定"));
		expect(await p).toBe("twn");
	});

	it("W04 Enter in the field answers, but not while an input method is composing", async () => {
		const d = make();
		const p = d.prompt(where(), "名稱", "a");
		await flush();
		const input = last().input as HTMLInputElement;
		input.value = "ㄅ";
		key(input, "Enter", { isComposing: true });
		key(input, "Process");
		expect(FakeModal.made[0]?.closes).toBe(0);
		input.value = "好";
		key(input, "Enter");
		expect(await p).toBe("好");
	});

	it("W04 Cancel and closing answer null, and an empty text is an answer of its own", async () => {
		const d = make();
		const a = d.prompt(where(), "n", "x");
		await flush();
		click(last().button("取消"));
		expect(await a).toBeNull();
		const b = d.prompt(where(), "n", "x");
		await flush();
		last().close();
		expect(await b).toBeNull();
		const c = d.prompt(where(), "n", "x");
		await flush();
		(last().input as HTMLInputElement).value = "";
		click(last().button("確定"));
		expect(await c).toBe("");
	});
});

describe("W04 the dialogs never use the page's own", () => {
	it("W04 window.prompt, window.confirm and window.alert are not called", async () => {
		/* The page's own versions are stood in for by ones that count (the test window has none, a browser has all three). */
		const w = window as unknown as Record<string, unknown>;
		const before = (["prompt", "confirm", "alert"] as const).map((n) => [n, w[n]] as const);
		const calls: string[] = [];
		for (const [n] of before) w[n] = () => void calls.push(n);
		const d = make();
		const a = d.confirm(where(), "q");
		await flush();
		click(last().button("確定"));
		await a;
		const b = d.prompt(where(), "q", "d");
		await flush();
		click(last().button("取消"));
		await b;
		for (const [n, f] of before) w[n] = f;
		expect(calls).toEqual([]);
	});
});

describe("W04 the dialog is drawn in the window of the tab", () => {
	it("W04 a tab in a pop-out window gets the dialog in that window's document, even while another window is the active one", async () => {
		const pop = new Window().document as unknown as Document;
		world.active = document;
		const d = make();
		const p = d.confirm(where(pop), "q");
		await flush();
		expect(pop.querySelector(".modal-container")).not.toBeNull();
		expect(document.querySelector(".modal-container")).toBeNull();
		click(last().button("確定"));
		expect(await p).toBe(true);
		expect(pop.querySelector(".modal-container")).toBeNull();
	});

	it("W04 a dialog that opens in the tab's own window is left where Obsidian put it", async () => {
		const pop = new Window().document as unknown as Document;
		world.active = pop;
		const d = make();
		const p = d.prompt(where(pop), "q", "v");
		await flush();
		expect(pop.querySelector(".modal-container")).not.toBeNull();
		expect(last().shouldRestoreSelection).toBe(true);
		last().close();
		await p;
	});

	it("W04 a dialog moved to another window does not hand the focus back to the window it was made in", async () => {
		const pop = new Window().document as unknown as Document;
		const d = make();
		const p = d.confirm(where(pop), "q");
		await flush();
		expect(last().shouldRestoreSelection).toBe(false);
		last().close();
		await p;
	});
});

describe("W04 no promise is left hanging", () => {
	it("W04 withdrawing the tab (its signal aborts) closes its open dialog and answers the dismiss value", async () => {
		const d = make();
		const ctl = new AbortController();
		const p = d.prompt(where(document, ctl.signal), "q", "v");
		await flush();
		ctl.abort();
		expect(await p).toBeNull();
		expect(document.querySelector(".modal-container")).toBeNull();
	});

	it("W04 a question asked for a tab that is already gone is not shown", async () => {
		const d = make();
		const ctl = new AbortController();
		ctl.abort();
		expect(await d.confirm(where(document, ctl.signal), "q")).toBe(false);
		expect(FakeModal.made).toHaveLength(0);
	});

	it("W04 dialogs are asked one at a time, in order, and a queued one of a withdrawn tab is skipped", async () => {
		const d = make();
		const ctl = new AbortController();
		const first = d.confirm(where(), "one");
		const second = d.confirm(where(document, ctl.signal), "two");
		const third = d.confirm(where(), "three");
		await flush();
		expect(FakeModal.made).toHaveLength(1);
		ctl.abort();
		click(last().button("確定"));
		expect(await first).toBe(true);
		await flush();
		expect(FakeModal.made).toHaveLength(2);
		expect(last().shown.lines).toEqual(["three"]);
		click(last().button("取消"));
		expect(await second).toBe(false);
		expect(await third).toBe(false);
	});

	it("W04 closeAll (the plugin unloading) closes the open dialog and answers every waiting one", async () => {
		const d = make();
		const a = d.confirm(where(), "a");
		const b = d.prompt(where(), "b", "x");
		await flush();
		d.closeAll();
		expect(await a).toBe(false);
		expect(await b).toBeNull();
		expect(await d.confirm(where(), "after")).toBe(false);
		expect(document.querySelector(".modal-container")).toBeNull();
	});

	it("W04 a dialog Obsidian cannot open answers the dismiss value, and the next one still works", async () => {
		const d = make();
		const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
		FakeModal.openThrows = true;
		expect(await d.confirm(where(), "q")).toBe(false);
		FakeModal.openThrows = false;
		const p = d.confirm(where(), "q2");
		await flush();
		click(last().button("確定"));
		expect(await p).toBe(true);
		expect(err).toHaveBeenCalled();
		err.mockRestore();
	});
});

describe("W04 a dialog with its own choices (the base the restore and external-change dialogs build on)", () => {
	it("W04 ask answers the key of the chosen button, and the dismiss key when closed", async () => {
		const d = make();
		const choices = [{ key: "save", label: "存檔", cta: true }, { key: "drop", label: "不存", warning: true }, { key: "stay", label: "取消" }] as const;
		const a = d.ask(where(), { title: "未存", body: ["a", "b"], choices, dismiss: "stay" });
		await flush();
		expect(last().shown).toEqual({ title: "未存", lines: ["a", "b"], buttons: ["存檔", "不存", "取消"] });
		expect(last().button("不存").classList.contains("mod-warning")).toBe(true);
		click(last().button("不存"));
		expect((await a).key).toBe("drop");
		const b = d.ask(where(), { title: "未存", body: [], choices, dismiss: "stay" });
		await flush();
		last().close();
		expect((await b).key).toBe("stay");
	});
});
