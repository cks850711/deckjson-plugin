// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { mount } from "../../src/editor/index";
import { click, deck, els, encoded, has, isOpen, key, last, open, opened, role, seeks, type, urls, useFakeVideo, video, wait } from "./video-helpers";

useFakeVideo();

const LINK = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
const UNREADABLE = "無法解析成 YouTube 影片網址。\n可貼 https://www.youtube.com/watch?v=…、https://youtu.be/… 或 embed 形式。";
const UNOPENABLE = "這個影片檔瀏覽器解不開（常見於部分 .mov／HEVC 編碼），無法自動抓封面。\n仍會插入影片佔位框，請用「換封面圖」自行指定一張圖。";

describe("K36 the insert-video dialog", () => {
	it("K36 the toolbar has an insert-video button that opens an empty dialog", async () => {
		const h = await open();
		const b = role(h.root, "add-video");
		expect(b.tagName).toBe("BUTTON");
		expect(role(h.root, "toolbar").contains(b)).toBe(true);
		expect(isOpen(h.root)).toBe(false);
		click(b);
		expect(isOpen(h.root)).toBe(true);
		expect(role<HTMLInputElement>(h.root, "video-url").value).toBe("");
		expect(has(h.root, "video-online") && has(h.root, "video-local") && has(h.root, "video-close") && has(h.root, "video-cancel")).toBe(true);
	});

	it("K36 the button and the dialog are named in the interface language", async () => {
		const root = document.createElement("div");
		document.body.appendChild(root);
		const ed = await mount(root, { deck, lang: "en" });
		opened.push(ed);
		expect(role(root, "add-video").title).toContain("Insert video");
		click(role(root, "add-video"));
		expect(role(root, "video-online").textContent).toBe("Insert linked video");
		expect(role(root, "video-local").textContent).toBe("Choose a local video…");
		expect(role(root, "video-cancel").textContent).toBe("Cancel");
	});

	it("K36 the x button closes it and the next opening starts with an empty address", async () => {
		const h = await open();
		click(role(h.root, "add-video"));
		type(role(h.root, "video-url"), LINK);
		click(role(h.root, "video-close"));
		expect(isOpen(h.root)).toBe(false);
		click(role(h.root, "add-video"));
		expect(isOpen(h.root)).toBe(true);
		expect(role<HTMLInputElement>(h.root, "video-url").value).toBe("");
	});

	it("K36 Cancel closes it without inserting, and a link can still be inserted after", async () => {
		const h = await open();
		const before = els(h.ed).length;
		click(role(h.root, "add-video"));
		type(role(h.root, "video-url"), "https://youtu.be/aaaaaaaaaaa");
		click(role(h.root, "video-cancel"));
		expect(isOpen(h.root)).toBe(false);
		expect(els(h.ed).length).toBe(before);
		click(role(h.root, "add-video"));
		type(role(h.root, "video-url"), "https://youtu.be/bbbbbbbbbbb");
		click(role(h.root, "video-online"));
		expect(els(h.ed).length).toBe(before + 1);
		expect(last(h.ed).embed).toBe("https://www.youtube.com/embed/bbbbbbbbbbb");
	});

	it("K36 Escape and a press on the dark area close it, and the slide's keys are not the slide's meanwhile", async () => {
		const h = await open();
		h.ed.setSelection(["t1"]);
		click(role(h.root, "add-video"));
		const del = key(h.ed, "Delete");
		expect(del.defaultPrevented).toBe(false);
		expect(els(h.ed).some((e) => e.id === "t1")).toBe(true);
		const esc = key(h.ed, "Escape");
		expect(esc.defaultPrevented).toBe(true);
		expect(isOpen(h.root)).toBe(false);
		expect(h.ed.selected().map((e) => e.id)).toEqual(["t1"]);
		click(role(h.root, "add-video"));
		click(role(h.root, "video-modal"));
		expect(isOpen(h.root)).toBe(false);
	});
});

describe("K36 a connected video", () => {
	it("K36 a watch link inserts a 640 by 360 video in the middle, with a drawn cover, selected, closing the dialog", async () => {
		const h = await open();
		click(role(h.root, "add-video"));
		type(role(h.root, "video-url"), LINK);
		click(role(h.root, "video-online"));
		const v = last(h.ed);
		expect(v).toMatchObject({ type: "video", mode: "online", embed: "https://www.youtube.com/embed/dQw4w9WgXcQ", x: 320, y: 180, w: 640, h: 360 });
		expect("src" in v).toBe(false);
		expect(String(v.cover).startsWith("data:image/png;base64,")).toBe(true);
		expect(encoded.at(-1)?.slice(2)).toEqual([640, 360]);
		expect(h.ed.debugState().selection).toEqual([v.id]);
		expect(isOpen(h.root)).toBe(false);
		expect(h.notices).toEqual([]);
		await wait();
		expect(h.root.querySelector(`.el[data-id="${String(v.id)}"]`)).not.toBeNull();
	});

	it.each([
		["https://youtu.be/dQw4w9WgXcQ"],
		["https://www.youtube.com/embed/dQw4w9WgXcQ?start=3"],
		["https://www.youtube.com/shorts/dQw4w9WgXcQ"],
		["dQw4w9WgXcQ"],
		["   https://youtu.be/dQw4w9WgXcQ  "],
	])("K36 %s is accepted", async (text) => {
		const h = await open();
		click(role(h.root, "add-video"));
		type(role(h.root, "video-url"), text);
		click(role(h.root, "video-online"));
		expect(last(h.ed).embed).toBe("https://www.youtube.com/embed/dQw4w9WgXcQ");
	});

	it.each([["https://example.com/video"], [""], ["abc"]])("K36 %j is told to the person and the dialog stays open", async (text) => {
		const h = await open();
		const before = els(h.ed).length;
		click(role(h.root, "add-video"));
		type(role(h.root, "video-url"), text);
		click(role(h.root, "video-online"));
		expect(h.notices).toEqual([UNREADABLE]);
		expect(isOpen(h.root)).toBe(true);
		expect(role<HTMLInputElement>(h.root, "video-url").value).toBe(text);
		expect(els(h.ed).length).toBe(before);
		h.ed.undo();
		expect(els(h.ed).length).toBe(before);
	});

	it("K36 inserting is one undo step", async () => {
		const h = await open();
		const before = els(h.ed).length;
		click(role(h.root, "add-video"));
		type(role(h.root, "video-url"), LINK);
		click(role(h.root, "video-online"));
		h.ed.undo();
		expect(els(h.ed).length).toBe(before);
	});

	it("K36 nothing is fetched: the cover is drawn on a canvas and no address but the link is stored", async () => {
		const h = await open();
		click(role(h.root, "add-video"));
		type(role(h.root, "video-url"), LINK);
		click(role(h.root, "video-online"));
		await wait();
		expect(String(last(h.ed).cover)).not.toMatch(/https?:/);
		expect(h.root.querySelectorAll("iframe, video, source, object, embed").length).toBe(0);
		expect(h.root.querySelector(`.el[data-id="${String(last(h.ed).id)}"] img`)?.getAttribute("src")).toBe(last(h.ed).cover);
	});
});

describe("K36 a local video", () => {
	const pick = async (h: Awaited<ReturnType<typeof open>>, name: string | null): Promise<void> => {
		h.queue.push(name === null ? null : video(name));
		click(role(h.root, "add-video"));
		click(role(h.root, "video-local"));
		await wait();
	};

	it("K36 the file picker is asked for videos, and a 16:9 video gets a grabbed frame, its record and a frame in the middle", async () => {
		const h = await open();
		await pick(h, "wide.mp4");
		expect(h.asked).toEqual(["video/*"]);
		const v = last(h.ed);
		expect(v).toMatchObject({ type: "video", mode: "local", src: { name: "wide.mp4", durationSec: 2, natW: 320, natH: 180 }, x: 320, y: 180, w: 640, h: 360 });
		expect("embed" in v).toBe(false);
		expect(String(v.cover).startsWith("data:image/jpeg;base64,")).toBe(true);
		expect(encoded.at(-1)).toEqual(["image/jpeg", 0.82, 320, 180]);
		expect(seeks).toEqual([expect.closeTo(0.2, 6)]);
		expect(isOpen(h.root)).toBe(false);
		expect(h.notices).toEqual([]);
		expect(h.ed.debugState().selection).toEqual([v.id]);
		expect(urls.made).toBe(1);
		expect(urls.revoked).toBe(1);
	});

	it("K36 a 4:3 video gets a 4:3 frame", async () => {
		const h = await open();
		await pick(h, "box.mp4");
		expect(last(h.ed)).toMatchObject({ x: 320, y: 120, w: 640, h: 480, src: { name: "box.mp4", durationSec: 4, natW: 240, natH: 180 } });
	});

	it("K36 a big video is grabbed at most 1280 wide", async () => {
		const h = await open();
		await pick(h, "big.mp4");
		expect(encoded.at(-1)).toEqual(["image/jpeg", 0.82, 1280, 427]);
		expect(seeks).toEqual([expect.closeTo(10, 6)]);
	});

	it("K36 an all-black video falls back to the drawn cover and says nothing", async () => {
		const h = await open();
		await pick(h, "black.mp4");
		const v = last(h.ed);
		expect(String(v.cover).startsWith("data:image/png;base64,")).toBe(true);
		expect(v.src).toEqual({ name: "black.mp4", durationSec: 1, natW: 160, natH: 90 });
		expect(h.notices).toEqual([]);
	});

	it("K36 a file that opens but has no size is a placeholder with its record and a drawn cover", async () => {
		const h = await open();
		await pick(h, "mute.mp4");
		expect(last(h.ed)).toMatchObject({ w: 640, h: 360, src: { name: "mute.mp4", durationSec: 5, natW: 0, natH: 0 } });
		expect(String(last(h.ed).cover).startsWith("data:image/png;base64,")).toBe(true);
		expect(h.notices).toEqual([]);
	});

	it("K36 a file the browser cannot open is told to the person and still inserts a placeholder with zeros", async () => {
		const h = await open();
		await pick(h, "broken.mp4");
		expect(h.notices).toEqual([UNOPENABLE]);
		const v = last(h.ed);
		expect(v).toMatchObject({ mode: "local", w: 640, h: 360, src: { name: "broken.mp4", durationSec: 0, natW: 0, natH: 0 } });
		expect(String(v.cover).startsWith("data:image/png;base64,")).toBe(true);
		expect(urls.revoked).toBe(urls.made);
	});

	it("K36 cancelling the file picker keeps the dialog open and inserts nothing", async () => {
		const h = await open();
		const before = els(h.ed).length;
		await pick(h, null);
		expect(isOpen(h.root)).toBe(true);
		expect(els(h.ed).length).toBe(before);
		h.ed.undo();
		expect(els(h.ed).length).toBe(before);
	});

	it("K36 without a shell that can pick files the button does nothing", async () => {
		const h = await open({ picker: false });
		const before = els(h.ed).length;
		click(role(h.root, "add-video"));
		click(role(h.root, "video-local"));
		await wait();
		expect(els(h.ed).length).toBe(before);
	});

	it("K36 it goes onto the page that is open", async () => {
		const h = await open();
		const second = h.root.querySelectorAll('[data-role="page-item"]')[1];
		click(second ?? null);
		await wait();
		await pick(h, "wide.mp4");
		expect(h.ed.pageIndex()).toBe(1);
		expect(els(h.ed).length).toBe(1);
		expect(last(h.ed).mode).toBe("local");
	});

	it("K36 undo takes back only the last video", async () => {
		const h = await open();
		await pick(h, "wide.mp4");
		await pick(h, "box.mp4");
		const n = els(h.ed).length;
		h.ed.undo();
		expect(els(h.ed).length).toBe(n - 1);
		expect(last(h.ed)).toMatchObject({ src: { name: "wide.mp4" } });
	});

	it("K36 the tab is closed while the frame is being grabbed: nothing is added", async () => {
		const h = await open();
		h.queue.push(video("wide.mp4"));
		click(role(h.root, "add-video"));
		click(role(h.root, "video-local"));
		h.ed.destroy();
		await wait();
		expect(els(h.ed).some((e) => e.mode === "local" && (e.src as { name: string }).name === "wide.mp4")).toBe(false);
	});
});
