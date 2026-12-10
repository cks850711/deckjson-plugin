import { describe, expect, it } from "vitest";
import { saveVaultOf } from "../../src/shell/vault-port";

// W04: the vault and Obsidian's attachment setting, as the writer of saved files reaches them.

describe("W04 the vault as the writer of saved files sees it", () => {
	it("W04 it gives the settings folder, a port on the vault and Obsidian's own answer for an attachment", async () => {
		const asked: string[] = [];
		const created: string[] = [];
		const app = {
			fileManager: { getAvailablePathForAttachment: (name: string, source: string) => (asked.push(`${name}@${source}`), Promise.resolve(`assets/${name}`)) },
			vault: {
				configDir: ".obsidian",
				getRoot: () => ({ children: [] }),
				getFolderByPath: () => null,
				createFolder: () => Promise.resolve(),
				createBinary: (path: string) => (created.push(path), Promise.resolve({})),
				delete: () => Promise.resolve(),
			},
		};
		const vault = saveVaultOf(app as never);
		expect(vault.configDir).toBe(".obsidian");
		expect(await vault.attachmentPath("a.png", "Notes/x.deck")).toBe("assets/a.png");
		expect(asked).toEqual(["a.png@Notes/x.deck"]);
		await vault.port.createFile("a.png", new ArrayBuffer(1));
		expect(created).toEqual(["a.png"]);
	});
});
