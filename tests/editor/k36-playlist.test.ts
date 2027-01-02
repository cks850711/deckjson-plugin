// @vitest-environment happy-dom
import { expect, it } from "vitest";
import { byId, click, last, open, role, tab, urls, useFakeVideo, wait } from "./video-helpers";

/* K36: a file called .mp4 that is a list of addresses. Named as one the stand-in opens: were it given to the video
 * element, a frame would come out. */
useFakeVideo();

const list = () => new File(["#EXTM3U\n#EXTINF:10,\nhttp://other.example/a.ts\n"], "wide.mp4", { type: "video/mp4" });
const TOLD = "這個影片檔瀏覽器解不開（常見於部分 .mov／HEVC 編碼），無法自動抓封面。\n仍會插入影片佔位框，請用「換封面圖」自行指定一張圖。";

it("K36 inserting a playlist gives a placeholder and a word, and the browser never gets it", async () => {
	const h = await open();
	h.queue.push(list());
	click(role(h.root, "add-video"));
	click(role(h.root, "video-local"));
	await wait();
	expect(last(h.ed)).toMatchObject({ type: "video", mode: "local", src: { name: "wide.mp4", durationSec: 0, natW: 0, natH: 0 } });
	expect(String(last(h.ed).cover)).toMatch(/^data:image\/png/);
	expect([h.notices, urls.made]).toEqual([[TOLD], 0]);
});

it("K36 so does taking the cover of a playlist again", async () => {
	const h = await open();
	h.ed.setSelection(["v2"]);
	tab(h.root, "content");
	h.queue.push(list());
	click(role(h.root, "video-recover"));
	await wait();
	expect(byId(h.ed, "v2").src).toMatchObject({ name: "wide.mp4", natW: 0 });
	expect([h.notices, urls.made]).toEqual([[TOLD], 0]);
});
