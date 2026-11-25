import { describe, expect, it } from "vitest";
import { base64Decode, base64Encode } from "../../src/core/io/base64";

// F01: image bytes go through base64 on save and on open; a wrong byte or a wrongly accepted
// string would change a picture silently.

const ascii = (s: string): Uint8Array => new TextEncoder().encode(s);

// RFC 4648 section 10 test vectors.
const VECTORS: [string, string][] = [
	["", ""],
	["f", "Zg=="],
	["fo", "Zm8="],
	["foo", "Zm9v"],
	["foob", "Zm9vYg=="],
	["fooba", "Zm9vYmE="],
	["foobar", "Zm9vYmFy"],
];

describe("F01 base64", () => {
	it.each(VECTORS)("F01 encodes %j as %j and decodes it back", (text, b64) => {
		expect(base64Encode(ascii(text))).toBe(b64);
		expect(base64Decode(b64)).toEqual(ascii(text));
	});

	it("F01 uses + and / for the last two alphabet characters and = padding", () => {
		expect(base64Encode(new Uint8Array([0xfb, 0xff]))).toBe("+/8=");
		expect(base64Decode("+/8=")).toEqual(new Uint8Array([0xfb, 0xff]));
		expect(base64Encode(new Uint8Array([0xff, 0xff, 0xff]))).toBe("////");
	});

	it("F01 every byte value survives a round trip at every length remainder", () => {
		const all = Uint8Array.from({ length: 256 }, (_, i) => i);
		for (let n = 250; n <= 256; n++) {
			const part = all.subarray(0, n);
			expect(base64Decode(base64Encode(part))).toEqual(part);
		}
		expect(base64Encode(all).length).toBe(344);
	});

	it("F01 decoding gives exactly the bytes, with no extra or missing ones for padded input", () => {
		expect(base64Decode("Zg==")?.length).toBe(1);
		expect(base64Decode("Zm8=")?.length).toBe(2);
		expect(base64Decode("Zm9v")?.length).toBe(3);
		expect(base64Decode("")?.length).toBe(0);
	});

	it("F01 input that is not padded base64 is refused, never half-decoded", () => {
		for (const bad of ["Zg=", "Zg", "Zm9vY", "Zm9v\n", " Zm9v", "Zm9!", "Zm 9", "A=AA", "Zm=v", "====", "=Zg=", "=AAA", "Zg=A", "Zg===", "Zm9v=", "Z-9v", "Z_9v"]) {
			expect(base64Decode(bad), JSON.stringify(bad)).toBeNull();
		}
	});
});
