/* The words and dialog of the start-up question about left-over working copies (T03), as the `LeftoverUi` of
 * leftovers.ts asks for; drawn with the plugin's dialogs (dialogs.ts). */
import { dialogStringsFor } from "./dialog-i18n";
import type { ShellKit } from "./kit";
import type { LeftoverUi } from "./leftovers";

/** `doc()` is the window the question appears in (the one in front when it is asked). */
export function leftoverUi(kit: ShellKit, doc: () => Document): LeftoverUi {
	const strings = () => dialogStringsFor(kit.lang());
	return {
		async ask({ path, savedAt, missing }) {
			const s = strings();
			const when = new Date(savedAt).toLocaleString(kit.lang());
			/* Closing the question without choosing, or the plugin unloading, is "later": the copy stays. */
			const answer = await kit.dialogs.ask<"open" | "recover" | "discard" | "later">({ doc: doc() }, {
				title: s.title,
				body: missing ? s.leftoverMissingBody(path, when) : s.leftoverStaleBody(path, when),
				choices: [
					missing ? { key: "recover", label: s.leftoverRecover, cta: true } : { key: "open", label: s.leftoverOpen, cta: true },
					{ key: "discard", label: s.leftoverDiscard, warning: true },
					{ key: "later", label: s.leftoverLater },
				],
				dismiss: "later",
			});
			return answer.key;
		},
		unreadable: (path) => kit.notice(strings().leftoverUnreadable(path)),
		recovered: (path) => kit.notice(strings().leftoverRecovered(path)),
	};
}
