/* The settings page's own words, in the two interface languages (Chinese for any "zh" code, English
 * for everything else, as in i18n.ts). */
import type { FolderProblem } from "./export-folder";

export interface SettingsStrings {
	exportLocation: string;
	exportLocationDesc: string;
	locAttachment: string;
	locBeside: string;
	locFolder: string;
	exportFolder: string;
	exportFolderDesc: string;
	exportFolderExample: string;
	confirmMerge: string;
	confirmMergeDesc: string;
	/** Extra words the settings search also matches (the page's names are matched anyway). */
	aliases: string[];
	mergeAliases: string[];
	/** Why a folder name cannot be used, written as a sentence of its own. */
	problem(p: FolderProblem, configDir: string): string;
	/** A path in the export folder setting runs into a file where a folder is needed. */
	notAFolder(path: string): string;
}

const isControl = (c: string): boolean => c < " " || c === "\u007f";

/** The characters of a `badChar` problem as they are shown: the printable ones, spaced, and a word for control characters. */
function shown(detail: string | undefined, controlWord: string): string {
	const chars = [...(detail ?? "")];
	const printable = chars.filter((c) => !isControl(c));
	return [...printable, ...(chars.some((c) => isControl(c)) ? [controlWord] : [])].join(" ");
}

const EN: SettingsStrings = {
	exportLocation: "Export location",
	exportLocationDesc: "Where PowerPoint exports and snapshots are saved in the vault.",
	locAttachment: "Same as new attachments",
	locBeside: "Same folder as the deck",
	locFolder: "In the folder specified below",
	exportFolder: "Export folder",
	exportFolderDesc: "A folder in the vault, used when the location above is the specified folder. Created if it does not exist.",
	exportFolderExample: "Exports",
	confirmMerge: "Ask before merging table cells",
	confirmMergeDesc: "When cells you merge have text that would be hidden, ask first. The text comes back when you unmerge.",
	mergeAliases: ["table", "merge", "cell", "confirm", "warning"],
	aliases: ["export", "pptx", "powerpoint", "snapshot", "save", "folder", "directory"],
	problem: (p, configDir) => {
		switch (p.code) {
			case "absolute": return "Use a folder inside the vault, not an absolute path or one starting with ~.";
			case "outside": return "A path may not contain “.” or “..” parts, which can lead outside the vault.";
			case "config": return `The folder “${configDir}” holds Obsidian's own settings; pick another one.`;
			case "hidden": return "A folder name may not start with a dot; Obsidian does not list such folders.";
			case "badChar": return `A folder name may not contain ${shown(p.detail, "control characters")}.`;
			case "trailing": return "A folder name may not end with a dot or a space.";
		}
	},
	notAFolder: (path) => `“${path}” is a file, not a folder.`,
};

const ZH: SettingsStrings = {
	exportLocation: "匯出位置",
	exportLocationDesc: "匯出的 PowerPoint 與快照存在 vault 的哪裡。",
	locAttachment: "與新附件相同",
	locBeside: "與簡報同一個資料夾",
	locFolder: "下方指定的資料夾",
	exportFolder: "匯出資料夾",
	exportFolderDesc: "vault 裡的資料夾，上面選「下方指定的資料夾」時使用；不存在時會自動建立。",
	exportFolderExample: "匯出",
	confirmMerge: "合併儲存格前先詢問",
	confirmMergeDesc: "合併時如果有其他格的字會被藏起來，先問一次再合併。取消合併後字會回來。",
	mergeAliases: ["表格", "合併", "儲存格", "警示", "提醒", "merge"],
	aliases: ["匯出", "輸出", "快照", "存檔", "資料夾", "export", "pptx", "powerpoint"],
	problem: (p, configDir) => {
		switch (p.code) {
			case "absolute": return "請填 vault 裡的資料夾，不能是絕對路徑，也不能以 ~ 開頭。";
			case "outside": return "路徑不能含「.」或「..」，它們會指到 vault 外面。";
			case "config": return `資料夾「${configDir}」放的是 Obsidian 自己的設定，請選別的。`;
			case "hidden": return "資料夾名稱不能以點開頭，Obsidian 不會列出這種資料夾。";
			case "badChar": return `資料夾名稱不能含 ${shown(p.detail, "控制字元")}。`;
			case "trailing": return "資料夾名稱不能以點或空格結尾。";
		}
	},
	notAFolder: (path) => `「${path}」是檔案，不是資料夾。`,
};

export function settingsStringsFor(lang: string): SettingsStrings {
	return lang.toLowerCase().startsWith("zh") ? ZH : EN;
}
