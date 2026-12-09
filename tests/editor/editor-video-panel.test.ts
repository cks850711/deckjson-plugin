// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { byId, change, click, els, encoded, has, open, picture, role, useFakeVideo, video, wait } from "./video-helpers";

useFakeVideo();

const UNOPENABLE = "這個影片檔瀏覽器解不開（常見於部分 .mov／HEVC 編碼），無法自動抓封面。\n仍會插入影片佔位框，請用「換封面圖」自行指定一張圖。";

describe("K36 the video panel", () => {
	const select = async (h: Awaited<ReturnType<typeof open>>, id: string): Promise<void> => {
		h.ed.setSelection([id]);
		click(h.root.querySelector('[data-role="prop-tab"][data-tab="content"]'));
		await wait(0);
	};

	it("K36 a video has a video tab that opens on the layout tab", async () => {
		const h = await open();
		h.ed.setSelection(["v1"]);
		const tabs = Array.from(h.root.querySelectorAll<HTMLElement>('[data-role="prop-tab"]')).map((n) => n.dataset.tab);
		expect(tabs).toContain("layout");
		expect(tabs).toContain("content");
		expect(h.root.querySelector('[data-role="prop-tab"][aria-selected="true"]')?.getAttribute("data-tab")).toBe("layout");
		expect(h.root.querySelector('[data-role="prop-tab"][data-tab="content"]')?.textContent).toBe("影片");
	});

	it("K36 a connected video has its address, a cover button and alt text, and no re-grab", async () => {
		const h = await open();
		await select(h, "v1");
		expect(role<HTMLInputElement>(h.root, "video-embed").value).toBe("https://www.youtube.com/embed/aqz-KE-bpKQ");
		expect(has(h.root, "video-cover")).toBe(true);
		expect(has(h.root, "media-alt")).toBe(true);
		expect(has(h.root, "video-recover")).toBe(false);
	});

	it("K36 a local video has the re-grab button and a line with its file, length and size, and no address field", async () => {
		const h = await open();
		await select(h, "v2");
		expect(has(h.root, "video-embed")).toBe(false);
		expect(has(h.root, "video-recover")).toBe(true);
		expect(has(h.root, "video-cover")).toBe(true);
		const text = h.ed.layout.props.textContent ?? "";
		expect(text).toContain("old-clip.mp4");
		expect(text).toContain("1:15");
		expect(text).toContain("640×480");
	});

	it("K36 a changed link is written in the embed form as one undo step", async () => {
		const h = await open();
		await select(h, "v1");
		change(role(h.root, "video-embed"), "https://youtu.be/abcdefghijk");
		expect(byId(h.ed, "v1").embed).toBe("https://www.youtube.com/embed/abcdefghijk");
		h.ed.undo();
		expect(byId(h.ed, "v1").embed).toBe("https://www.youtube.com/embed/aqz-KE-bpKQ");
	});

	it("K36 a link that cannot be read puts the old one back and tells the person, with no undo step", async () => {
		const h = await open();
		await select(h, "v1");
		change(role(h.root, "video-embed"), "not a link");
		expect(h.notices).toEqual(["無法解析成 YouTube 影片網址。可貼 watch?v=、youtu.be/ 或 embed/ 形式。"]);
		expect(role<HTMLInputElement>(h.root, "video-embed").value).toBe("https://www.youtube.com/embed/aqz-KE-bpKQ");
		expect(byId(h.ed, "v1").embed).toBe("https://www.youtube.com/embed/aqz-KE-bpKQ");
		h.ed.undo();
		expect(els(h.ed).length).toBe(3);
	});

	it("K36 the alt text is written trimmed and an empty one takes the key away", async () => {
		const h = await open();
		await select(h, "v2");
		change(role(h.root, "media-alt"), "  A clip  ");
		expect(byId(h.ed, "v2").alt).toBe("A clip");
		change(role(h.root, "media-alt"), "");
		expect("alt" in byId(h.ed, "v2")).toBe(false);
	});

	it("K36 a picture chosen for the cover is stored as it is, and one undo step brings the old cover back", async () => {
		const h = await open();
		await select(h, "v2");
		h.queue.push(picture("shot.png", "image/png"));
		click(role(h.root, "video-cover"));
		await wait();
		expect(h.asked).toEqual(["image/png,image/jpeg"]);
		expect(byId(h.ed, "v2").cover).toBe(`data:image/png;base64,${btoa("shot.png")}`);
		h.ed.undo();
		expect(byId(h.ed, "v2").cover).toBe("data:image/png;base64,BBBB");
	});

	it("K36 a JPEG replaces the cover of a connected video", async () => {
		const h = await open();
		await select(h, "v1");
		h.queue.push(picture("p.jpg", "image/jpeg"));
		click(role(h.root, "video-cover"));
		await wait();
		expect(String(byId(h.ed, "v1").cover).startsWith("data:image/jpeg;base64,")).toBe(true);
	});

	it("K36 a cancelled picker or a file that is not a PNG or JPEG leaves the cover and the history alone", async () => {
		const h = await open();
		await select(h, "v2");
		click(role(h.root, "video-cover"));
		await wait();
		h.queue.push(picture("a.gif", "image/gif"));
		click(role(h.root, "video-cover"));
		await wait();
		expect(byId(h.ed, "v2").cover).toBe("data:image/png;base64,BBBB");
		expect(h.notices).toEqual(["只能插入 PNG 或 JPEG 圖片"]);
		h.ed.undo();
		expect(els(h.ed).length).toBe(3);
	});

	it("K36 choosing the video again grabs a new frame, updates the record and leaves the frame and the elements alone", async () => {
		const h = await open();
		await select(h, "v2");
		const before = els(h.ed).length;
		h.queue.push(video("wide.mp4"));
		click(role(h.root, "video-recover"));
		await wait();
		expect(h.asked).toEqual(["video/*"]);
		const v = byId(h.ed, "v2");
		expect(v.src).toEqual({ name: "wide.mp4", durationSec: 2, natW: 320, natH: 180 });
		expect(String(v.cover).startsWith("data:image/jpeg;base64,")).toBe(true);
		expect(v).toMatchObject({ x: 700, y: 200, w: 400, h: 300 });
		expect(els(h.ed).length).toBe(before);
		expect(h.root.querySelector('[data-role="prop-tab"][data-tab="content"]')?.getAttribute("aria-selected")).toBe("true");
		expect(h.ed.layout.props.textContent).toContain("wide.mp4");
		h.ed.undo();
		expect(byId(h.ed, "v2").src).toEqual({ name: "old-clip.mp4", durationSec: 75, natW: 640, natH: 480 });
		expect(byId(h.ed, "v2").cover).toBe("data:image/png;base64,BBBB");
	});

	it("K36 an all-black file in the re-grab draws the placeholder at the frame's own size", async () => {
		const h = await open();
		await select(h, "v2");
		h.queue.push(video("black.mp4"));
		click(role(h.root, "video-recover"));
		await wait();
		expect(String(byId(h.ed, "v2").cover).startsWith("data:image/png;base64,")).toBe(true);
		expect(encoded.at(-1)?.slice(2)).toEqual([400, 300]);
		expect(h.notices).toEqual([]);
	});

	it("K36 a file the browser cannot open in the re-grab is told to the person and the record goes to zeros", async () => {
		const h = await open();
		await select(h, "v2");
		h.queue.push(video("broken.mp4"));
		click(role(h.root, "video-recover"));
		await wait();
		expect(h.notices).toEqual([UNOPENABLE]);
		expect(byId(h.ed, "v2").src).toEqual({ name: "broken.mp4", durationSec: 0, natW: 0, natH: 0 });
		expect(byId(h.ed, "v2")).toMatchObject({ x: 700, y: 200, w: 400, h: 300 });
	});

	it("K36 a cancelled picker in the re-grab changes nothing", async () => {
		const h = await open();
		await select(h, "v2");
		click(role(h.root, "video-recover"));
		await wait();
		expect(byId(h.ed, "v2").src).toEqual({ name: "old-clip.mp4", durationSec: 75, natW: 640, natH: 480 });
		h.ed.undo();
		expect(els(h.ed).length).toBe(3);
	});

	it("K36 the video was deleted while the frame was being grabbed: nothing comes back", async () => {
		const h = await open();
		await select(h, "v2");
		h.queue.push(video("wide.mp4"));
		click(role(h.root, "video-recover"));
		const list = h.ed.elements();
		list.splice(list.findIndex((e) => e.id === "v2"), 1);
		await wait();
		expect(els(h.ed).some((e) => e.id === "v2")).toBe(false);
		expect(els(h.ed).some((e) => e.type === "video" && e.mode === "local")).toBe(false);
	});
});
