import { describe, expect, it } from "vitest";
import { ytEmbed } from "../../src/core/model/normalize-media";
import { coverSize, grabSize, grabTime, hasLitPixels, newLocalVideo, newOnlineVideo, videoFrame, videoMeta, VIDEO_ACCEPT } from "../../src/core/model/video";

const stage = { w: 1280, h: 720 };

describe("K36 YouTube addresses", () => {
	const id = "dQw4w9WgXcQ";
	const embed = `https://www.youtube.com/embed/${id}`;

	it("K36 the four link shapes and a bare 11-character id turn into the embed form", () => {
		expect(ytEmbed(`https://www.youtube.com/watch?v=${id}`)).toBe(embed);
		expect(ytEmbed(`https://youtu.be/${id}`)).toBe(embed);
		expect(ytEmbed(`https://www.youtube.com/embed/${id}?start=3`)).toBe(embed);
		expect(ytEmbed(`https://www.youtube.com/shorts/${id}`)).toBe(embed);
		expect(ytEmbed(id)).toBe(embed);
	});

	it("K36 spaces around the link are ignored", () => {
		expect(ytEmbed(`   https://youtu.be/${id}  `)).toBe(embed);
	});

	it("K36 anything else is not a video address", () => {
		expect(ytEmbed("https://example.com/video")).toBeNull();
		expect(ytEmbed("")).toBeNull();
		expect(ytEmbed("abc")).toBeNull();
		expect(ytEmbed("https://youtu.be/abcde")).toBeNull();
		expect(ytEmbed("not a link")).toBeNull();
		expect(ytEmbed(null)).toBeNull();
	});

	it("K36 an id of six characters is enough inside a link but a bare one needs eleven", () => {
		expect(ytEmbed("https://youtu.be/abcdef")).toBe("https://www.youtube.com/embed/abcdef");
		expect(ytEmbed("abcdef")).toBeNull();
	});
});

describe("K36 the frame a video comes in with", () => {
	it("K36 a 16:9 video is half the slide wide, in the middle", () => {
		expect(videoFrame(16, 9, stage)).toEqual({ x: 320, y: 180, w: 640, h: 360 });
		expect(videoFrame(320, 180, stage)).toEqual({ x: 320, y: 180, w: 640, h: 360 });
	});

	it("K36 a 4:3 video keeps its ratio", () => {
		expect(videoFrame(240, 180, stage)).toEqual({ x: 320, y: 120, w: 640, h: 480 });
	});

	it("K36 a video that says nothing about its size gets 16:9", () => {
		expect(videoFrame(0, 0, stage)).toEqual({ x: 320, y: 180, w: 640, h: 360 });
		expect(videoFrame(0, 90, stage)).toEqual({ x: 320, y: 180, w: 640, h: 360 });
	});

	it("K36 the frame follows the size of the slide", () => {
		expect(videoFrame(16, 9, { w: 960, h: 540 })).toEqual({ x: 240, y: 135, w: 480, h: 270 });
	});

	it("K36 a very tall video is not cut to the slide: the height is just its ratio", () => {
		expect(videoFrame(100, 400, stage)).toEqual({ x: 320, y: -920, w: 640, h: 2560 });
	});
});

describe("K36 the cover that is drawn and the frame that is grabbed", () => {
	it("K36 a drawn cover is at least 160 by 90 pixels", () => {
		expect(coverSize(640, 360)).toEqual({ w: 640, h: 360 });
		expect(coverSize(100, 50)).toEqual({ w: 160, h: 90 });
		expect(coverSize(400.4, 299.6)).toEqual({ w: 400, h: 300 });
	});

	it("K36 a grabbed frame is the video's own size, at most 1280 wide", () => {
		expect(grabSize(320, 180)).toEqual({ w: 320, h: 180 });
		expect(grabSize(3000, 1000)).toEqual({ w: 1280, h: 427 });
		expect(grabSize(1920, 1080)).toEqual({ w: 1280, h: 720 });
	});

	it("K36 the frame is taken a tenth of the way in, not before 0.1 seconds, and not within 0.1 seconds of the end", () => {
		expect(grabTime(75, 75)).toBeCloseTo(7.5, 6);
		expect(grabTime(2, 2.4)).toBeCloseTo(0.2, 6);
		expect(grabTime(1, 1)).toBeCloseTo(0.1, 6);
		expect(grabTime(0, 0)).toBeCloseTo(0.1, 6);
		/* A short video: the tenth would be before the start, and the end limit is below 0.1 too. */
		expect(grabTime(0, 0.15)).toBeCloseTo(0.1, 6);
		/* A rounded-up length (2 s for 1.6 s) must not pass the end of the real one. */
		expect(grabTime(100, 0.5)).toBeCloseTo(0.4, 6);
	});

	it("K36 a frame with almost nothing lit counts as failed, one with some picture does not", () => {
		const black = new Uint8ClampedArray(160 * 90 * 4);
		expect(hasLitPixels(black)).toBe(false);
		const lit = new Uint8ClampedArray(160 * 90 * 4).fill(200);
		expect(hasLitPixels(lit)).toBe(true);
		/* Only two samples lit is still "black"; three is a picture. */
		const step = Math.max(4, Math.floor(black.length / 4 / 200) * 4);
		const few = new Uint8ClampedArray(black.length);
		for (const k of [0, 1]) few.fill(255, k * step, k * step + 3);
		expect(hasLitPixels(few)).toBe(false);
		few.fill(255, 2 * step, 2 * step + 3);
		expect(hasLitPixels(few)).toBe(true);
		/* A dark pixel under the threshold of 36 is not lit. */
		expect(hasLitPixels(new Uint8ClampedArray(160 * 90 * 4).fill(12))).toBe(false);
	});
});

describe("K36 what is written into the deck", () => {
	it("K36 the record of a local video is its name, whole seconds and pixel size", () => {
		expect(videoMeta("a.mp4", 2.4, 320, 180)).toEqual({ name: "a.mp4", durationSec: 2, natW: 320, natH: 180 });
		expect(videoMeta("b.mp4", 74.5, 240, 180)).toEqual({ name: "b.mp4", durationSec: 75, natW: 240, natH: 180 });
	});

	it("K36 a video that gives no length or size is recorded with zeros", () => {
		expect(videoMeta("c.mp4", Number.NaN, 0, 0)).toEqual({ name: "c.mp4", durationSec: 0, natW: 0, natH: 0 });
		expect(videoMeta("c.mp4", Number.POSITIVE_INFINITY, 10, 10).durationSec).toBe(0);
	});

	it("K36 a connected video is 640 by 360 in the middle with its cover and no source record", () => {
		const v = newOnlineVideo("v1", "https://www.youtube.com/embed/abcdefghijk", "data:image/png;base64,AA", stage);
		expect(v).toEqual({ id: "v1", type: "video", mode: "online", embed: "https://www.youtube.com/embed/abcdefghijk", cover: "data:image/png;base64,AA", x: 320, y: 180, w: 640, h: 360 });
		expect("src" in v).toBe(false);
	});

	it("K36 a local video carries its record and a frame of its own ratio, with no address", () => {
		const meta = videoMeta("b.mp4", 3.6, 240, 180);
		const v = newLocalVideo("v2", meta, "data:image/jpeg;base64,AA", stage);
		expect(v).toEqual({ id: "v2", type: "video", mode: "local", src: meta, cover: "data:image/jpeg;base64,AA", x: 320, y: 120, w: 640, h: 480 });
		expect("embed" in v).toBe(false);
	});

	it("K36 a local video the browser could not open is still a frame, 16:9, with zeros", () => {
		const v = newLocalVideo("v3", videoMeta("x.mp4", Number.NaN, 0, 0), "data:image/png;base64,AA", stage);
		expect(v).toMatchObject({ mode: "local", w: 640, h: 360, src: { durationSec: 0, natW: 0, natH: 0 } });
	});

	it("K36 the file picker is asked for videos", () => {
		expect(VIDEO_ACCEPT).toBe("video/*");
	});
});
