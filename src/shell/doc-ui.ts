/* The words and dialogs of a deck tab's saving and working copy (W05), as the `DocUi` deck-doc.ts asks for: notices
 * for failures, and two questions in Obsidian dialogs (dialogs.ts) drawn in the tab's own window. */
import type { KeptCopy } from "./copy-read";
import type { DocUi } from "./deck-doc";
import type { ClosedUnsaved } from "./doc-types";
import type { Where } from "./dialogs";
import { dialogStringsFor } from "./dialog-i18n";
import type { ShellKit } from "./kit";

const baseName = (path: string | null): string => (path ?? "").split("/").pop()?.replace(/\.deck$/i, "") ?? "";

/** A copy that cannot be read: a dialog rather than a notice when it can say where the edits are, because that must
 *  not fade before it is read. */
function tellUnreadable(kit: ShellKit, where: () => Where, name: string, kept: KeptCopy | undefined): void {
	const s = dialogStringsFor(kit.lang());
	if (!kept) return kit.notice(s.copyUnreadable(name));
	void kit.dialogs.ask<"ok">(where(), {
		title: s.title,
		body: kept.moved ? s.copyKeptBody(name, kept.at) : s.copyStuckBody(name, kept.at),
		choices: [{ key: "ok", label: s.ok, cta: true }],
		dismiss: "ok",
	});
}

/** A window was closed over unsaved edits (K60): what became of them. */
function tellWindowClosed(kit: ShellKit, name: string, { left, twin, why }: ClosedUnsaved): void {
	const s = dialogStringsFor(kit.lang());
	const reason = why || (twin ? s.copyInOtherTab : "");
	const kept = twin ? s.closedKeptTwin(name) : s.closedKept(name);
	kit.noticeInMain(left === "all" ? kept : left === "older" ? s.closedOlder(name, reason) : s.closedLost(name, reason));
}

/** What is told about the videos of a deck (V01). */
function videoNotices(kit: ShellKit): Pick<DocUi, "videoNotKept" | "videosMissing" | "videosUnread" | "videosUnkept" | "videosDamaged"> {
	const strings = () => dialogStringsFor(kit.lang());
	return {
		videoNotKept: (reason) => kit.notice(strings().videoNotKept(reason)),
		videosMissing: (count, names) => kit.notice(strings().videosMissing(count, names)),
		videosUnread: (names, saved) => kit.notice(strings().videosUnread(names, saved)),
		videosUnkept: (names, apart) => kit.notice(strings().videosUnkept(names, apart)),
		videosDamaged: (names) => kit.notice(strings().videosDamaged(names)),
	};
}

/** `path()` is read at each call: the tab can show another deck later. `where()` says whose window and lifetime. */
export function docUi(kit: ShellKit, path: () => string | null, where: () => Where): DocUi {
	const strings = () => dialogStringsFor(kit.lang());
	return {
		saveFailed: (reason, fileUnsafe = false, over) => {
			const s = strings();
			kit.notice(over ? s.deckTooLarge(baseName(path()), over) : s.deckSaveFailed(baseName(path()), reason, fileUnsafe));
		},
		copyFailed: (reason) => kit.notice(strings().copyFailed(reason)),
		...videoNotices(kit),
		copyElsewhere: () => kit.notice(strings().copyFailed(strings().copyInOtherTab)),
		copyUnreadable: (kept) => tellUnreadable(kit, where, baseName(path()), kept),
		windowClosed: (info) => tellWindowClosed(kit, baseName(path()), info),
		async askRestore({ savedAt, stale }) {
			const s = strings();
			const when = new Date(savedAt).toLocaleString(kit.lang());
			/* Closing the question without choosing (Escape, a click outside) restores: nothing is thrown away by accident. */
			const answer = await kit.dialogs.ask<"restore" | "discard">(where(), {
				title: s.title,
				body: s.restoreBody(baseName(path()), when, stale),
				choices: [{ key: "restore", label: s.restoreYes, cta: true }, { key: "discard", label: s.restoreNo, warning: true }],
				dismiss: "restore",
			});
			return answer.key === "restore";
		},
		async askOverwrite() {
			const s = strings();
			/* Closing the question without choosing does not replace anything. */
			const answer = await kit.dialogs.ask<"cancel" | "overwrite">(where(), {
				title: s.title,
				body: s.overwriteBody(baseName(path())),
				choices: [{ key: "cancel", label: s.cancel, cta: true }, { key: "overwrite", label: s.overwriteYes, warning: true }],
				dismiss: "cancel",
			});
			return answer.key === "overwrite";
		},
		async askExternal() {
			const s = strings();
			/* Closing the question without choosing keeps what the person typed. */
			const answer = await kit.dialogs.ask<"keep" | "load">(where(), {
				title: s.title,
				body: s.externalBody(baseName(path())),
				choices: [{ key: "keep", label: s.externalKeep, cta: true }, { key: "load", label: s.externalLoad, warning: true }],
				dismiss: "keep",
			});
			return answer.key;
		},
		async askLeave() {
			const s = strings();
			/* Closing the question without choosing is Cancel: the tab stays and nothing is lost. */
			const answer = await kit.dialogs.ask<"save" | "discard" | "cancel">(where(), {
				title: s.title,
				body: s.leaveBody(baseName(path())),
				choices: [{ key: "save", label: s.leaveSave, cta: true }, { key: "discard", label: s.leaveDiscard, warning: true }, { key: "cancel", label: s.cancel }],
				dismiss: "cancel",
			});
			return answer.key;
		},
	};
}
