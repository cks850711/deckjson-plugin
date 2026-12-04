// @vitest-environment happy-dom
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { zipFiles } from "../../src/core/io/zip-files";

const blob = (text: string, type = "image/png") => new Blob([text], { type });

describe("K40 files packed into a zip", () => {
	it("K40 the zip holds every file under its name, in the order given", async () => {
		const out = await zipFiles(window, [
			{ name: "a-01.png", data: blob("first") },
			{ name: "a-02.png", data: blob("second") },
			{ name: "a-03.png", data: blob("third") },
		]);
		expect(out.type).toBe("application/zip");
		const zip = await JSZip.loadAsync(await out.arrayBuffer());
		expect(Object.keys(zip.files)).toEqual(["a-01.png", "a-02.png", "a-03.png"]);
		expect(await zip.file("a-02.png")?.async("string")).toBe("second");
	});

	it("K40 the pictures are stored as they are, because they are compressed already", async () => {
		const out = await zipFiles(window, [{ name: "x.png", data: blob("x".repeat(500)) }]);
		const zip = await JSZip.loadAsync(await out.arrayBuffer());
		const entry = zip.file("x.png") as unknown as { _data: { compressedSize: number; uncompressedSize: number } };
		expect(entry._data.compressedSize).toBe(entry._data.uncompressedSize);
	});

	it("K40 an empty list gives a valid empty zip", async () => {
		const out = await zipFiles(window, []);
		const zip = await JSZip.loadAsync(await out.arrayBuffer());
		expect(Object.keys(zip.files)).toEqual([]);
	});
});
