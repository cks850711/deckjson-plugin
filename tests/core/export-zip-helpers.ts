/* Shared by the export tests that build whole decks: small element and deck builders, the 1-pixel
 * images, and exportZip(), which exports and opens the result. Not a test file itself. */
import JSZip from "jszip";
import { exportPptx, type ExportOptions } from "../../src/core/export/pptx";

export type Rec = Record<string, unknown>;

export const PNG_1PX = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
export const JPEG_1PX = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=";
export const GIF_1PX = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
export const good: Rec = { xAxis: { type: "category", data: ["a", "b"] }, yAxis: { type: "value" }, series: [{ type: "bar", data: [1, 2] }] };
export const badName: Rec = { ...good, series: [{ type: "bar", name: { a: 1 }, data: [1, 2] }] };

export const text = (id: string, t = "x"): Rec => ({ id, type: "text", x: 0, y: 0, w: 200, h: 40, paras: [{ runs: [{ text: t }] }] });
export const image = (id: string, dataUrl: string, y = 60): Rec => ({ id, type: "image", x: 0, y, w: 50, h: 50, dataUrl });
export const chart = (id: string, option: Rec, extra: Rec = {}): Rec => ({ id, type: "chart", x: 30, y: 120, w: 410, h: 290, option, ...extra });
export const deckOf = (pages: Rec[], extra: Rec = {}): Rec => ({ format: "deckjson", version: 1, ...extra, pages });
export const page = (id: string, elements: Rec[], extra: Rec = {}): Rec => ({ id, elements, ...extra });

export const bytesOf = (dataUrl: string): Uint8Array => new Uint8Array(Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64"));
export const read = async (zip: JSZip, name: string): Promise<string> => (await zip.file(name)?.async("string")) ?? "";
export async function exportZip(deck: unknown, options: Partial<ExportOptions> = {}): Promise<{ bytes: Uint8Array; zip: JSZip; problems: Awaited<ReturnType<typeof exportPptx>>["problems"] }> {
	const r = await exportPptx(deck, { doc: document, lang: "en", ...options });
	return { bytes: r.bytes, zip: await JSZip.loadAsync(r.bytes), problems: r.problems };
}
