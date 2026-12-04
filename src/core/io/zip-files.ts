/* Packs files into a zip (snapshots, K40). The pictures are PNG or JPEG, compressed already, so
 * they are stored as they are. */
import JSZip from "jszip";

export interface ZipInput {
	readonly name: string;
	readonly data: Blob;
}

/** A fixed date keeps the same pictures in the same zip bytes (1980-01-01 is the earliest a zip can hold). */
const ZIP_DATE = new Date(Date.UTC(1980, 0, 1));

/** The zip as a Blob made by `win`, entries in the order given. */
export async function zipFiles(win: Window & typeof globalThis, files: readonly ZipInput[]): Promise<Blob> {
	const zip = new JSZip();
	for (const f of files) zip.file(f.name, await f.data.arrayBuffer(), { compression: "STORE", date: ZIP_DATE });
	const bytes = await zip.generateAsync({ type: "uint8array" });
	return new win.Blob([bytes as BlobPart], { type: "application/zip" });
}
