import { defineConfig } from "vitest/config";

export default defineConfig({
	test: {
		include: ["tests/**/*.test.ts"],
		exclude: ["tests/internal/**", "node_modules/**"],
		environment: "node",
		// Six workers, not one per core: on a machine with 6 performance and 12
		// efficiency cores the extra workers land on efficiency cores and the
		// heaviest tests pass the 5 s timeout. Measured 2026-12-03: default
		// (17 workers) 14 s with K11 timing out; 6 workers 9 s, all pass.
		maxWorkers: 6,
	},
});
