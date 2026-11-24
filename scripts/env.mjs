/* Loads .env.local (gitignored) into process.env.
 * It exists for one reason: machine-specific paths, such as where the test vault lives, differ per
 * person. Committing them makes them the first thing anyone who clones this has to change, and
 * leaks the author's directory layout.
 * Real environment variables win; .env.local only fills the gaps.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const file = join(root, ".env.local");

if (existsSync(file)) {
	for (const line of readFileSync(file, "utf8").split("\n")) {
		const m = /^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
		if (!m?.[1] || m[2] === undefined || process.env[m[1]] !== undefined) continue;
		// Relative paths resolve against the repo root, not against wherever npm happened to run.
		process.env[m[1]] = /^[./]/.test(m[2]) ? resolve(root, m[2]) : m[2];
	}
}
