import { describe, expect, it } from "vitest";
import { hashBytes, hashText, sameBytes } from "../../src/shell/hash";

describe("F05 telling a changed file from an unchanged one", () => {
	it("F05 the same bytes give the same fingerprint, one changed byte or a different length another", () => {
		const a = new Uint8Array([1, 2, 3, 4]);
		expect(hashBytes(a)).toBe(hashBytes(new Uint8Array([1, 2, 3, 4]).buffer));
		expect(hashBytes(a)).not.toBe(hashBytes(new Uint8Array([1, 2, 3, 5])));
		expect(hashBytes(a)).not.toBe(hashBytes(new Uint8Array([1, 2, 3, 4, 0])));
		expect(hashBytes(new Uint8Array(0))).toMatch(/^0-/);
	});

	it("F05 a byte view that does not start at the start of its buffer is read from its own start", () => {
		const whole = new Uint8Array([9, 9, 1, 2, 3, 9]);
		expect(hashBytes(whole.subarray(2, 5))).toBe(hashBytes(new Uint8Array([1, 2, 3])));
	});

	it("F06 path fingerprints differ for different paths, are 14 characters, and are stable", () => {
		expect(hashText("Notes/a.deck")).toBe(hashText("Notes/a.deck"));
		expect(hashText("Notes/a.deck")).not.toBe(hashText("Notes/b.deck"));
		expect(hashText("Notes/a.deck")).toHaveLength(14);
	});

	it("F05 sameBytes compares length and every byte", () => {
		expect(sameBytes(new Uint8Array([1, 2]).buffer, new Uint8Array([1, 2]).buffer)).toBe(true);
		expect(sameBytes(new Uint8Array([1, 2]).buffer, new Uint8Array([1, 3]).buffer)).toBe(false);
		expect(sameBytes(new Uint8Array([1, 2]).buffer, new Uint8Array([1]).buffer)).toBe(false);
	});
});
