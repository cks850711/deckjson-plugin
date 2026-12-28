import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "vitest/config";

/* One folder for each checkout: vitest empties the whole cache when the lockfile it was made with is not the one
   at hand, which would pull it away from a run in another checkout. */
const checkout = createHash("sha1").update(import.meta.dirname).digest("hex").slice(0, 12);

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
		// Vitest 5 never removes an entry from its module cache, and by default
		// keeps it in node_modules: 236,929 files, 5.1 GB after five weeks
		// (2026-12-28). Programs that watch the folder choke on that. The
		// system clears its temporary folder by itself.
		fsModuleCachePath: join(tmpdir(), "deckjson-vitest-cache", checkout),
	},
});
