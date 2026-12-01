import { describe, expect, it } from "vitest";
import { parseHexInput } from "../../src/core/model/palette-color";

describe("K29 a colour code typed into the full range page", () => {
	it("K29 six hex digits are accepted in either case and written in capitals", () => {
		expect(parseHexInput("e63946")).toBe("E63946");
		expect(parseHexInput("E63946")).toBe("E63946");
		expect(parseHexInput("aB12cD")).toBe("AB12CD");
	});

	it("K29 a leading hash sign is dropped, and so is the space around the code", () => {
		expect(parseHexInput("#2d6a4f")).toBe("2D6A4F");
		expect(parseHexInput("  #2d6a4f ")).toBe("2D6A4F");
	});

	it("K29 anything that is not exactly six hex digits is refused", () => {
		for (const bad of ["", "zzz", "12345", "1234567", "12345g", "#", "##123456", "12 3456", "#12345678"]) {
			expect(parseHexInput(bad), bad).toBeNull();
		}
	});
});
