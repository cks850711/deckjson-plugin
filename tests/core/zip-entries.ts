/* Reads the central directory of a zip so tests can check what JSZip is not asked about: entry
 * order, compression method and timestamp. Not a test file itself. */
export interface ZipEntry {
	readonly name: string;
	/** 0 = stored, 8 = deflated. */
	readonly method: number;
	readonly dosTime: number;
	readonly dosDate: number;
	readonly size: number;
	readonly offset: number;
}

export function zipEntries(b: Uint8Array): ZipEntry[] {
	const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
	let eocd = b.length - 22;
	while (eocd >= 0 && v.getUint32(eocd, true) !== 0x06054b50) eocd--;
	if (eocd < 0) throw new Error("no end of central directory");
	const count = v.getUint16(eocd + 10, true);
	let p = v.getUint32(eocd + 16, true);
	const out: ZipEntry[] = [];
	for (let i = 0; i < count; i++) {
		if (v.getUint32(p, true) !== 0x02014b50) throw new Error("bad central directory");
		const nameLen = v.getUint16(p + 28, true);
		const extraLen = v.getUint16(p + 30, true);
		const commentLen = v.getUint16(p + 32, true);
		out.push({
			name: new TextDecoder().decode(b.subarray(p + 46, p + 46 + nameLen)),
			method: v.getUint16(p + 10, true),
			dosTime: v.getUint16(p + 12, true),
			dosDate: v.getUint16(p + 14, true),
			size: v.getUint32(p + 24, true),
			offset: v.getUint32(p + 42, true),
		});
		p += 46 + nameLen + extraLen + commentLen;
	}
	return out;
}
