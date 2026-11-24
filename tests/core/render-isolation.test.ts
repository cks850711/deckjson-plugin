import { test } from "vitest";

// Stage 1 acceptance items that are not implemented yet. Each `test.todo` is reported as "todo"
// by Vitest (never as passed), and the status script maps it to "not done". When the feature is
// written, replace the todo with a real test of the same name and keep the ID prefix.

// R02: renderPage(deck, pageIndex, host, { idPrefix }) is the only way ids are namespaced.
// Setup: two decks A and B, both with an element id "e1"; A's e1 is a gradient-filled shape and an
// arrow whose gradient stops and arrowhead style differ from B's e1. Render A with idPrefix "a"
// and B with idPrefix "b" into two hosts that live in the same document (use a DOM implementation
// in the test, or a string-based renderer if the core offers one).
// Assert: every `url(#...)` reference inside host A resolves to a definition inside host A and
// carries prefix "a"; the same holds for B; the gradient stops read back from each host equal that
// deck's own stops; no id occurs twice in the document.
test.todo("R02 gradients and arrows use their own deck's definitions when ids collide");

// R03: the equation renderer is injected, so the test can make it fail without a network.
// Setup: a page with one equation element (TeX source "x^2 + y^2") and one text element; the
// injected renderer rejects (as if the library failed to load).
// Assert: renderPage resolves; the equation's root node (data-id) contains the original TeX source
// as plain text; the text element is drawn normally; the failure is reported through the result or
// a callback rather than thrown.
test.todo("R03 a failed equation shows its TeX source and the other elements still render");
