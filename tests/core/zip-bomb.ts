/* Zip files built by hand for the tests of the unpacking limits (F04). Not a test file itself.
 *
 * A real bomb cannot come out of JSZip: it would have to hold the whole unpacked entry to write it.
 * Here the packed bytes are made from a deflate stream of zeros that is cut and repeated, so a
 * file that unpacks to hundreds of MiB takes a few hundred KiB, and the sizes the zip declares can
 * be set to anything (a hostile file says what it likes). */
import { constants, deflateRawSync } from "node:zlib";

export const MIB = 1024 * 1024;

/** A raw deflate stream that unpacks to `mib` MiB of zero bytes. Each piece is flushed at a block
 *  boundary, so pieces can be joined as they are, and an empty last block ends the stream. */
export function zerosPacked(mib: number): Uint8Array {
	const piece = deflateRawSync(Buffer.alloc(MIB), { level: 9, finishFlush: constants.Z_SYNC_FLUSH });
	const last = Buffer.from([0x03, 0x00]);
	return Buffer.concat([...Array.from({ length: mib }, () => piece), last]);
}

export interface RawEntry {
	readonly name: string;
	/** The bytes as they sit in the zip. */
	readonly packed: Uint8Array;
	/** 0 = stored, 8 = deflated. */
	readonly method: 0 | 8;
	/** The size the zip says the entry unpacks to. */
	readonly declared: number;
}

/** An entry whose content is stored as it is. */
export const storedEntry = (name: string, data: Uint8Array): RawEntry => ({ name, packed: data, method: 0, declared: data.length });
/** An entry that deflates `data`. */
export const deflatedEntry = (name: string, data: Uint8Array): RawEntry => ({ name, packed: deflateRawSync(data), method: 8, declared: data.length });

export function rawZip(entries: readonly RawEntry[]): Uint8Array {
	const enc = new TextEncoder();
	const local: Uint8Array[] = [];
	const central: Uint8Array[] = [];
	let offset = 0;
	for (const e of entries) {
		const name = enc.encode(e.name);
		const head = new DataView(new ArrayBuffer(30));
		head.setUint32(0, 0x04034b50, true);
		head.setUint16(4, 20, true);
		head.setUint16(8, e.method, true);
		head.setUint16(12, 0x21, true);
		head.setUint32(18, e.packed.length, true);
		head.setUint32(22, e.declared, true);
		head.setUint16(26, name.length, true);
		const dir = new DataView(new ArrayBuffer(46));
		dir.setUint32(0, 0x02014b50, true);
		dir.setUint16(4, 20, true);
		dir.setUint16(6, 20, true);
		dir.setUint16(10, e.method, true);
		dir.setUint16(14, 0x21, true);
		dir.setUint32(20, e.packed.length, true);
		dir.setUint32(24, e.declared, true);
		dir.setUint16(28, name.length, true);
		dir.setUint32(42, offset, true);
		local.push(new Uint8Array(head.buffer), name, e.packed);
		central.push(new Uint8Array(dir.buffer), name);
		offset += 30 + name.length + e.packed.length;
	}
	const dirSize = central.reduce((n, c) => n + c.length, 0);
	const end = new DataView(new ArrayBuffer(22));
	end.setUint32(0, 0x06054b50, true);
	end.setUint16(8, entries.length, true);
	end.setUint16(10, entries.length, true);
	end.setUint32(12, dirSize, true);
	end.setUint32(16, offset, true);
	return Buffer.concat([...local, ...central, new Uint8Array(end.buffer)]);
}
